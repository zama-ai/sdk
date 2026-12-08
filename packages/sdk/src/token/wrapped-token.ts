import { getAddress, zeroAddress, type Address, type Hex } from "viem";
import {
  allowanceContract,
  approveContract,
  balanceOfContract,
  finalizeUnwrapContract,
  isPayableTokenContract,
  persistAllowedContract,
  transferAndCallContract,
  underlyingContract,
  unwrapContract,
  unwrapFromBalanceContract,
  unwrapRequesterContract,
  wrapContract,
} from "../contracts";
import {
  DecryptionFailedError,
  ERC20ReadFailedError,
  EncryptionFailedError,
  InsufficientAllowanceError,
  InsufficientERC20BalanceError,
  SignerNotConfiguredError,
  TransactionOutcomeUnknownError,
  TransactionReplacedError,
  TransactionRevertedError,
  UnshieldAlreadyFinalizedError,
  UnwrapNotMinedError,
  ZamaError,
} from "../errors";
import { isInvalidUnwrapRequestRevert } from "../errors/unshield";
import { ZamaSDKEvents } from "../events/sdk-events";
import type { EncryptedValue } from "../relayer/types";
import type {
  GenericSigner,
  ShieldCallbacks,
  ShieldOptions,
  TransactionReceipt,
  TransactionResult,
  UnshieldCallbacks,
  UnshieldOptions,
  UnwrapResult,
  WalletAccount,
  WrapOptions,
  WriteContractConfig,
} from "../types";
import { decryptPublicUint } from "../relayer/public-decrypt";
import type { RawLog } from "../types/transaction";
import { toError } from "../utils";
import { requireAlignedWalletAccount, requireChainAlignment } from "../utils/alignment";
import { assertNonNullable } from "../utils/assertions";
import { isEncryptedValueZero } from "../utils/handles";
import { lookUpReceipt } from "../utils/receipt-lookup";
import type { TelemetryOperation } from "../telemetry";
import { swallow } from "../utils/swallow";
import {
  clearPendingUnshield,
  loadPendingUnshields,
  savePendingUnshield,
} from "./pending-unshield";
import { Token } from "./token";
import { judgeUnwrapReceipt, unwrapRequestIn, type UnwrapRequestState } from "./unwrap-receipt";

/**
 * Confidential ERC-20 wrapper (ERC-7984 ERC20Wrapper).
 *
 * Extends {@link Token} with wrapper-specific operations:
 * - `shield` / `unshield` — convert between the underlying ERC-20 and confidential balance
 * - `unwrap` / `unwrapAll` / `finalizeUnwrap` — low-level two-phase primitives
 * - `underlying` / `allowance` — wrapper reads
 *
 * `WrappedToken.address` is the wrapper contract address itself — the wrapper
 * IS the confidential token.
 */
export class WrappedToken extends Token {
  #underlying: Address | undefined;
  #underlyingPromise: Promise<Address> | null = null;
  #isPayable: boolean | null = null;

