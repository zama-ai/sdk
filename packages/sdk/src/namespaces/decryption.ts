import type { Address } from "viem";
import { DecryptionFailedError, requireConfigured, wrapDecryptError } from "../errors";
import type { EncryptedInput } from "../query/user-decrypt";
import type { ChainRouter } from "../chains/router";
import type {
  ClearValue,
  ClearValueOf,
  DecryptPublicValuesWithProofResult,
  DecryptTypeOptions,
  EncryptedValue,
  FheTypeName,
  RelayerRequestOptions,
} from "../relayer/types";
import type {
  BatchDecryptResult,
  DecryptionService,
  DelegatedDecryptOptions,
} from "../services/decryption-service";
import type { CachingService } from "../services/caching-service";
import type { GenericProvider, GenericSigner } from "../types";
import { requireAlignedWalletAccount } from "../utils/alignment";
import { assertNonNullable } from "../utils";
import { pLimit } from "../utils/concurrency";
import {
  assertEncryptedValueTypes,
  chunkHandlesByBitBudget,
  isEncryptedValueZero,
  zeroClearValueOf,
} from "../utils/handles";
import { withOperation } from "../telemetry";

/**
 * Public namespace for FHE decryption: the canonical way to decrypt.
 *
 * Exposed as `sdk.decryption`. Prefer these methods over the low-level
 * `sdk.relayer.decryptValues` / `decryptPublicValues`: they
 * assemble the credential bundle (transport key pair, EIP-712 permit) for you,
 * cache results, and wrap relayer errors. Reach for `sdk.relayer.*` only when
 * you must control credential assembly by hand.
 *
 * **Mixed signer requirement:** `decryptValues` and
 * `delegatedDecryptValues` need a configured signer; `decryptPublicValues`
 * and `decryptPublicValuesWithProof` do not. Each method documents its
 * requirement in its JSDoc.
 *
 * **Request chunking:** decrypt requests are split internally to stay under
 * the relayer's 2048-cleartext-bit per-request budget: callers never need to
 * size batches themselves.
 */
export class Decryption {
  readonly #signer: GenericSigner | undefined;
  readonly #provider: GenericProvider;
  readonly #router: ChainRouter;
  readonly #decryptionService: DecryptionService | undefined;
  readonly #cache: CachingService;

  /** @internal */
  constructor(opts: {
    signer: GenericSigner | undefined;
    provider: GenericProvider;
    router: ChainRouter;
    decryptionService: DecryptionService | undefined;
    cache: CachingService;
  }) {
    this.#signer = opts.signer;
    this.#provider = opts.provider;
    this.#router = opts.router;
    this.#decryptionService = opts.decryptionService;
    this.#cache = opts.cache;
  }

  #requireDecryptionService(operation: string): DecryptionService {
    return requireConfigured(this.#decryptionService, operation);
  }

  /**
   * Decrypt one or more FHE encrypted values. Results are cached: repeated calls
   * for the same encrypted value skip the relayer round-trip.
   *
   * Zero encrypted values are mapped to `0n` (or the zero of `type`) without hitting the relayer.
   * Events (`DecryptStart/End/Error`) are emitted uniformly.
   * Relayer errors are wrapped into typed SDK errors.
   *
   * @param encryptedInput - Encrypted values to decrypt, each paired with its contract address.
   * @param options - Per-call `signal` and `timeout` forwarded to the relayer round-trip, and the
   *   FHE `type` every value must have, which types the result.
   * @returns A record mapping each encrypted value to its decrypted clear-text value.
   * @throws if a value is not of `type`, before any cache read or relayer call.
   *   {@link EncryptedValueTypeMismatchError}
   * @throws if no signer is configured. {@link SignerNotConfiguredError}
   * @throws if signer and provider are on different chains. {@link ChainMismatchError}
   * @throws if the wallet has switched to another account when the decrypt needs a permit.
   *   {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * const values = await sdk.decryption.decryptValues(
   *   [{ encryptedValue: balance, contractAddress: cUSDT }],
   *   { type: "euint64" },
   * );
   * console.log(values[balance]); // 1000n, typed as bigint
   * ```
   */
  async decryptValues<T extends FheTypeName | undefined = undefined>(
    encryptedInput: EncryptedInput[],
    options?: RelayerRequestOptions & DecryptTypeOptions<T>,
  ): Promise<Record<EncryptedValue, ClearValueOf<T>>> {
    return this.#decryptValues(encryptedInput, options);
  }

