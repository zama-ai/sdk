import {
  ConfigurationError,
  DecryptionFailedError,
  EncryptedValueTypeMismatchError,
  RpcRateLimitError,
} from "../../errors";
import { describe, encryptedValueOfType, expect, test, vi } from "../../test-fixtures";
import { Token } from "../token";
import { MAX_UINT64 } from "../../contracts/constants";
import { getAddress, type Address } from "viem";
import type { ClearValue, EncryptedValue } from "../../relayer/types";
import type { GenericProvider, ReadContractConfig } from "../../types";
import type { ZamaSDK } from "../../zama-sdk";
import type { TypedValue } from "@fhevm/sdk/types";

const TOKEN_A = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const TOKEN_B = "0x7A7a7A7a7a7a7a7A7a7a7a7A7a7A7A7A7A7A7a7A" as Address;
const TOKEN_C = getAddress("0x2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e");
const DELEGATOR = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as Address;
const DELEGATE = "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB" as Address;
const HANDLE_A = encryptedValueOfType("euint64", "a1");
const ZERO_HANDLE = ("0x" + "0".repeat(64)) as EncryptedValue;
const HANDLE_B = encryptedValueOfType("euint64", "b2");
const HANDLE_C = encryptedValueOfType("euint64", "c3");

/**
 * Answers `confidentialBalanceOf` with the handle of each token, or rejects with its error.
 * The returned `multicall` answers the same reads and rejects as a whole when one rejects.
 */
