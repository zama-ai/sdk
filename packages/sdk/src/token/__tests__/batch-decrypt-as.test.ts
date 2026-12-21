import {
  DecryptionFailedError,
  EncryptedValueTypeMismatchError,
  RpcRateLimitError,
} from "../../errors";
import { describe, encryptedValueOfType, expect, test, vi } from "../../test-fixtures";
import { Token } from "../token";
import { MAX_UINT64 } from "../../contracts/constants";
import type { Address } from "viem";
import type { ClearValue, EncryptedValue } from "../../relayer/types";
import type { ZamaSDK } from "../../zama-sdk";
import type { TypedValue } from "@fhevm/sdk/types";

const TOKEN_A = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const TOKEN_B = "0x7A7a7A7a7a7a7a7A7a7a7a7A7a7A7A7A7A7A7a7A" as Address;
const DELEGATOR = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as Address;
const DELEGATE = "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB" as Address;
const HANDLE_A = encryptedValueOfType("euint64", "a1");
const ZERO_HANDLE = ("0x" + "0".repeat(64)) as EncryptedValue;
const HANDLE_B = encryptedValueOfType("euint64", "b2");

/**
 * Swap out the SDK's delegated batch decrypt call so these tests can focus on
 * Token batching without priming the full EIP-712 sign flow.
 */
function stubDelegatedBatchDecrypt(sdk: ZamaSDK, values: Record<EncryptedValue, ClearValue>) {
  const stub = vi
    .fn()
    .mockImplementation(
      async ({
        encryptedInputs,
      }: {
        encryptedInputs: { encryptedValue: EncryptedValue; contractAddress: Address }[];
      }) => ({
        items: encryptedInputs.map(({ encryptedValue, contractAddress }) => {
          const value = values[encryptedValue];
          return value !== undefined
            ? { encryptedValue, contractAddress, value }
            : {
                encryptedValue,
                contractAddress,
                error: new DecryptionFailedError(`No value for ${encryptedValue}`),
              };
        }),
      }),
    );
  Object.defineProperty(sdk.decryption, "delegatedBatchDecryptValues", {
    value: stub,
    configurable: true,
  });
  return stub;
}