  /**
   * {@link decryptValues} for `account`, the wallet account the caller resolved earlier.
   *
   * @throws if the wallet's account is not `account`, before any cached value is read.
   *   {@link WalletAccountChangedError}
   * @internal
   */
  async decryptValuesForAccount<T extends FheTypeName | undefined = undefined>(
    encryptedInput: EncryptedInput[],
    account: Address,
    options?: RelayerRequestOptions & DecryptTypeOptions<T>,
  ): Promise<Record<EncryptedValue, ClearValueOf<T>>> {
    return this.#decryptValues(encryptedInput, options, account);
  }

  async #decryptValues<T extends FheTypeName | undefined>(
    encryptedInput: EncryptedInput[],
    options: (RelayerRequestOptions & DecryptTypeOptions<T>) | undefined,
    expected?: Address,
  ): Promise<Record<EncryptedValue, ClearValueOf<T>>> {
    assertEncryptedValueTypes(
      encryptedInput.map((input) => input.encryptedValue),
      options?.type,
    );
    const service = this.#requireDecryptionService("decryptValues");
    // Cached values are scoped to the requester, so only the wallet's own account may read them.
    const { address } = await requireAlignedWalletAccount(
      "decryptValues",
      this.#signer,
      this.#provider,
      expected,
    );
    return service.decryptValues(encryptedInput, address, withOperation(options, "decrypt-values"));
  }

  /**
   * Decrypt one or more FHE encrypted values using delegated credentials.
   *
   * Mirrors {@link decryptValues} with delegated credentials: same caching,
   * zero-value short-circuit and `type` check. Before reading from cache or calling the relayer,
   * every non-zero encrypted value's contract must have an active delegation from the
   * delegator to the connected signer; missing or expired delegations fail fast.
   *
   * @param encryptedInputs - FHE encrypted values paired with their contract addresses.
   * @param delegatorAddress - The address that granted delegation rights.
   * @param options - Delegated-decrypt options. By default the call rides out the
   *   gateway propagation window ({@link DelegatedDecryptOptions.waitForPropagation});
   *   pass `{ waitForPropagation: false }` to fail fast instead. `type` checks and types
   *   the values as in {@link decryptValues}.
   * @returns Map of encrypted value → clear-text value.
   * @throws if a value is not of `type`, before any cache read or relayer call.
   *   {@link EncryptedValueTypeMismatchError}
   * @throws if the wallet has switched to another account when the decrypt needs a permit.
   *   {@link WalletAccountChangedError}
   *
   * @example
   * ```ts
   * const values = await sdk.decryption.delegatedDecryptValues([
   *   { encryptedValue: balance, contractAddress: tokenAddr },
   * ], delegatorAddr);
   * console.log(values[balance]); // 1000n
   * ```
   */
  delegatedDecryptValues<T extends FheTypeName | undefined = undefined>(
    encryptedInputs: EncryptedInput[],
    delegatorAddress: Address,
    options?: DelegatedDecryptOptions & DecryptTypeOptions<T>,
  ): Promise<Record<EncryptedValue, ClearValueOf<T>>>;
  /**
   * Same as the three-argument form, with an `accountAddress` that is ignored.
   *
   * @deprecated `accountAddress` is ignored. Call
   *   `delegatedDecryptValues(encryptedInputs, delegatorAddress, options)` instead.
   */
  delegatedDecryptValues<T extends FheTypeName | undefined = undefined>(
    encryptedInputs: EncryptedInput[],
    delegatorAddress: Address,
    accountAddress: Address | undefined,
    options?: DelegatedDecryptOptions & DecryptTypeOptions<T>,
  ): Promise<Record<EncryptedValue, ClearValueOf<T>>>;
  async delegatedDecryptValues<T extends FheTypeName | undefined>(
    encryptedInputs: EncryptedInput[],
    delegatorAddress: Address,
    optionsOrAccountAddress?: (DelegatedDecryptOptions & DecryptTypeOptions<T>) | Address,
    deprecatedOptions?: DelegatedDecryptOptions & DecryptTypeOptions<T>,
  ): Promise<Record<EncryptedValue, ClearValueOf<T>>> {
    const options =
      typeof optionsOrAccountAddress === "string"
        ? deprecatedOptions
        : (optionsOrAccountAddress ?? deprecatedOptions);
    assertEncryptedValueTypes(
      encryptedInputs.map((input) => input.encryptedValue),
      options?.type,
    );
    const service = this.#requireDecryptionService("delegatedDecryptValues");
    const account = await requireAlignedWalletAccount(
      "delegatedDecryptValues",
      this.#signer,
      this.#provider,
    );
    return service.delegatedDecryptValues(
      encryptedInputs,
      delegatorAddress,
      account.address,
      withOperation(options, "delegated-decrypt-values"),
    );
  }

  /**
   * Publicly decrypt one or more FHE encrypted values.
   *
   * Requires no signer, transport key pair, or permit. Returns cached values
   * from `storage` when available and only calls the relayer for uncached
   * values. Zero encrypted values (32 zero bytes) resolve to `0n` (or the zero
   * of `type`) without hitting the relayer. If you need a KMS proof for on-chain verification,
   * call {@link decryptPublicValuesWithProof} instead.
   *
   * @param encryptedValues - FHE encrypted values to decrypt publicly.
   * @param options - Per-call `signal` and `timeout` forwarded to the relayer, and the FHE
   *   `type` every value must have, as in {@link decryptValues}.
   * @returns A record mapping each encrypted value to its decrypted clear-text value.
   * @throws if a value is not of `type`, before any cache read or relayer call.
   *   {@link EncryptedValueTypeMismatchError}
   * @throws if the relayer rejects the request. {@link RelayerRequestFailedError}
   * @throws if decryption fails, `signal` is already aborted, or the relayer returns a different number of clear values than requested. {@link DecryptionFailedError}
   *
   * @example
   * ```ts
   * const values = await sdk.decryption.decryptPublicValues([totalSupply]);
   * console.log(values[totalSupply]); // 1000000n
   * ```
   */
  async decryptPublicValues<T extends FheTypeName | undefined = undefined>(
    encryptedValues: EncryptedValue[],
    options?: RelayerRequestOptions & DecryptTypeOptions<T>,
  ): Promise<Record<EncryptedValue, ClearValueOf<T>>> {
    const { type, ...rest } = options ?? {};
    assertEncryptedValueTypes(encryptedValues, type);
    const relayerOptions = withOperation(rest, "decrypt-public-values");
    // Keyed by lowercase so mixed-case duplicates share one cache read and one relayer slot.
    const unique = new Map<string, EncryptedValue>();
    for (const encryptedValue of encryptedValues) {
      const key = encryptedValue.toLowerCase();
      if (!unique.has(key)) {
        unique.set(key, encryptedValue);
      }
    }
    const clearByKey = new Map<string, ClearValue>();
    try {
      // A full cache hit never reaches the relayer, which would otherwise reject an aborted signal.
      relayerOptions.signal?.throwIfAborted();
      const entries = [...unique];
      const cached = await Promise.all(
        entries.map(async ([, encryptedValue]) =>
          isEncryptedValueZero(encryptedValue)
            ? zeroClearValueOf<FheTypeName | undefined>(type)
            : this.#cache.getPublic(encryptedValue),
        ),
      );
      const missing: EncryptedValue[] = [];
      entries.forEach(([key, encryptedValue], i) => {
        const clear = cached[i];
        if (clear === null) {
          missing.push(encryptedValue);
        } else {
          clearByKey.set(key, clear);
        }
      });
      const outcomes = await pLimit(
        chunkHandlesByBitBudget(missing).map((chunk) => async (): Promise<unknown> => {
          try {
            const values = await this.#router.relayer.decryptPublicValues({
              encryptedValues: chunk,
              options: relayerOptions,
            });
            if (values.length !== chunk.length) {
              throw new DecryptionFailedError(
                `Public decryption returned ${values.length} clear values for ${chunk.length} encrypted values`,
              );
            }
            await Promise.all(
              chunk.map(async (encryptedValue, i) => {
                const decrypted = values[i];
                assertNonNullable(decrypted, `values[${i}]`);
                clearByKey.set(encryptedValue.toLowerCase(), decrypted.value);
                await this.#cache.setPublic(encryptedValue, decrypted.value);
              }),
            );
            return undefined;
          } catch (error) {
            return error;
          }
        }),
        5,
      );
      // Settle every chunk first so a failure does not leave sibling requests running unobserved.
      const failure = outcomes.find((outcome) => outcome !== undefined);
      if (failure !== undefined) {
        throw failure;
      }
    } catch (error) {
      throw wrapDecryptError(error, "Public decryption failed");
    }
    const result: Record<EncryptedValue, ClearValue> = {};
    for (const encryptedValue of encryptedValues) {
      const clear = clearByKey.get(encryptedValue.toLowerCase());
      assertNonNullable(clear, `clear value for ${encryptedValue}`);
      result[encryptedValue] = clear;
    }
    return result as Record<EncryptedValue, ClearValueOf<T>>;
  }

  /**
   * Publicly decrypt one or more FHE encrypted values and return the KMS decryption proof.
   *
   * Requires no signer, transport key pair, or permit. Use this when a
   * contract needs to verify the decryption on-chain (e.g. `finalizeUnwrap`);
   * otherwise prefer {@link decryptPublicValues}. Because a proof only verifies
   * for the exact list it was issued for, this method always calls the relayer
   * for non-empty inputs while still caching each clear value for later
   * {@link decryptPublicValues} calls.
   *
   * @param encryptedValues - FHE encrypted values to decrypt publicly.
   * @param options - Per-call `signal` and `timeout` forwarded to the relayer round-trip.
   * @returns Clear-text values, ABI-encoded values, and the decryption proof.
   * @throws if the relayer rejects the request. {@link RelayerRequestFailedError}
   * @throws if decryption fails or the relayer's response does not match the requested encrypted values. {@link DecryptionFailedError}
   *
   * @example
   * ```ts
   * const { clearValues, decryptionProof, abiEncodedClearValues } =
   *   await sdk.decryption.decryptPublicValuesWithProof([encryptedValue]);
   * ```
   */
  async decryptPublicValuesWithProof(
    encryptedValues: EncryptedValue[],
    options?: RelayerRequestOptions,
  ): Promise<DecryptPublicValuesWithProofResult> {
    const relayerOptions = withOperation(options, "decrypt-public-values-with-proof");
    if (encryptedValues.length === 0) {
      return { clearValues: {}, decryptionProof: "0x", abiEncodedClearValues: "0x" };
    }
    try {
      const result = await this.#router.relayer.decryptPublicValuesWithSignatures({
        encryptedValues,
        options: relayerOptions,
      });
      const { handlesList } = result.checkSignaturesArgs;
      // The proof only verifies for the list it was issued for, so an answer
      // for any other list must not reach the caller or the cache.
      if (
        handlesList.length !== encryptedValues.length ||
        result.clearValues.length !== encryptedValues.length ||
        handlesList.some((handle, i) => handle.toLowerCase() !== encryptedValues[i]?.toLowerCase())
      ) {
        throw new DecryptionFailedError(
          "Public decryption response does not match the requested encrypted values",
        );
      }
      const clearValues: Record<EncryptedValue, ClearValue> = {};
      await Promise.all(
        handlesList.map(async (handle, i) => {
          const decrypted = result.clearValues[i];
          assertNonNullable(decrypted, `result.clearValues[${i}]`);
          clearValues[handle] = decrypted.value;
          await this.#cache.setPublic(handle, decrypted.value);
        }),
      );
      return {
        clearValues,
        abiEncodedClearValues: result.checkSignaturesArgs.abiEncodedCleartexts,
        decryptionProof: result.checkSignaturesArgs.decryptionProof,
      };
    } catch (error) {
      throw wrapDecryptError(error, "Public decryption failed");
    }
  }

  /**
   * Batch-decrypt delegated encrypted values with per-entry error isolation.
   *
   * Attempts a single batch request first. If the batch fails with a non-fatal
   * error (e.g. one entry is invalid), falls back to per-entry decryption so
   * healthy entries still resolve. Each item in the result carries either a
   * decrypted value or an error: callers decide how to surface partial failures.
   *
   * @param encryptedInputs - FHE encrypted values paired with their contract addresses.
   * @param delegatorAddress - The address that granted delegation rights.
   * @param maxConcurrency - Maximum parallel decrypt calls during per-entry fallback.
   * @param waitForPropagation - Ride out the gateway propagation window on the
   *   initial batch attempt (default `true`). See {@link DelegatedDecryptOptions.waitForPropagation}.
   * @param type - FHE type every value must have, as in {@link decryptValues}. An entry of
   *   another type fails alone with {@link EncryptedValueTypeMismatchError}; the others still decrypt.
   * @returns Per-entry results, each with a value or an error.
   * @throws if no signer is configured. {@link SignerNotConfiguredError}
   * @throws if signer and provider are on different chains. {@link ChainMismatchError}
   * @throws A failure that affects the whole session (rejected signature, RPC
   * rate limit, revoked KMS context, stored permits that cannot be checked, a
   * wallet account switch) rejects the call instead of landing in a per-entry error.
   *
   * @example
   * ```ts
   * const result = await sdk.decryption.delegatedBatchDecryptValues({
   *   encryptedInputs: [
   *     { encryptedValue: encryptedValue1, contractAddress: tokenA },
   *     { encryptedValue: encryptedValue2, contractAddress: tokenB },
   *   ],
   *   delegatorAddress: "0xDelegator",
   *   maxConcurrency: 5,
   * });
   * for (const item of result.items) {
   *   if (item.error) console.error(item.encryptedValue, item.error);
   *   else console.log(item.encryptedValue, item.value);
   * }
   * ```
   */
  async delegatedBatchDecryptValues<T extends FheTypeName | undefined = undefined>({
    encryptedInputs,
    delegatorAddress,
    maxConcurrency,
    waitForPropagation,
    operation,
    type,
  }: {
    encryptedInputs: EncryptedInput[];
    delegatorAddress: Address;
    /** @deprecated Ignored; leave unset. */
    accountAddress?: Address;
    maxConcurrency?: number;
  } & DelegatedDecryptOptions &
    DecryptTypeOptions<T>): Promise<BatchDecryptResult<T>> {
    const service = this.#requireDecryptionService("delegatedBatchDecryptValues");
    const account = await requireAlignedWalletAccount(
      "delegatedBatchDecryptValues",
      this.#signer,
      this.#provider,
    );
    return service.delegatedBatchDecryptHandlesAs({
      encryptedInputs,
      delegatorAddress,
      delegateAddress: account.address,
      maxConcurrency,
      waitForPropagation,
      operation: operation ?? "delegated-batch-decrypt-values",
      type,
    });
  }
}