function mockBalanceReads(
  provider: GenericProvider,
  balances: Record<Address, EncryptedValue | Error>,
) {
  const read = async (call: ReadContractConfig) => {
    const balance = balances[call.address];
    if (call.functionName !== "confidentialBalanceOf" || balance === undefined) {
      throw new Error(`Unexpected read ${call.functionName} on ${call.address}`);
    }
    if (balance instanceof Error) {
      throw balance;
    }
    return balance;
  };
  vi.mocked(provider.readContract).mockImplementation(read as GenericProvider["readContract"]);
  return vi.fn(async ({ calls }: { calls: readonly ReadContractConfig[] }) =>
    Promise.all(calls.map(read)),
  ) as unknown as NonNullable<GenericProvider["multicall"]>;
}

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
      .mockResolvedValueOnce(MAX_UINT64) // getDelegationExpiry(tokenB) → permanent
      .mockResolvedValueOnce(0n); // getDelegationExpiry(wildcard) → none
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

  test("reports the delegation error on cache hit when delegation is revoked", async ({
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

    const { results, errors } = await Token.batchDecryptBalancesAs([token], {
      delegatorAddress: DELEGATOR,
    });
    expect(results.size).toBe(0);
    expect(errors.get(TOKEN_A)).toMatchObject({ code: "DELEGATION_NOT_FOUND" });
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("reports the delegation error when no delegation exists", async ({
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

    const { results, errors } = await Token.batchDecryptBalancesAs([token], {
      delegatorAddress: DELEGATOR,
    });
    expect(results.size).toBe(0);
    expect(errors.get(TOKEN_A)).toMatchObject({ code: "DELEGATION_NOT_FOUND" });
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("reports the delegation error when delegation has expired", async ({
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

    const { results, errors } = await Token.batchDecryptBalancesAs([token], {
      delegatorAddress: DELEGATOR,
    });
    expect(results.size).toBe(0);
    expect(errors.get(TOKEN_A)).toMatchObject({ code: "DELEGATION_EXPIRED" });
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

  test("returns every error when every token failed", async ({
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

    const { results, errors } = await Token.batchDecryptBalancesAs(tokens, {
      delegatorAddress: DELEGATOR,
      encryptedValues: [HANDLE_A, HANDLE_B],
    });

    expect(results.size).toBe(0);
    expect(errors.get(TOKEN_A)?.message).toBe(`No value for ${HANDLE_A}`);
    expect(errors.get(TOKEN_B)?.message).toBe(`No value for ${HANDLE_B}`);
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

  test("reads every balance in one multicall and decrypts each for its token", async ({
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const provider = createMockProvider();
    provider.multicall = mockBalanceReads(provider, {
      [TOKEN_A]: HANDLE_A,
      [TOKEN_B]: HANDLE_B,
      [TOKEN_C]: HANDLE_C,
    });
    const sdk = createSDK({ signer: createMockSigner(DELEGATE), provider });
    stubDelegatedBatchDecrypt(sdk, { [HANDLE_A]: 1n, [HANDLE_B]: 2n, [HANDLE_C]: 3n });

    const { results, errors } = await Token.batchDecryptBalancesAs(
      [TOKEN_A, TOKEN_B, TOKEN_C].map((address) => new Token(sdk, address)),
      { delegatorAddress: DELEGATOR },
    );

    expect(results).toEqual(
      new Map([
        [TOKEN_A, 1n],
        [TOKEN_B, 2n],
        [TOKEN_C, 3n],
      ]),
    );
    expect(errors.size).toBe(0);
    expect(provider.multicall).toHaveBeenCalledOnce();
    expect(provider.readContract).not.toHaveBeenCalled();
  });

  test("reads each balance on its own when the multicall fails, and reports only the token that reverts", async ({
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const provider = createMockProvider();
    provider.multicall = mockBalanceReads(provider, {
      [TOKEN_A]: HANDLE_A,
      [TOKEN_B]: new Error("execution reverted"),
      [TOKEN_C]: HANDLE_C,
    });
    const sdk = createSDK({ signer: createMockSigner(DELEGATE), provider });
    stubDelegatedBatchDecrypt(sdk, { [HANDLE_A]: 1n, [HANDLE_C]: 3n });

    const { results, errors } = await Token.batchDecryptBalancesAs(
      [TOKEN_A, TOKEN_B, TOKEN_C].map((address) => new Token(sdk, address)),
      { delegatorAddress: DELEGATOR },
    );

    expect(results).toEqual(
      new Map([
        [TOKEN_A, 1n],
        [TOKEN_C, 3n],
      ]),
    );
    expect([...errors.keys()]).toEqual([TOKEN_B]);
    expect(errors.get(TOKEN_B)).toMatchObject({ message: "execution reverted" });
  });

  test("reports the rate limit for every token without reading balances one by one", async ({
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const provider = createMockProvider();
    const rateLimit = Object.assign(new Error("limit exceeded"), { code: -32005 });
    provider.multicall = vi.fn().mockRejectedValue(rateLimit);
    const sdk = createSDK({ signer: createMockSigner(DELEGATE), provider });
    const decrypt = stubDelegatedBatchDecrypt(sdk, {});

    const { results, errors } = await Token.batchDecryptBalancesAs(
      [TOKEN_A, TOKEN_B, TOKEN_C].map((address) => new Token(sdk, address)),
      { delegatorAddress: DELEGATOR },
    );

    expect(provider.readContract).not.toHaveBeenCalled();
    expect(decrypt).not.toHaveBeenCalled();
    expect(results.size).toBe(0);
    expect([...errors.keys()]).toEqual([TOKEN_A, TOKEN_B, TOKEN_C]);
    for (const error of errors.values()) {
      expect(error).toMatchObject({ code: "DECRYPTION_FAILED", cause: rateLimit });
    }
  });

  test("rejects with a fatal multicall error without reading balances one by one", async ({
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const provider = createMockProvider();
    const fatal = new ConfigurationError("provider misconfigured");
    provider.multicall = vi.fn().mockRejectedValue(fatal);
    const sdk = createSDK({ signer: createMockSigner(DELEGATE), provider });
    const decrypt = stubDelegatedBatchDecrypt(sdk, {});

    await expect(
      Token.batchDecryptBalancesAs(
        [TOKEN_A, TOKEN_B].map((address) => new Token(sdk, address)),
        { delegatorAddress: DELEGATOR },
      ),
    ).rejects.toBe(fatal);
    expect(provider.readContract).not.toHaveBeenCalled();
    expect(decrypt).not.toHaveBeenCalled();
  });

  test("returns the same balances without multicall", async ({
    createMockSigner,
    createMockProvider,
    createSDK,
  }) => {
    const provider = createMockProvider();
    mockBalanceReads(provider, { [TOKEN_A]: HANDLE_A, [TOKEN_B]: HANDLE_B, [TOKEN_C]: HANDLE_C });
    const sdk = createSDK({ signer: createMockSigner(DELEGATE), provider });
    stubDelegatedBatchDecrypt(sdk, { [HANDLE_A]: 1n, [HANDLE_B]: 2n, [HANDLE_C]: 3n });

    const { results, errors } = await Token.batchDecryptBalancesAs(
      [TOKEN_A, TOKEN_B, TOKEN_C].map((address) => new Token(sdk, address)),
      { delegatorAddress: DELEGATOR },
    );

    expect(results).toEqual(
      new Map([
        [TOKEN_A, 1n],
        [TOKEN_B, 2n],
        [TOKEN_C, 3n],
      ]),
    );
    expect(errors.size).toBe(0);
    expect(provider.readContract).toHaveBeenCalledTimes(3);
  });
});
