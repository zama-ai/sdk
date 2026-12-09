import { type Address, getAddress, type Hex } from "viem";
import {
  confidentialBalanceOfContract,
  confidentialTransferAndCallContract,
  confidentialTransferContract,
  confidentialTransferFromAndCallContract,
  confidentialTransferFromContract,
  decimalsContract,
  ERC7984_INTERFACE_ID,
  ERC7984_WRAPPER_INTERFACE_ID,
  isOperatorContract,
  nameContract,
  setOperatorContract,
  supportsInterfaceContract,
  symbolContract,
} from "../contracts";
import {
  DecryptionFailedError,
  EncryptionFailedError,
  requireConfigured,
  type ZamaError,
} from "../errors";
import type { TransactionOperation, ZamaSDKEventInput } from "../events/sdk-events";
import type { EncryptedValue } from "../relayer/types";
import { requireAlignedWalletAccount, requireChainAlignment } from "../utils/alignment";
import { assertConfidentialBalance } from "../utils/assert-balance";
import type { TelemetryOperation } from "../telemetry";
import { assertBigint } from "../utils/assertions";
import { isEncryptedValueZero } from "../utils/handles";
import {
  type CheckedSender,
  submitTransaction as submitSdkTransaction,
} from "../utils/submit-transaction";
import { swallow } from "../utils/swallow";
import type {
  GenericSigner,
  TransactionResult,
  TransferCallbacks,
  TransferOptions,
  WriteContractConfig,
} from "../types";
import type { ZamaSDK } from "../zama-sdk";
import { batchBalancesOf, batchDecryptBalancesAs } from "./batch-balances";

/** Options for {@link Token.batchDecryptBalancesAs}. */
export interface BatchDecryptAsOptions {
  /** The address of the account that delegated decryption rights. */
  delegatorAddress: Address;
  /** Pre-fetched encrypted values. When omitted, they are fetched from the chain. */
  encryptedValues?: EncryptedValue[];
  /**
   * The account whose on-chain balance to read. Defaults to the delegator
   * address, which is the common case (the delegator grants permission to
   * decrypt their own balance). Only set this when the account differs
   * from the delegator.
   *
   * Matches the `account` parameter of `confidentialBalanceOf(account)` on-chain.
   */
  accountAddress?: Address;
  /** Maximum number of concurrent decrypt calls. Default: 10. */
  maxConcurrency?: number;
  /** Called when decryption fails for a single token. Return a fallback bigint. */
  onError?: (error: Error, address: Address) => bigint;
}

/** Result of {@link Token.batchBalancesOf}. */
export interface BatchBalancesResult {
  /** Successfully decrypted balances, keyed by token address. */
  results: Map<Address, bigint>;
  /** Per-token errors for tokens that failed to decrypt. */
  errors: Map<Address, ZamaError>;
}

/**
 * High-level interface for an ERC-7984 confidential token.
 * Hides FHE complexity (encryption, decryption, EIP-712 signing) behind
 * familiar ERC-20-like methods.
 *
 * For ERC-7984 wrappers (shield/unshield), use {@link WrappedToken} instead:
 * it extends `Token` with wrapper-specific operations.
 *
 * Decryption, credentials, caching, and event emission are handled by the
 * owning {@link ZamaSDK}.
 */
export class Token {
  /** The SDK instance this token operates through. */
  readonly sdk: ZamaSDK;
  /** Checksummed address of the confidential token contract. */
  readonly address: Address;

  constructor(sdk: ZamaSDK, address: Address) {
    this.sdk = sdk;
    this.address = getAddress(address);
  }