describe("Token.batchDecryptBalancesAs", () => {
  test("decrypts balances for multiple tokens using delegated credentials", async ({
    relayer,
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const delegateSigner = createMockSigner(DELEGATE);
    const delegateProvider = createMockProvider();
    const delegateSdk = createSDK({ signer: delegateSigner, provider: delegateProvider });

    vi.mocked(delegateProvider.readContract)
      .mockResolvedValueOnce(HANDLE_A) // confidentialBalanceOf(tokenA)
      .mockResolvedValueOnce(HANDLE_B) // confidentialBalanceOf(tokenB)
      .mockResolvedValueOnce(MAX_UINT64) // getDelegationExpiry(tokenA) → permanent
      .mockResolvedValueOnce(0n) // getDelegationExpiry(tokenA, wildcard) → unused, tokenA already active
      .mockResolvedValueOnce(MAX_UINT64) // getDelegationExpiry(tokenB) → permanent
      .mockResolvedValueOnce(0n); // getDelegationExpiry(tokenB, wildcard) → unused, tokenB already active
    vi.mocked(relayer.decryptValues)
      .mockResolvedValueOnce([{ type: "uint64", value: 100n } as TypedValue])
      .mockResolvedValueOnce([{ type: "uint64", value: 200n } as TypedValue]);

    const tokenA = new Token(delegateSdk, TOKEN_A);
    const tokenB = new Token(delegateSdk, TOKEN_B);

    const { results, errors } = await Token.batchDecryptBalancesAs([tokenA, tokenB], {
      delegatorAddress: DELEGATOR,
    });

    expect(results.get(TOKEN_A)).toBe(100n);
    expect(results.get(TOKEN_B)).toBe(200n);
    expect(errors.size).toBe(0);
    expect(relayer.decryptValues).toHaveBeenCalledWith(
      expect.objectContaining({ options: { operation: "batch-decrypt-balances-as" } }),
    );
  });

  test("returns empty maps for an empty token list", async () => {
    const { results, errors } = await Token.batchDecryptBalancesAs([], {
      delegatorAddress: DELEGATOR,
    });
    expect(results.size).toBe(0);
    expect(errors.size).toBe(0);
  });

  test("returns 0n for zero handles without calling relayer", async ({
    relayer,
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const delegateSigner = createMockSigner(DELEGATE);
    const delegateProvider = createMockProvider();
    const delegateSdk = createSDK({ signer: delegateSigner, provider: delegateProvider });
    const ZERO = ("0x" + "00".repeat(32)) as EncryptedValue;

    vi.mocked(delegateProvider.readContract).mockResolvedValueOnce(ZERO);

    const token = new Token(delegateSdk, TOKEN_A);

    const { results } = await Token.batchDecryptBalancesAs([token], {
      delegatorAddress: DELEGATOR,
    });

    expect(results.get(TOKEN_A)).toBe(0n);
    expect(relayer.decryptValues).not.toHaveBeenCalled();
    // Pre-flight is skipped only when every handle is zero: zero balances
    // need no authorization, so getDelegationExpiry never calls readContract.
    expect(delegateProvider.readContract).toHaveBeenCalledTimes(1);
  });

  test("runs pre-flight delegation check even when balance is pre-cached", async ({
    relayer,
    createMockSigner,
    createMockProvider,
    createSDK,
    cachingService,
  }) => {
    const delegateSigner = createMockSigner(DELEGATE);
    const delegateProvider = createMockProvider();
    const delegateSdk = createSDK({ signer: delegateSigner, provider: delegateProvider });
    await cachingService.writer().set(DELEGATE, TOKEN_A, HANDLE_A, 42n, DELEGATOR);

    vi.mocked(delegateProvider.readContract)
      .mockResolvedValueOnce(HANDLE_A) // confidentialBalanceOf
      .mockResolvedValueOnce(MAX_UINT64) // getDelegationExpiry → permanent
      .mockResolvedValueOnce(0n); // getDelegationExpiry (wildcard) → unused, already active

    const token = new Token(delegateSdk, TOKEN_A);

    const { results } = await Token.batchDecryptBalancesAs([token], {
      delegatorAddress: DELEGATOR,
    });

    // Delegation check now fires even when the cache resolves everything, so
    // revoked delegations can't leak stale cached values.
    expect(delegateProvider.readContract).toHaveBeenCalledTimes(3);
    expect(relayer.decryptValues).not.toHaveBeenCalled();
    expect(results.get(TOKEN_A)).toBe(42n);
  });

  test("throws the delegation error on cache hit when delegation is revoked", async ({
    relayer,
    createMockSigner,
    createMockProvider,
    createSDK,
    cachingService,
  }) => {
    const delegateSigner = createMockSigner(DELEGATE);
    const delegateProvider = createMockProvider();
    const delegateSdk = createSDK({ signer: delegateSigner, provider: delegateProvider });
    await cachingService.writer().set(DELEGATE, TOKEN_A, HANDLE_A, 42n, DELEGATOR);

    vi.mocked(delegateProvider.readContract)
      .mockResolvedValueOnce(HANDLE_A) // confidentialBalanceOf
      .mockResolvedValueOnce(0n) // getDelegationExpiry → revoked
      .mockResolvedValueOnce(0n); // getDelegationExpiry (wildcard) → also not delegated

    const token = new Token(delegateSdk, TOKEN_A);

    await expect(
      Token.batchDecryptBalancesAs([token], { delegatorAddress: DELEGATOR }),
    ).rejects.toMatchObject({ code: "DELEGATION_NOT_FOUND" });
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("throws the delegation error when no delegation exists", async ({
    relayer,
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const delegateSigner = createMockSigner(DELEGATE);
    const delegateProvider = createMockProvider();
    const delegateSdk = createSDK({ signer: delegateSigner, provider: delegateProvider });

    vi.mocked(delegateProvider.readContract)
      .mockResolvedValueOnce(HANDLE_A) // confidentialBalanceOf → non-zero, goes to uncached
      .mockResolvedValueOnce(0n) // getDelegationExpiry → no delegation
      .mockResolvedValueOnce(0n); // getDelegationExpiry (wildcard) → also not delegated

    const token = new Token(delegateSdk, TOKEN_A);

    await expect(
      Token.batchDecryptBalancesAs([token], { delegatorAddress: DELEGATOR }),
    ).rejects.toMatchObject({ code: "DELEGATION_NOT_FOUND" });
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("throws the delegation error when delegation has expired", async ({
    relayer,
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const delegateSigner = createMockSigner(DELEGATE);
    const delegateProvider = createMockProvider();
    const delegateSdk = createSDK({ signer: delegateSigner, provider: delegateProvider });

    vi.mocked(delegateProvider.readContract)
      .mockResolvedValueOnce(HANDLE_A)
      .mockResolvedValueOnce(1000n) // past timestamp
      .mockResolvedValueOnce(0n); // getDelegationExpiry (wildcard) → also not delegated
    vi.mocked(delegateProvider.getBlockTimestamp).mockResolvedValue(2000n);

    const token = new Token(delegateSdk, TOKEN_A);

    await expect(
      Token.batchDecryptBalancesAs([token], { delegatorAddress: DELEGATOR }),
    ).rejects.toMatchObject({ code: "DELEGATION_EXPIRED" });
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("returns a failed token in errors instead of a zero balance", async ({
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const delegateSdk = createSDK({
      signer: createMockSigner(DELEGATE),
      provider: createMockProvider(),
    });
    const tokens = [new Token(delegateSdk, TOKEN_A), new Token(delegateSdk, TOKEN_B)];
    stubDelegatedBatchDecrypt(delegateSdk, { [HANDLE_A]: 100n });

    const { results, errors } = await Token.batchDecryptBalancesAs(tokens, {
      delegatorAddress: DELEGATOR,
      encryptedValues: [HANDLE_A, HANDLE_B],
    });

    expect(results.get(TOKEN_A)).toBe(100n);
    expect(results.has(TOKEN_B)).toBe(false);
    expect(errors.get(TOKEN_B)).toBeInstanceOf(DecryptionFailedError);
  });

  test("returns a token whose balance is not a euint64 as a type mismatch for that token", async ({
    relayer,
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const delegateProvider = createMockProvider();
    const delegateSdk = createSDK({
      signer: createMockSigner(DELEGATE),
      provider: delegateProvider,
    });
    const tokens = [new Token(delegateSdk, TOKEN_A), new Token(delegateSdk, TOKEN_B)];
    vi.mocked(delegateProvider.readContract).mockResolvedValue(MAX_UINT64); // every delegation active
    vi.mocked(relayer.decryptValues).mockResolvedValueOnce([
      { type: "uint64", value: 100n } as TypedValue,
    ]);

    const { results, errors } = await Token.batchDecryptBalancesAs(tokens, {
      delegatorAddress: DELEGATOR,
      encryptedValues: [HANDLE_A, encryptedValueOfType("ebool", "b2")],
    });

    expect(results.get(TOKEN_A)).toBe(100n);
    expect(results.has(TOKEN_B)).toBe(false);
    expect(errors.get(TOKEN_B)).toBeInstanceOf(EncryptedValueTypeMismatchError);
  });

  test("throws the first error when every token failed", async ({
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const delegateSdk = createSDK({
      signer: createMockSigner(DELEGATE),
      provider: createMockProvider(),
    });
    const tokens = [new Token(delegateSdk, TOKEN_A), new Token(delegateSdk, TOKEN_B)];
    stubDelegatedBatchDecrypt(delegateSdk, {});

    await expect(
      Token.batchDecryptBalancesAs(tokens, {
        delegatorAddress: DELEGATOR,
        encryptedValues: [HANDLE_A, HANDLE_B],
      }),
    ).rejects.toThrow(`No value for ${HANDLE_A}`);
  });

  test("throws when the same token appears twice and fails both times", async ({
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const delegateSdk = createSDK({
      signer: createMockSigner(DELEGATE),
      provider: createMockProvider(),
    });
    const tokens = [new Token(delegateSdk, TOKEN_A), new Token(delegateSdk, TOKEN_A)];
    stubDelegatedBatchDecrypt(delegateSdk, {});

    await expect(
      Token.batchDecryptBalancesAs(tokens, {
        delegatorAddress: DELEGATOR,
        encryptedValues: [HANDLE_A, HANDLE_B],
      }),
    ).rejects.toBeInstanceOf(DecryptionFailedError);
  });

  test("rejects the whole call on a session-wide decrypt failure", async ({
    relayer,
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const delegateProvider = createMockProvider();
    const delegateSdk = createSDK({
      signer: createMockSigner(DELEGATE),
      provider: delegateProvider,
    });
    const tokens = [new Token(delegateSdk, TOKEN_A), new Token(delegateSdk, TOKEN_B)];
    vi.mocked(delegateProvider.readContract).mockResolvedValue(MAX_UINT64); // every delegation active
    const fatal = new RpcRateLimitError("throttled");
    vi.mocked(relayer.decryptValues).mockRejectedValue(fatal);

    // Token A resolves to 0n without the relayer, so only a fatal rejection fails the call.
    await expect(
      Token.batchDecryptBalancesAs(tokens, {
        delegatorAddress: DELEGATOR,
        encryptedValues: [ZERO_HANDLE, HANDLE_B],
      }),
    ).rejects.toBe(fatal);
  });

  test("succeeds even when cache write fails", async ({
    createMockSigner,
    createMockProvider,
    createSDK,
    createMockStorage,
  }) => {
    const delegateSigner = createMockSigner(DELEGATE);
    const delegateProvider = createMockProvider();
    const storage = createMockStorage();
    const delegateSdk = createSDK({ signer: delegateSigner, provider: delegateProvider, storage });

    vi.mocked(delegateProvider.readContract)
      .mockResolvedValueOnce(HANDLE_A)
      .mockResolvedValueOnce(MAX_UINT64);

    const token = new Token(delegateSdk, TOKEN_A);
    stubDelegatedBatchDecrypt(delegateSdk, { [HANDLE_A]: 99n });

    // Sabotage the storage so any cache write fails: decrypt should still succeed.
    vi.spyOn(storage, "set").mockRejectedValue(new Error("storage full"));

    const { results } = await Token.batchDecryptBalancesAs([token], {
      delegatorAddress: DELEGATOR,
    });

    expect(results.get(TOKEN_A)).toBe(99n);
  });
});