  /** Resolve `sdk.signer` or throw {@link SignerNotConfiguredError} tagged with `operation`. */
  #requireSigner(operation: string): GenericSigner {
    try {
      assertNonNullable(this.sdk.signer, "WrappedToken.sdk.signer");
      return this.sdk.signer;
    } catch (cause) {
      throw new SignerNotConfiguredError(operation, { cause });
    }
  }

  // WRAPPER READS

  /**
   * Read the underlying ERC-20 token address from the wrapper contract.
   *
   * @returns The underlying ERC-20 token address.
   */
  async underlying(): Promise<Address> {
    return this.#getUnderlying();
  }

  /**
   * Check whether the underlying ERC-20 supports ERC-1363 (payable token).
   * Result is cached per WrappedToken instance (negative results included):
   * once we know an underlying does not support ERC-1363, subsequent shields
   * go straight to the `approve` + `wrap` path without re-probing.
   */
  async isPayable(): Promise<boolean> {
    if (this.#isPayable !== null) {
      return this.#isPayable;
    }
    try {
      const underlying = await this.#getUnderlying();
      this.#isPayable = await this.sdk.provider.readContract(isPayableTokenContract(underlying));
    } catch {
      this.#isPayable = false;
    }
    return this.#isPayable;
  }

  /**
   * Read the ERC-20 allowance granted by `owner` to this wrapper for the
   * underlying token.
   *
   * @param owner - The owner address whose allowance to read.
   * @returns The current allowance as a bigint.
   */
  async allowance(owner: Address): Promise<bigint> {
    const underlying = await this.#getUnderlying();
    return this.sdk.provider.readContract(
      allowanceContract(underlying, getAddress(owner), this.address),
    );
  }

  // SHIELD (ERC-20 → confidential)

  /**
   * Shield public ERC-20 tokens into confidential tokens.
   *
   * The execution path is decided automatically by ERC-165 introspection on
   * the underlying ERC-20:
   * - **`transferAndCall`** (single tx): when the underlying supports
   *   ERC-1363, no approval is required — the wrapper's `onTransferReceived`
   *   callback mints confidential tokens directly. `approvalStrategy` is
   *   **ignored** on this path. See {@link ShieldPath}.
   * - **`approveAndWrap`** (two-tx fallback): otherwise, an `approve` is
   *   followed by a `wrap`. Approval is controlled by `approvalStrategy`
   *   (`"exact"` by default, `"max"` for unlimited, `"skip"` to opt out).
   *
   * The ERC-20 balance is validated before submitting (public read, no
   * signing required) so the call works for all wallet types, including
   * smart wallets.
   *
   * @param amount - The plaintext amount to shield.
   * @param options - Optional: `approvalStrategy`, `to`, callbacks.
   * @returns The transaction hash and mined receipt.
   * @throws if signer and provider are on different chains. {@link ChainMismatchError}
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   * @throws if the ERC-20 balance is less than `amount`. {@link InsufficientERC20BalanceError}
   * @throws if the ERC-20 approval or shield transaction reverts. {@link TransactionRevertedError}
   * @throws if the user rejects the transaction in the wallet. {@link SigningRejectedError}
   *
   * @example
   * ```ts
   * const txHash = await wrappedToken.shield(1000n);
   * ```
   */
  async shield(amount: bigint, options?: ShieldOptions): Promise<TransactionResult> {
    const account = await requireAlignedWalletAccount("shield", this.sdk.signer, this.sdk.provider);

    const isPayableToken = await this.isPayable();
    const underlying = await this.#getUnderlying();
    const userAddress = getAddress(account.address);

    // ERC-20 balance check always runs (public read, no signing needed, works for all wallet types)
    let erc20Balance: bigint;
    try {
      erc20Balance = await this.sdk.provider.readContract(
        balanceOfContract(underlying, userAddress),
      );
    } catch (error) {
      if (error instanceof ZamaError) {
        throw error;
      }
      throw new ERC20ReadFailedError(
        `Could not read ERC-20 balance for shield validation (token: ${underlying})`,
        { cause: toError(error) },
      );
    }
    if (erc20Balance < amount) {
      throw new InsufficientERC20BalanceError(
        `Insufficient ERC-20 balance: requested ${amount}, available ${erc20Balance} (token: ${underlying})`,
        { requested: amount, available: erc20Balance, token: underlying },
      );
    }

    if (isPayableToken) {
      return this.#shieldViaTransferAndCall(amount, underlying, account, options);
    }
    return this.#shieldViaApproveAndWrap(amount, account, options);
  }

  async #shieldViaTransferAndCall(
    amount: bigint,
    underlying: Address,
    account: WalletAccount,
    options?: ShieldOptions,
  ): Promise<TransactionResult> {
    this.#requireSigner("shield");
    const userAddress = getAddress(account.address);
    const recipient = options?.to ? getAddress(options.to) : userAddress;
    // ERC7984ERC20Wrapper.onTransferReceived decodes the recipient via
    // `address(bytes20(data))` — i.e. the first 20 bytes of `data`. We pass
    // the raw 20-byte address (not ABI-encoded), and the empty payload `0x`
    // for self-shield so the wrapper falls back to `from`.
    const data: Hex = recipient === userAddress ? "0x" : recipient;

    return this.submitTransaction({
      operation: "shield:transferAndCall",
      checked: account,
      config: transferAndCallContract(underlying, this.address, amount, data),
      onSubmitted: options?.onShieldSubmitted,
    });
  }

  /**
   * Wrap already-approved underlying ERC-20 into confidential tokens.
   *
   * Escape hatch for splitting shield across two signatures: call
   * {@link approveUnderlying} first, then `wrap`. Most callers should use
   * {@link shield}, which routes and orchestrates approval automatically.
   *
   * Validates the ERC-20 balance and the allowance granted to this wrapper
   * (public reads, no signing) and fails early with a clear error.
   *
   * @param amount - The plaintext amount to wrap.
   * @param options - Optional `to` recipient and `onWrapSubmitted` callback.
   * @returns The transaction hash and mined receipt.
   * @throws if reading the ERC-20 balance or allowance fails. {@link ERC20ReadFailedError}
   * @throws if the ERC-20 balance is less than `amount`. {@link InsufficientERC20BalanceError}
   * @throws if the allowance granted to the wrapper is less than `amount`. {@link InsufficientAllowanceError}
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * await wrappedToken.approveUnderlying(1000n);
   * await wrappedToken.wrap(1000n);
   * ```
   */
  async wrap(amount: bigint, options?: WrapOptions): Promise<TransactionResult> {
    this.#requireSigner("wrap");
    const account = await requireAlignedWalletAccount("wrap", this.sdk.signer, this.sdk.provider);
    const underlying = await this.#getUnderlying();
    const userAddress = getAddress(account.address);

    let erc20Balance: bigint;
    try {
      erc20Balance = await this.sdk.provider.readContract(
        balanceOfContract(underlying, userAddress),
      );
    } catch (error) {
      if (error instanceof ZamaError) {
        throw error;
      }
      throw new ERC20ReadFailedError(
        `Could not read ERC-20 balance for wrap validation (token: ${underlying})`,
        { cause: toError(error) },
      );
    }
    if (erc20Balance < amount) {
      throw new InsufficientERC20BalanceError(
        `Insufficient ERC-20 balance: requested ${amount}, available ${erc20Balance} (token: ${underlying})`,
        { requested: amount, available: erc20Balance, token: underlying },
      );
    }

    let allowance: bigint;
    try {
      allowance = await this.sdk.provider.readContract(
        allowanceContract(underlying, userAddress, this.address),
      );
    } catch (error) {
      if (error instanceof ZamaError) {
        throw error;
      }
      throw new ERC20ReadFailedError(
        `Could not read ERC-20 allowance for wrap validation (token: ${underlying})`,
        { cause: toError(error) },
      );
    }
    if (allowance < amount) {
      throw new InsufficientAllowanceError(
        `Insufficient allowance for wrap: requested ${amount}, approved ${allowance}. Call approveUnderlying() first (token: ${underlying}).`,
        { requested: amount, available: allowance, token: underlying },
      );
    }

    const recipient = options?.to ? getAddress(options.to) : userAddress;
    return this.submitTransaction({
      operation: "wrap",
      checked: account,
      config: wrapContract(this.address, recipient, amount),
      onSubmitted: options?.onWrapSubmitted,
    });
  }

  async #shieldViaApproveAndWrap(
    amount: bigint,
    account: WalletAccount,
    options?: ShieldOptions,
  ): Promise<TransactionResult> {
    this.#requireSigner("shield");
    const strategy = options?.approvalStrategy ?? "exact";
    if (strategy !== "skip") {
      await this.#ensureAllowance(amount, account, strategy === "max", options);
    }
    const recipient = options?.to ? getAddress(options.to) : getAddress(account.address);
    return this.submitTransaction({
      operation: "shield:approveAndWrap",
      checked: account,
      config: wrapContract(this.address, recipient, amount),
      onSubmitted: options?.onShieldSubmitted,
    });
  }

  /**
   * Approve this wrapper contract to spend the underlying ERC-20.
   * Defaults to max uint256. Resets to zero first if there's an existing
   * non-zero allowance (required by tokens like USDT).
   *
   * @param amount - Optional approval amount. Defaults to max uint256.
   * @returns The transaction hash and mined receipt.
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * await wrappedToken.approveUnderlying(); // max approval
   * await wrappedToken.approveUnderlying(1000n); // exact amount
   * ```
   */
  async approveUnderlying(amount?: bigint): Promise<TransactionResult> {
    this.#requireSigner("approveUnderlying");
    const account = await requireAlignedWalletAccount(
      "approveUnderlying",
      this.sdk.signer,
      this.sdk.provider,
    );
    const underlying = await this.#getUnderlying();
    const userAddress = getAddress(account.address);

    const approvalAmount = amount ?? 2n ** 256n - 1n;

    if (approvalAmount > 0n) {
      const currentAllowance = await this.sdk.provider.readContract(
        allowanceContract(underlying, userAddress, this.address),
      );

      if (currentAllowance > 0n) {
        await this.submitTransaction({
          operation: "approveUnderlying:reset",
          checked: account,
          config: approveContract(underlying, this.address, 0n),
        });
      }
    }

    return this.submitTransaction({
      operation: "approveUnderlying",
      checked: account,
      config: approveContract(underlying, this.address, approvalAmount),
    });
  }

  // UNSHIELD (confidential → ERC-20)

  /**
   * Unshield a specific amount and finalize in one call.
   * Orchestrates: unshield → wait for receipt → parse event → finalize.
   *
   * By default, the SDK validates the confidential balance before submitting.
   * Set `skipBalanceCheck: true` to bypass this validation (e.g. for smart wallets).
   *
   * @param amount - The plaintext amount to unshield.
   * @param options - Optional: `skipBalanceCheck` (default `false`), callbacks.
   * @returns The finalize transaction hash and mined receipt.
   * @throws if the unwrap request was already finalized, for example by another tab or
   *   account. The funds arrived, so treat it as completion. {@link UnshieldAlreadyFinalizedError}
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * const txHash = await wrappedToken.unshield(500n);
   * ```
   */
  async unshield(amount: bigint, options?: UnshieldOptions): Promise<TransactionResult> {
    const {
      skipBalanceCheck = false,
      onUnwrapSubmitted,
      onFinalizing,
      onFinalizeSubmitted,
    } = options ?? {};

    this.#requireSigner("unshield");
    const account = await requireAlignedWalletAccount(
      "unshield",
      this.sdk.signer,
      this.sdk.provider,
    );
    if (!skipBalanceCheck) {
      await this.assertConfidentialBalance(amount, account.address, "unshield");
    }

    const callbacks: UnshieldCallbacks = { onFinalizing, onFinalizeSubmitted };
    const operationId = crypto.randomUUID();
    const unwrapResult = await this.#unwrap(amount, account, "unshield", "unshield");
    void swallow(
      "unshield: onUnwrapSubmitted",
      () => onUnwrapSubmitted?.(unwrapResult.txHash),
      this.sdk.logger,
    );
    // Reuse the id the unwrap already decoded — no second receipt fetch or decode.
    return this.#finalizeUnshield(
      unwrapResult.unwrapRequestId,
      unwrapResult.txHash,
      operationId,
      callbacks,
      "unshield",
    );
  }

  /**
   * Unshield the entire balance and finalize in one call.
   * Orchestrates: unshieldAll → wait for receipt → parse event → finalize.
   *
   * @param callbacks - Optional progress callbacks for each phase.
   * @returns The finalize transaction hash and mined receipt.
   * @throws if the balance is zero. {@link DecryptionFailedError}
   * @throws if the unwrap request was already finalized, for example by another tab or
   *   account. The funds arrived, so treat it as completion. {@link UnshieldAlreadyFinalizedError}
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * const txHash = await wrappedToken.unshieldAll();
   * ```
   */
  async unshieldAll(callbacks?: UnshieldCallbacks): Promise<TransactionResult> {
    const operationId = crypto.randomUUID();
    const unwrapResult = await this.#unwrapAll("unshieldAll");
    void swallow(
      "unshieldAll: onUnwrapSubmitted",
      () => callbacks?.onUnwrapSubmitted?.(unwrapResult.txHash),
      this.sdk.logger,
    );
    // Reuse the id `unwrapAll()` already decoded — no second receipt fetch or decode.
    return this.#finalizeUnshield(
      unwrapResult.unwrapRequestId,
      unwrapResult.txHash,
      operationId,
      callbacks,
      "unshield-all",
    );
  }

  /**
   * Resume an in-progress unshield from an existing unwrap tx hash.
   * Useful when the user already submitted the unwrap but the finalize step
   * was interrupted (e.g. page reload, network error).
   *
   * @param unwrapTxHash - The transaction hash of the previously submitted unwrap.
   * @param callbacks - Optional progress callbacks.
   * @returns The finalize transaction hash and mined receipt.
   * @throws if the unwrap request was already finalized on-chain; its saved
   *   entry is cleared first. {@link UnshieldAlreadyFinalizedError}
   * @throws if the unwrap reverted or opened no unwrap request from this
   *   wrapper; its saved entry is cleared first. {@link TransactionRevertedError}
   * @throws if the unwrap has no receipt: it is still pending, or it was
   *   dropped or replaced. Its saved entry is kept. {@link UnwrapNotMinedError}
   * @throws if the unwrap receipt could not be read. Its saved entry is kept.
   *   {@link TransactionOutcomeUnknownError}
   * @throws if the user rejects the finalize transaction in the wallet. {@link SigningRejectedError}
   *
   * @example
   * ```ts
   * const txHash = await wrappedToken.resumeUnshield(previousUnwrapTxHash);
   * ```
   */
  async resumeUnshield(
    unwrapTxHash: Hex,
    callbacks?: UnshieldCallbacks,
  ): Promise<TransactionResult> {
    // A dropped unwrap is never mined, so look the receipt up instead of waiting for it.
    let receipt: TransactionReceipt | null;
    try {
      receipt = await lookUpReceipt(this.sdk.provider, unwrapTxHash);
    } catch (error) {
      if (error instanceof ZamaError) {
        throw error;
      }
      throw new TransactionOutcomeUnknownError(
        `Could not read the receipt of unwrap transaction ${unwrapTxHash}`,
        unwrapTxHash,
        { cause: error },
      );
    }
    const verdict = judgeUnwrapReceipt(receipt, this.address);
    if (verdict === "unknown") {
      throw new UnwrapNotMinedError(
        `Unwrap transaction ${unwrapTxHash} is not mined, so there is nothing to resume yet`,
        unwrapTxHash,
      );
    }
    if (verdict === "settled") {
      await this.#clearStoredPendingUnshield("resumeUnshield", unwrapTxHash);
      throw new TransactionRevertedError(
        `Unwrap transaction ${unwrapTxHash} reverted or opened no unwrap request from this wrapper, so there is nothing to resume`,
      );
    }
    const { unwrapRequestId } = verdict;
    if ((await this.#unwrapRequestState(unwrapRequestId)) === "settled") {
      await this.#clearStoredPendingUnshield("resumeUnshield", unwrapTxHash);
      throw new UnshieldAlreadyFinalizedError(
        "Nothing to resume: the unwrap request was already finalized on-chain and the funds were delivered.",
        { unwrapTxHash, unwrapRequestId },
      );
    }
    // The hash may come from elsewhere: save it, so an interrupted resume can be found again.
    await swallow(
      "resumeUnshield: savePendingUnshield",
      () => this.#savePendingUnshield(unwrapTxHash),
      this.sdk.logger,
    );
    return this.#finalizeUnshield(
      unwrapRequestId,
      unwrapTxHash,
      crypto.randomUUID(),
      callbacks,
      "resume-unshield",
    );
  }

  /**
   * Return the unwrap tx hash of an unshield that was interrupted between its
   * two phases, or `null` if none is pending for this wrapper.
   *
   * {@link unshield}/{@link unshieldAll} save an entry automatically. Pass the
   * returned hash to {@link resumeUnshield}; the SDK never resumes on its own,
   * since that would open a wallet prompt unasked.
   *
   * Returns the oldest entry that is verified open on chain; after resuming it,
   * call again for the next. Entries already finalized, reverted, or that opened
   * no request are cleared. An entry that cannot be verified (a read failed, or
   * its unwrap is not mined) is kept, and returned only when no entry is
   * verified open.
   *
   * @returns The pending unwrap tx hash, or `null`.
   *
   * @example
   * ```ts
   * const unwrapTxHash = await wrappedToken.getPendingUnshield();
   * if (unwrapTxHash) await wrappedToken.resumeUnshield(unwrapTxHash);
   * ```
   */
  async getPendingUnshield(): Promise<Hex | null> {
    let unverified: Hex | null = null;
    const hashes = await loadPendingUnshields(this.sdk.storage, this.address, this.sdk.logger);
    for (const unwrapTxHash of hashes) {
      const state = await this.#pendingUnshieldState(unwrapTxHash);
      if (state === "open") {
        return unwrapTxHash;
      }
      if (state === "settled") {
        await this.#clearStoredPendingUnshield("getPendingUnshield", unwrapTxHash);
      } else {
        unverified ??= unwrapTxHash;
      }
    }
    return unverified;
  }

  // UNSHIELD LOW-LEVEL PRIMITIVES

  /**
   * Request an unwrap for a specific amount. Encrypts the amount first.
   * Pass the result's `unwrapRequestId` to {@link finalizeUnwrap} once the
   * request is processed on-chain.
   *
   * @param amount - The plaintext amount to unwrap (encrypted automatically).
   * @returns The tx hash, mined receipt, and the `unwrapRequestId` for `finalizeUnwrap`.
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * const result = await wrappedToken.unwrap(500n);
   * await wrappedToken.finalizeUnwrap(result.unwrapRequestId);
   * ```
   */
  async unwrap(amount: bigint): Promise<UnwrapResult> {
    this.#requireSigner("unwrap");
    const account = await requireAlignedWalletAccount("unwrap", this.sdk.signer, this.sdk.provider);
    return this.#unwrap(amount, account, "unwrap");
  }

  async #unwrap(
    amount: bigint,
    account: WalletAccount,
    telemetryOperation: TelemetryOperation,
    pendingOperation?: string,
  ): Promise<UnwrapResult> {
    const userAddress = getAddress(account.address);

    const { encryptedValues, inputProof } = await this.sdk.encrypt(
      { values: [{ value: amount, type: "euint64" }], contractAddress: this.address, userAddress },
      { operation: telemetryOperation },
    );

    const [encryptedAmount] = encryptedValues;
    if (!encryptedAmount) {
      throw new EncryptionFailedError("Encryption returned no encrypted values");
    }

    return this.#submitUnwrap(
      "unwrap",
      account,
      unwrapContract(this.address, userAddress, userAddress, encryptedAmount, inputProof),
      pendingOperation,
    );
  }

  /**
   * Request an unwrap for the entire confidential balance.
   * Uses the on-chain encrypted balance directly (no encryption needed).
   * Throws if the balance is zero.
   *
   * @returns The tx hash, mined receipt, and the `unwrapRequestId` for `finalizeUnwrap`.
   * @throws if the balance is zero. {@link DecryptionFailedError}
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * const result = await wrappedToken.unwrapAll();
   * await wrappedToken.finalizeUnwrap(result.unwrapRequestId);
   * ```
   */
  async unwrapAll(): Promise<UnwrapResult> {
    return this.#unwrapAll();
  }

  async #unwrapAll(pendingOperation?: string): Promise<UnwrapResult> {
    this.#requireSigner("unwrapAll");
    const account = await requireAlignedWalletAccount(
      "unwrapAll",
      this.sdk.signer,
      this.sdk.provider,
    );
    const userAddress = getAddress(account.address);
    const encryptedValue = await this.readConfidentialBalanceOf(userAddress);

    if (isEncryptedValueZero(encryptedValue)) {
      throw new DecryptionFailedError("Cannot unshield: balance is zero");
    }

    return this.#submitUnwrap(
      "unwrapAll",
      account,
      unwrapFromBalanceContract(this.address, userAddress, userAddress, encryptedValue),
      pendingOperation,
    );
  }

  /**
   * Complete an unwrap by fetching the public decryption proof and finalizing.
   * Call this once the unwrap request has been processed on-chain.
   *
   * @param unwrapRequestId - The `unwrapRequestId` from an {@link UnwrapResult}
   *   (`result.unwrapRequestId`) returned by {@link unwrap} / {@link unwrapAll},
   *   or one decoded from an `UnwrapRequested` event (e.g. when finalizing
   *   across sessions).
   * @returns The transaction hash and mined receipt.
   * @throws if public decryption of the unwrap amount fails. {@link DecryptionFailedError}
   * @throws if the request was already finalized, for example by another tab or
   *   account. The funds arrived, so treat it as completion. {@link UnshieldAlreadyFinalizedError}
   * @throws if the finalize reverts, including for a request id of another
   *   wrapper or when the ownership check cannot be read. {@link TransactionRevertedError}
   * @throws if the user rejects the transaction in the wallet. {@link SigningRejectedError}
   *
   * @example
   * ```ts
   * const { unwrapRequestId } = await wrappedToken.unwrap(500n);
   * await wrappedToken.finalizeUnwrap(unwrapRequestId);
   * ```
   */
  async finalizeUnwrap(unwrapRequestId: EncryptedValue): Promise<TransactionResult> {
    try {
      return await this.#finalizeUnwrap(unwrapRequestId, "finalize-unwrap");
    } catch (error) {
      // A caller-supplied id may belong to another wrapper, which also reads as finalized here.
      if (
        error instanceof UnshieldAlreadyFinalizedError &&
        !(await this.#isRequestOfThisWrapper(unwrapRequestId))
      ) {
        throw error.cause;
      }
      throw error;
    }
  }

  async #finalizeUnwrap(
    unwrapRequestId: EncryptedValue,
    telemetryOperation: TelemetryOperation,
    unwrapTxHash?: Hex,
  ): Promise<TransactionResult> {
    this.#requireSigner("finalizeUnwrap");
    const chainId = await requireChainAlignment(
      "finalizeUnwrap",
      this.sdk.signer,
      this.sdk.provider,
    );
    const { value, decryptionProof } = await decryptPublicUint(this.sdk.relayer, unwrapRequestId, {
      operation: telemetryOperation,
    });
    try {
      return await this.submitTransaction({
        operation: "finalizeUnwrap",
        checked: { chainId },
        config: finalizeUnwrapContract(this.address, unwrapRequestId, value, decryptionProof),
      });
    } catch (error) {
      // Anyone can finalize, so for a request of this wrapper InvalidUnwrapRequest
      // means another finalize won. A reverted or unreadable finalize carries no
      // reason, so ask the chain whether the request is gone.
      const settled =
        isInvalidUnwrapRequestRevert(error) ||
        ((error instanceof TransactionRevertedError ||
          error instanceof TransactionOutcomeUnknownError) &&
          (await this.#unwrapRequestState(unwrapRequestId)) === "settled");
      if (!settled) {
        throw error;
      }
      throw new UnshieldAlreadyFinalizedError(
        "The unwrap request is already finalized; the funds were delivered.",
        { unwrapTxHash, unwrapRequestId },
        { cause: error },
      );
    }
  }

  // PRIVATE HELPERS

  /**
   * Decode the `unwrapRequestId` from an unwrap/unshield receipt's logs.
   * Throws when no `UnwrapRequested` event from this wrapper is found.
   */
  #extractUnwrapRequestId(logs: readonly RawLog[]): EncryptedValue {
    const unwrapRequestId = unwrapRequestIn(logs, this.address);
    if (unwrapRequestId === undefined) {
      throw new TransactionRevertedError(
        "No UnwrapRequested event from this wrapper found in the unwrap receipt",
      );
    }
    return unwrapRequestId;
  }

  /**
   * The request id is the wrapper's burnt-amount handle; the wrapper's persistent
   * ACL access to it outlives finalize. A failed read is `false`.
   */
  async #isRequestOfThisWrapper(unwrapRequestId: EncryptedValue): Promise<boolean> {
    try {
      return await this.sdk.provider.readContract(
        persistAllowedContract(
          this.sdk.relayer.chain.aclContractAddress,
          unwrapRequestId,
          this.address,
        ),
      );
    } catch {
      return false;
    }
  }

  /**
   * `unwrapRequester` returns the zero address once finalize deletes the
   * request and for an id of another wrapper, so "settled" means finalized
   * only for an id this wrapper issued. A failed read is "unknown": a network
   * error never heals recovery state.
   */
  async #unwrapRequestState(unwrapRequestId: EncryptedValue): Promise<UnwrapRequestState> {
    try {
      const requester = await this.sdk.provider.readContract(
        unwrapRequesterContract(this.address, unwrapRequestId),
      );
      return requester === zeroAddress ? "settled" : "open";
    } catch {
      return "unknown";
    }
  }

  /**
   * With `pendingOperation`, saves the unwrap hash as a pending unshield before
   * the receipt wait, and drops it when the unwrap never opens a request:
   * {@link TransactionRevertedError} (reverted, or no request opened) or
   * {@link TransactionReplacedError} (cancelled or replaced).
   */
  async #submitUnwrap(
    operation: "unwrap" | "unwrapAll",
    account: WalletAccount,
    config: WriteContractConfig,
    pendingOperation: string | undefined,
  ): Promise<UnwrapResult> {
    let savedTxHash: Hex | undefined;
    const beforeReceipt =
      pendingOperation === undefined
        ? undefined
        : (txHash: Hex) => {
            savedTxHash = txHash;
            return this.#savePendingUnshield(txHash);
          };
    try {
      const result = await this.submitTransaction({
        operation,
        checked: account,
        config,
        beforeReceipt,
      });
      return { ...result, unwrapRequestId: this.#extractUnwrapRequestId(result.receipt.logs) };
    } catch (error) {
      if (
        pendingOperation !== undefined &&
        savedTxHash !== undefined &&
        (error instanceof TransactionReplacedError ||
          (error instanceof TransactionRevertedError &&
            !(await this.#unwrapOpenedRequest(savedTxHash))))
      ) {
        await this.#clearStoredPendingUnshield(pendingOperation, savedTxHash);
      }
      throw error;
    }
  }

  #savePendingUnshield(unwrapTxHash: Hex): Promise<void> {
    return savePendingUnshield(this.sdk.storage, this.address, unwrapTxHash, this.sdk.logger);
  }

  /** Where the request of a saved unwrap tx stands. Looks the receipt up without waiting for it. */
  async #pendingUnshieldState(unwrapTxHash: Hex): Promise<UnwrapRequestState> {
    let receipt: TransactionReceipt | null;
    try {
      receipt = await lookUpReceipt(this.sdk.provider, unwrapTxHash);
    } catch {
      return "unknown";
    }
    const verdict = judgeUnwrapReceipt(receipt, this.address);
    return typeof verdict === "string"
      ? verdict
      : this.#unwrapRequestState(verdict.unwrapRequestId);
  }

  /**
   * Whether the receipt of an unwrap shows this wrapper's request. A smart
   * account's bundle can fail on another operation after the unwrap opened it.
   */
  async #unwrapOpenedRequest(unwrapTxHash: Hex): Promise<boolean> {
    try {
      const receipt = await lookUpReceipt(this.sdk.provider, unwrapTxHash);
      return typeof judgeUnwrapReceipt(receipt, this.address) !== "string";
    } catch {
      return false;
    }
  }

  async #clearStoredPendingUnshield(operation: string, unwrapTxHash: Hex): Promise<void> {
    await swallow(
      `${operation}: clearPendingUnshield`,
      () => clearPendingUnshield(this.sdk.storage, this.address, unwrapTxHash, this.sdk.logger),
      this.sdk.logger,
    );
  }

  async #getUnderlying(): Promise<Address> {
    if (this.#underlying !== undefined) {
      return this.#underlying;
    }
    if (!this.#underlyingPromise) {
      this.#underlyingPromise = this.sdk.provider
        .readContract(underlyingContract(this.address))
        .then((v) => {
          this.#underlying = v;
          this.#underlyingPromise = null;
          return v;
        })
        .catch((error) => {
          this.#underlyingPromise = null;
          throw error;
        });
    }
    return this.#underlyingPromise;
  }

  /**
   * Phase 2 of unshield, shared by {@link unshield}/{@link unshieldAll} (which
   * pass the id `unwrap`/`unwrapAll` already decoded) and {@link resumeUnshield}
   * (which decoded it from a fetched receipt). Finalizes, then removes the
   * saved entry.
   */
  async #finalizeUnshield(
    unwrapRequestId: EncryptedValue,
    unwrapTxHash: Hex,
    operationId: string,
    callbacks: UnshieldCallbacks | undefined,
    telemetryOperation: TelemetryOperation,
  ): Promise<TransactionResult> {
    this.emit({ type: ZamaSDKEvents.UnshieldPhase1Submitted, txHash: unwrapTxHash, operationId });
    this.emit({ type: ZamaSDKEvents.UnshieldPhase2Started, operationId });
    void swallow("unshield: onFinalizing", () => callbacks?.onFinalizing?.(), this.sdk.logger);
    let finalizeResult: TransactionResult;
    try {
      finalizeResult = await this.#finalizeUnwrap(
        unwrapRequestId,
        telemetryOperation,
        unwrapTxHash,
      );
    } catch (error) {
      if (error instanceof UnshieldAlreadyFinalizedError) {
        await this.#clearStoredPendingUnshield("unshield", unwrapTxHash);
      }
      throw error;
    }
    this.emit({
      type: ZamaSDKEvents.UnshieldPhase2Submitted,
      txHash: finalizeResult.txHash,
      operationId,
    });
    void swallow(
      "unshield: onFinalizeSubmitted",
      () => callbacks?.onFinalizeSubmitted?.(finalizeResult.txHash),
      this.sdk.logger,
    );
    // Phase 2 landed: the persisted recovery state is no longer needed.
    await this.#clearStoredPendingUnshield("unshield", unwrapTxHash);
    return finalizeResult;
  }

  async #ensureAllowance(
    amount: bigint,
    account: WalletAccount,
    maxApproval: boolean,
    callbacks?: ShieldCallbacks,
  ): Promise<void> {
    this.#requireSigner("approveUnderlying");
    const underlying = await this.#getUnderlying();
    const userAddress = getAddress(account.address);
    const allowance = await this.sdk.provider.readContract(
      allowanceContract(underlying, userAddress, this.address),
    );

    if (allowance >= amount) {
      return;
    }

    // Reset to zero first when there's an existing non-zero allowance.
    // Required by non-standard tokens like USDT, and also mitigates the
    // ERC-20 approve race condition for all tokens.
    if (allowance > 0n) {
      await this.submitTransaction({
        operation: "approveUnderlying:reset",
        checked: account,
        config: approveContract(underlying, this.address, 0n),
      });
    }

    const approvalAmount = maxApproval ? 2n ** 256n - 1n : amount;

    await this.submitTransaction({
      operation: "approveUnderlying",
      checked: account,
      config: approveContract(underlying, this.address, approvalAmount),
      onSubmitted: callbacks?.onApprovalSubmitted,
    });
  }
}