  /** Resolve `sdk.signer` or throw {@link SignerNotConfiguredError} tagged with `operation`. */
  #requireSigner(operation: string): GenericSigner {
    return requireConfigured(this.sdk.signer, operation);
  }

  // METADATA

  /** Read the token name from the contract. */
  async name(): Promise<string> {
    return this.sdk.provider.readContract(nameContract(this.address));
  }

  /** Read the token symbol from the contract. */
  async symbol(): Promise<string> {
    return this.sdk.provider.readContract(symbolContract(this.address));
  }

  /** Read the token decimals from the contract. */
  async decimals(): Promise<number> {
    return this.sdk.provider.readContract(decimalsContract(this.address));
  }

  // ERC-165 DISCOVERY

  /**
   * ERC-165 check for {@link ERC7984_INTERFACE_ID} support.
   *
   * @returns `true` if the contract implements the ERC-7984 confidential token interface.
   */
  async isConfidential(): Promise<boolean> {
    return this.sdk.provider.readContract(
      supportsInterfaceContract(this.address, ERC7984_INTERFACE_ID),
    );
  }

  /**
   * ERC-165 check for IERC7984ERC20Wrapper support.
   *
   * @returns `true` if the contract implements the ERC-7984 wrapper interface
   *   ({@link ERC7984_WRAPPER_INTERFACE_ID}, `0x1f1c62b2`).
   */
  async isWrapper(): Promise<boolean> {
    return this.sdk.provider.readContract(
      supportsInterfaceContract(this.address, ERC7984_WRAPPER_INTERFACE_ID),
    );
  }

  // BALANCES

  /**
   * Decrypt and return the plaintext balance for the given owner.
   * Acquires FHE credentials via a wallet signature if none are cached.
   *
   * @param owner - Balance owner address.
   * @returns The decrypted plaintext balance as a bigint.
   * @throws if FHE decryption fails. {@link DecryptionFailedError}
   * @throws if the wallet switches to another account before the decrypt starts.
   *   {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * const balance = await token.balanceOf("0xOwner");
   * ```
   */
  async balanceOf(owner: Address): Promise<bigint> {
    const { signer, provider } = this.sdk;
    const account = await requireAlignedWalletAccount("decryptValues", signer, provider);
    return this.decryptBalance(owner, "balance-of", account.address);
  }

  /**
   * {@link balanceOf} for `account` under the caller's telemetry label.
   *
   * @throws if the wallet's account is not `account`. {@link WalletAccountChangedError}
   * @internal
   */
  async decryptBalance(
    owner: Address,
    telemetryOperation: TelemetryOperation,
    account: Address,
  ): Promise<bigint> {
    const ownerAddress = getAddress(owner);
    const encryptedValue = await this.readConfidentialBalanceOf(ownerAddress);
    const result = await this.sdk.decryption.decryptValuesForAccount(
      [{ encryptedValue, contractAddress: this.address }],
      account,
      { operation: telemetryOperation },
    );
    const value = result[encryptedValue];
    if (value === undefined) {
      throw new DecryptionFailedError(`Decryption returned no value for ${encryptedValue}`);
    }
    assertBigint(value, "balanceOf: result[encryptedValue]");
    return value;
  }

  /**
   * Return the raw encrypted balance without decrypting.
   *
   * @param owner - Balance owner address.
   * @returns The encrypted balance as a hex string.
   *
   * @example
   * ```ts
   * const encryptedValue = await token.confidentialBalanceOf("0xOwner");
   * ```
   */
  async confidentialBalanceOf(owner: Address): Promise<EncryptedValue> {
    return this.readConfidentialBalanceOf(getAddress(owner));
  }

  /**
   * Decrypt the balance of a delegator using delegated decryption credentials.
   * The connected signer acts as the delegatee who has been granted permission
   * by the delegator to decrypt their balance.
   *
   * Clear values are cached in storage keyed by `(signer, delegator, token, encryptedValue)`.
   * Because every on-chain balance change produces a new encrypted value,
   * stale cache entries are never served. Cache write failures are silently
   * ignored: they do not affect the returned value.
   *
   * @param delegatorAddress - The address of the account that delegated decryption rights.
   * @param accountAddress - The account whose on-chain balance to read. Defaults
   *   to the delegator address.
   * @returns The decrypted plaintext balance as a bigint.
   * @throws if no active delegation exists. {@link DelegationNotFoundError}
   * @throws if the delegation has expired. {@link DelegationExpiredError}
   * @throws if delegated decryption fails. {@link DecryptionFailedError}
   * @throws if the wallet has switched to another account when the decrypt needs a permit.
   *   {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * const balance = await token.decryptBalanceAs({
   *   delegatorAddress: "0xDelegator",
   * });
   * ```
   */
  async decryptBalanceAs({
    delegatorAddress,
    accountAddress,
  }: {
    delegatorAddress: Address;
    accountAddress?: Address;
  }): Promise<bigint> {
    await requireChainAlignment("decryptBalanceAs", this.sdk.signer, this.sdk.provider);
    const normalizedDelegator = getAddress(delegatorAddress);
    const normalizedAccount = accountAddress ? getAddress(accountAddress) : normalizedDelegator;

    const encryptedValue = await this.readConfidentialBalanceOf(normalizedAccount);
    if (isEncryptedValueZero(encryptedValue)) {
      return 0n;
    }

    const result = await this.sdk.decryption.delegatedDecryptValues(
      [{ encryptedValue, contractAddress: this.address }],
      normalizedDelegator,
      { operation: "decrypt-balance-as" },
    );

    const value = result[encryptedValue];
    if (value === undefined) {
      throw new DecryptionFailedError(
        `Delegated decryption returned no value for ${encryptedValue}`,
      );
    }
    assertBigint(value, "decryptBalanceAs: result[encryptedValue]");
    return value;
  }

  // BATCH STATICS

  /**
   * Decrypt confidential balances for multiple tokens in parallel, returning
   * successes and per-token errors separately. Grants permits for every token
   * up front, then decrypts each balance for the wallet account connected when
   * the call started.
   *
   * Tokens that fail to decrypt land in `errors`; the batch keeps going.
   *
   * @param tokens - Array of {@link Token} instances bound to the same SDK.
   * @param owner - Balance owner address.
   * @returns `{ results, errors }` partitioning the per-token outcomes.
   * @throws A failure that affects the whole session (rejected signature,
   *   misconfiguration, RPC rate limit, key unwrapping failure, revoked KMS
   *   context, stored permits that cannot be checked, a wallet account switch)
   *   rejects the call instead of landing in `errors`.
   *
   * @example
   * ```ts
   * const { results, errors } = await Token.batchBalancesOf(tokens, owner);
   * ```
   */
  static async batchBalancesOf(tokens: Token[], owner: Address): Promise<BatchBalancesResult> {
    return batchBalancesOf(tokens, owner);
  }

  /**
   * Batch decrypt confidential balances as a delegate across multiple tokens.
   * Mirrors {@link batchBalancesOf} but uses delegated credentials.
   *
   * **Error handling:** If a per-token decryption fails and no `onError` callback
   * is provided, errors are collected and thrown as an aggregated
   * `DecryptionFailedError`. When the relayer returns no value for an encrypted value,
   * a `DecryptionFailedError` is thrown for that token (never silently returns `0n`).
   * Pass `onError: () => 0n` to opt into the silent zero behavior.
   *
   * @param tokens - Array of Token instances to decrypt balances for.
   * @param options - Delegated decryption configuration.
   * @returns A Map from token address to decrypted balance.
   * @throws if no active delegation exists. {@link DelegationNotFoundError}
   * @throws if the delegation has expired. {@link DelegationExpiredError}
   * @throws if any decryption fails and no `onError` is provided. {@link DecryptionFailedError}
   * @throws A failure that affects the whole session (rejected signature, RPC
   * rate limit, revoked KMS context, stored permits that cannot be checked, a
   * wallet account switch) rejects the call even when `onError` is provided.
   *
   * @example
   * ```ts
   * const balances = await Token.batchDecryptBalancesAs(tokens, {
   *   delegatorAddress: "0xDelegator",
   *   onError: (err, addr) => { console.error(addr, err); return 0n; },
   * });
   * ```
   */
  static async batchDecryptBalancesAs(
    tokens: Token[],
    options: BatchDecryptAsOptions,
  ): Promise<Map<Address, bigint>> {
    return batchDecryptBalancesAs(tokens, options);
  }

  // WRITE OPERATIONS

  /**
   * Confidential transfer. Encrypts the amount via FHE, then calls the contract.
   *
   * By default, the SDK validates the confidential balance before submitting.
   * If a cached plaintext balance exists it is used; otherwise, if credentials
   * are cached, it decrypts on the fly. Set `skipBalanceCheck: true` to bypass
   * this validation (e.g. for smart wallets).
   *
   * @param to - Recipient address.
   * @param amount - Plaintext amount to transfer (encrypted automatically via FHE).
   * @param options - Optional: `skipBalanceCheck` (default `false`).
   * @returns The transaction hash and mined receipt.
   * @throws if signer and provider are on different chains. {@link ChainMismatchError}
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   * @throws if the balance is less than `amount`. {@link InsufficientConfidentialBalanceError}
   * @throws if balance validation requires decryption that is not possible. {@link BalanceCheckUnavailableError}
   * @throws if FHE encryption fails. {@link EncryptionFailedError}
   * @throws if the on-chain transfer reverts. {@link TransactionRevertedError}
   * @throws if the user rejects the transaction in the wallet. {@link SigningRejectedError}
   *
   * @example
   * ```ts
   * const txHash = await token.confidentialTransfer("0xRecipient", 1000n);
   * ```
   */
  async confidentialTransfer(
    to: Address,
    amount: bigint,
    options?: TransferOptions,
  ): Promise<TransactionResult> {
    this.#requireSigner("confidentialTransfer");
    const account = await requireAlignedWalletAccount(
      "confidentialTransfer",
      this.sdk.signer,
      this.sdk.provider,
    );
    const { skipBalanceCheck = false, onEncryptComplete, onTransferSubmitted } = options ?? {};

    const normalizedTo = getAddress(to);

    if (!skipBalanceCheck) {
      await this.assertConfidentialBalance(amount, account.address, "confidential-transfer");
    }

    const { encryptedValues, inputProof } = await this.sdk.encrypt(
      {
        values: [{ value: amount, type: "euint64" }],
        contractAddress: this.address,
        userAddress: getAddress(account.address),
      },
      { operation: "confidential-transfer" },
    );
    void swallow("transfer: onEncryptComplete", () => onEncryptComplete?.(), this.sdk.logger);

    if (encryptedValues.length === 0) {
      throw new EncryptionFailedError("Encryption returned no encrypted values");
    }

    return this.submitTransaction({
      operation: "transfer",
      checked: account,
      config: confidentialTransferContract(
        this.address,
        normalizedTo,
        encryptedValues[0]!,
        inputProof,
      ),
      onSubmitted: onTransferSubmitted,
    });
  }

  /**
   * Operator encrypted transfer on behalf of another address.
   * The caller must be an approved operator for `from`.
   *
   * @param from - The address to transfer from (caller must be an approved operator).
   * @param to - Recipient address.
   * @param amount - Plaintext amount to transfer (encrypted automatically via FHE).
   * @returns The transaction hash and mined receipt.
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * const txHash = await token.confidentialTransferFrom("0xFrom", "0xTo", 500n);
   * ```
   */
  async confidentialTransferFrom(
    from: Address,
    to: Address,
    amount: bigint,
    callbacks?: TransferCallbacks,
  ): Promise<TransactionResult> {
    this.#requireSigner("confidentialTransferFrom");
    const account = await requireAlignedWalletAccount(
      "confidentialTransferFrom",
      this.sdk.signer,
      this.sdk.provider,
    );
    const normalizedFrom = getAddress(from);
    const normalizedTo = getAddress(to);

    // The input proof is verified against msg.sender, so it binds to the caller, not `from`.
    const { encryptedValues, inputProof } = await this.sdk.encrypt(
      {
        values: [{ value: amount, type: "euint64" }],
        contractAddress: this.address,
        userAddress: getAddress(account.address),
      },
      { operation: "confidential-transfer-from" },
    );
    void swallow(
      "transferFrom: onEncryptComplete",
      () => callbacks?.onEncryptComplete?.(),
      this.sdk.logger,
    );

    if (encryptedValues.length === 0) {
      throw new EncryptionFailedError("Encryption returned no encrypted values");
    }

    return this.submitTransaction({
      operation: "transferFrom",
      checked: account,
      config: confidentialTransferFromContract(
        this.address,
        normalizedFrom,
        normalizedTo,
        encryptedValues[0]!,
        inputProof,
      ),
      onSubmitted: callbacks?.onTransferSubmitted,
    });
  }

  /**
   * ERC-7984 `confidentialTransferAndCall`: encrypted transfer that also invokes
   * the recipient's receiver hook (`onConfidentialTransferReceived`) in a single
   * transaction. The caller crafts the opaque `data` payload: the SDK does not
   * encode, validate, or interpret it.
   *
   * Balance validation follows the same rules as {@link Token.confidentialTransfer}.
   *
   * @param to - Recipient address. Must implement the ERC-7984 receiver hook.
   * @param amount - Plaintext amount to transfer (encrypted automatically via FHE).
   * @param data - Opaque bytes forwarded to the recipient's receiver hook.
   * @param options - Optional: `skipBalanceCheck` (default `false`).
   * @returns The transaction hash and mined receipt.
   *
   * @throws if signer and provider are on different chains. {@link ChainMismatchError}
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   * @throws if the balance is less than `amount`. {@link InsufficientConfidentialBalanceError}
   * @throws if balance validation requires decryption that is not possible. {@link BalanceCheckUnavailableError}
   * @throws if FHE encryption fails. {@link EncryptionFailedError}
   * @throws if the on-chain transfer reverts. {@link TransactionRevertedError}
   * @throws if the user rejects the transaction in the wallet. {@link SigningRejectedError}
   *
   * @example
   * ```ts
   * const txHash = await token.confidentialTransferAndCall(
   *   "0xRecipient",
   *   1000n,
   *   "0xabcd", // caller-encoded payload forwarded to the receiver hook
   * );
   * ```
   */
  async confidentialTransferAndCall(
    to: Address,
    amount: bigint,
    data: Hex,
    options?: TransferOptions,
  ): Promise<TransactionResult> {
    this.#requireSigner("confidentialTransferAndCall");
    const account = await requireAlignedWalletAccount(
      "confidentialTransferAndCall",
      this.sdk.signer,
      this.sdk.provider,
    );
    const { skipBalanceCheck = false, onEncryptComplete, onTransferSubmitted } = options ?? {};

    const normalizedTo = getAddress(to);

    if (!skipBalanceCheck) {
      await this.assertConfidentialBalance(
        amount,
        account.address,
        "confidential-transfer-and-call",
      );
    }

    const { encryptedValues, inputProof } = await this.sdk.encrypt(
      {
        values: [{ value: amount, type: "euint64" }],
        contractAddress: this.address,
        userAddress: getAddress(account.address),
      },
      { operation: "confidential-transfer-and-call" },
    );
    void swallow(
      "transferAndCall: onEncryptComplete",
      () => onEncryptComplete?.(),
      this.sdk.logger,
    );

    if (encryptedValues.length === 0) {
      throw new EncryptionFailedError("Encryption returned no encrypted values");
    }

    return this.submitTransaction({
      operation: "transferAndCall",
      checked: account,
      config: confidentialTransferAndCallContract(
        this.address,
        normalizedTo,
        encryptedValues[0]!,
        inputProof,
        data,
      ),
      onSubmitted: onTransferSubmitted,
    });
  }

  /**
   * ERC-7984 `confidentialTransferFromAndCall`: operator-initiated encrypted
   * transfer that also invokes the recipient's receiver hook in a single
   * transaction. The caller must be an approved operator for `from` and crafts
   * the opaque `data` payload: the SDK does not encode or interpret it.
   *
   * @param from - The address to transfer from (caller must be an approved operator).
   * @param to - Recipient address. Must implement the ERC-7984 receiver hook.
   * @param amount - Plaintext amount to transfer (encrypted automatically via FHE).
   * @param data - Opaque bytes forwarded to the recipient's receiver hook.
   * @param callbacks - Optional progress callbacks.
   * @returns The transaction hash and mined receipt.
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * const txHash = await token.confidentialTransferFromAndCall(
   *   "0xFrom",
   *   "0xRecipient",
   *   500n,
   *   "0xabcd",
   * );
   * ```
   */
  async confidentialTransferFromAndCall(
    from: Address,
    to: Address,
    amount: bigint,
    data: Hex,
    callbacks?: TransferCallbacks,
  ): Promise<TransactionResult> {
    this.#requireSigner("confidentialTransferFromAndCall");
    const account = await requireAlignedWalletAccount(
      "confidentialTransferFromAndCall",
      this.sdk.signer,
      this.sdk.provider,
    );
    const normalizedFrom = getAddress(from);
    const normalizedTo = getAddress(to);

    // The input proof is verified against msg.sender, so it binds to the caller, not `from`.
    const { encryptedValues, inputProof } = await this.sdk.encrypt(
      {
        values: [{ value: amount, type: "euint64" }],
        contractAddress: this.address,
        userAddress: getAddress(account.address),
      },
      { operation: "confidential-transfer-from-and-call" },
    );
    void swallow(
      "transferFromAndCall: onEncryptComplete",
      () => callbacks?.onEncryptComplete?.(),
      this.sdk.logger,
    );

    if (encryptedValues.length === 0) {
      throw new EncryptionFailedError("Encryption returned no encrypted values");
    }

    return this.submitTransaction({
      operation: "transferFromAndCall",
      checked: account,
      config: confidentialTransferFromAndCallContract(
        this.address,
        normalizedFrom,
        normalizedTo,
        encryptedValues[0]!,
        inputProof,
        data,
      ),
      onSubmitted: callbacks?.onTransferSubmitted,
    });
  }

  // OPERATOR APPROVAL

  /**
   * Set operator approval for the confidential token.
   * Defaults to 1 hour from now if `until` is not specified.
   *
   * @param operator - The address to set as an operator.
   * @param until - Optional Unix timestamp for approval expiry. Defaults to now + 1 hour.
   * @returns The transaction hash and mined receipt.
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * const txHash = await token.setOperator("0xOperator");
   * ```
   */
  async setOperator(operator: Address, until?: number): Promise<TransactionResult> {
    this.#requireSigner("setOperator");
    const account = await requireAlignedWalletAccount(
      "setOperator",
      this.sdk.signer,
      this.sdk.provider,
    );
    const normalizedOperator = getAddress(operator);
    return this.submitTransaction({
      operation: "setOperator",
      checked: account,
      config: setOperatorContract(this.address, normalizedOperator, until),
    });
  }

  /**
   * Check if a spender is an approved operator for a given holder.
   *
   * @param holder - The token holder address.
   * @param spender - The address to check operator approval for.
   * @returns `true` if the spender is an approved operator for the holder.
   *
   * @example
   * ```ts
   * if (await token.isOperator("0xHolder", "0xSpender")) {
   *   // spender can call transferFrom on behalf of holder
   * }
   * ```
   */
  async isOperator(holder: Address, spender: Address): Promise<boolean> {
    return this.sdk.provider.readContract(
      isOperatorContract(this.address, getAddress(holder), getAddress(spender)),
    );
  }

  // PROTECTED HELPERS

  /**
   * Read the on-chain encrypted balance for a given owner.
   *
   * @internal
   */
  protected async readConfidentialBalanceOf(owner: Address): Promise<EncryptedValue> {
    return await this.sdk.provider.readContract(confidentialBalanceOfContract(this.address, owner));
  }

  /**
   * Pre-flight `account`'s balance on this token before a write
   * that would otherwise move zero on a short balance.
   *
   * @internal
   */
  protected async assertConfidentialBalance(
    amount: bigint,
    account: Address,
    telemetryOperation: TelemetryOperation,
  ): Promise<void> {
    return assertConfidentialBalance({
      tokenAddress: this.address,
      amount,
      account,
      readBalance: (owner) => this.decryptBalance(owner, telemetryOperation, account),
    });
  }

  /**
   * Emit a token-scoped event through the owning {@link ZamaSDK} so that
   * subscribers see a unified stream.
   *
   * @internal
   */
  protected emit(input: ZamaSDKEventInput): void {
    this.sdk.emitEvent(input, this.address);
  }

  /**
   * Submit a token-scoped write transaction through the shared SDK transaction
   * pipeline. Callers keep pre-flight and operation-specific work local.
   *
   * @internal
   */
  protected async submitTransaction(params: {
    operation: TransactionOperation;
    config: WriteContractConfig;
    /** What the operation's checks ran for. The transaction is not sent if the wallet has since switched. */
    checked: CheckedSender;
    onSubmitted?: (txHash: Hex) => void;
    beforeReceipt?: (txHash: Hex) => Promise<void>;
  }): Promise<TransactionResult> {
    const { operation, config, checked, onSubmitted, beforeReceipt } = params;
    return submitSdkTransaction({
      operation,
      signer: this.#requireSigner(operation),
      provider: this.sdk.provider,
      config,
      checked,
      emit: (input) => this.emit(input),
      onSubmitted,
      beforeReceipt,
      logger: this.sdk.logger,
    });
  }
}
