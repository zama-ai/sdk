import { getAddress, type Address } from "viem";
import {
  DecryptionFailedError,
  RevokedKmsContextError,
  RpcRateLimitError,
  WalletAccountChangedError,
  type ZamaError,
} from "../../errors";
import type { EncryptedValue } from "../../relayer/types";
import { describe, expect, test, vi } from "../../test-fixtures";
import { batchBalancesOf } from "../batch-balances";
import { Token } from "../token";
import type { ZamaSDK } from "../../zama-sdk";
import type { TypedValue } from "@fhevm/sdk/types";

const TOKEN_COUNT = 12;
const CONCURRENCY = 5;
const OWNER = getAddress("0x9999999999999999999999999999999999999999") as Address;

/** Distinct, checksummed token addresses so `grantPermit` covers one scope. */
function tokenAddressAt(index: number): Address {
  const byte = (index + 1).toString(16).padStart(2, "0");
  return getAddress(`0x${byte.repeat(20)}`) as Address;
}

function handleAt(index: number): EncryptedValue {
  const byte = (index + 1).toString(16).padStart(2, "0");
  return `0x${byte.repeat(32)}` as EncryptedValue;
}

function makeTokens(sdk: ZamaSDK, count = TOKEN_COUNT): Token[] {
  return Array.from({ length: count }, (_, i) => new Token(sdk, tokenAddressAt(i)));
}

/** Stubs every token's balance read, recording which tokens were called before the batch stopped. */
function stubBalances(
  tokens: Token[],
  outcome: (index: number) => Promise<bigint>,
): { attempts: number[] } {
  const attempts: number[] = [];
  for (const [index, token] of tokens.entries()) {
    vi.spyOn(token, "decryptBalance").mockImplementation(async () => {
      attempts.push(index);
      return outcome(index);
    });
  }
  return { attempts };
}

const revokedContextRevert = (): Error =>
  Object.assign(new Error("execution reverted"), {
    cause: {
      name: "ContractFunctionRevertedError",
      raw: `0x77ddbe81${"22".repeat(32)}`,
      signature: "0x77ddbe81",
    },
  });

describe("Token.batchBalancesOf", () => {
  test("returns empty maps without prompting for an empty token list", async ({ signer }) => {
    const { results, errors } = await Token.batchBalancesOf([], OWNER);

    expect(results.size).toBe(0);
    expect(errors.size).toBe(0);
    expect(signer.signTypedData).not.toHaveBeenCalled();
  });

  test("stops dispatching the remaining tokens once a fatal error surfaces", async ({ sdk }) => {
    const tokens = makeTokens(sdk);
    const fatal = new RevokedKmsContextError("dead context");
    const { attempts } = stubBalances(tokens, async (index) => {
      if (index === 0) {
        throw fatal;
      }
      return BigInt(index);
    });

    await expect(Token.batchBalancesOf(tokens, OWNER)).rejects.toBe(fatal);

    // At most the 5 concurrent calls already started; tokens 5..11 never ran.
    expect(attempts.length).toBeLessThanOrEqual(CONCURRENCY);
  });

  test("rejects the batch when the wallet switches account", async ({ sdk }) => {
    const tokens = makeTokens(sdk);
    const fatal = new WalletAccountChangedError({
      operation: "grantPermit",
      expectedAddress: OWNER,
      actualAddress: tokenAddressAt(TOKEN_COUNT),
    });
    const { attempts } = stubBalances(tokens, async (index) => {
      if (index === 0) {
        throw fatal;
      }
      return BigInt(index);
    });

    await expect(Token.batchBalancesOf(tokens, OWNER)).rejects.toBe(fatal);
    expect(attempts.length).toBeLessThanOrEqual(CONCURRENCY);
  });

  test("refuses another account before the pre-grant prompt", async ({ sdk, relayer, signer }) => {
    const tokens = makeTokens(sdk, 3);
    const account = signer.walletAccount.getSnapshot()!.address;
    const other = tokenAddressAt(TOKEN_COUNT);
    vi.mocked(signer.requireWalletAccount).mockReturnValue({ address: other, chainId: 31337 });

    await expect(batchBalancesOf(tokens, OWNER, account)).rejects.toMatchObject({
      name: "WalletAccountChangedError",
      operation: "batchBalancesOf",
      expectedAddress: account,
      actualAddress: other,
    });
    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("refuses every token for another account after a switch past the pre-grant", async ({
    sdk,
    provider,
    relayer,
    signer,
  }) => {
    const tokens = makeTokens(sdk, 3);
    const account = signer.walletAccount.getSnapshot()!.address;
    const other = tokenAddressAt(TOKEN_COUNT);
    vi.mocked(provider.readContract).mockImplementation(async (call: unknown) => {
      vi.mocked(signer.requireWalletAccount).mockReturnValue({ address: other, chainId: 31337 });
      const { address } = call as { address: Address };
      return handleAt(tokens.findIndex((t) => t.address === getAddress(address)));
    });

    await expect(batchBalancesOf(tokens, OWNER, account)).rejects.toMatchObject({
      name: "WalletAccountChangedError",
      expectedAddress: account,
      actualAddress: other,
    });
    expect(signer.signTypedData).toHaveBeenCalledOnce();
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("public batch refuses every token for another account after a switch past the pre-grant", async ({
    sdk,
    provider,
    relayer,
    signer,
  }) => {
    const tokens = makeTokens(sdk, 3);
    const account = signer.walletAccount.getSnapshot()!.address;
    const other = tokenAddressAt(TOKEN_COUNT);
    vi.mocked(provider.readContract).mockImplementation(async (call: unknown) => {
      vi.mocked(signer.requireWalletAccount).mockReturnValue({ address: other, chainId: 31337 });
      const { address } = call as { address: Address };
      return handleAt(tokens.findIndex((t) => t.address === getAddress(address)));
    });

    await expect(Token.batchBalancesOf(tokens, OWNER)).rejects.toMatchObject({
      name: "WalletAccountChangedError",
      expectedAddress: account,
      actualAddress: other,
    });
    expect(signer.signTypedData).toHaveBeenCalledOnce();
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("rejects without partial results when a fatal error follows successes", async ({ sdk }) => {
    const tokens = makeTokens(sdk);
    const fatal = new RpcRateLimitError("throttled");
    const { attempts } = stubBalances(tokens, async (index) => {
      if (index === 3) {
        throw fatal;
      }
      // Delay the successes so they finish after the fatal token set the abort flag.
      await new Promise((resolve) => setTimeout(resolve, 5));
      return BigInt(index);
    });

    await expect(Token.batchBalancesOf(tokens, OWNER)).rejects.toBe(fatal);
    expect(attempts.length).toBeLessThan(TOKEN_COUNT);
  });

  test("partitions non-fatal errors without aborting the batch", async ({ sdk, signer }) => {
    const tokens = makeTokens(sdk);
    const perTokenError = new DecryptionFailedError("no value");
    const { attempts } = stubBalances(tokens, async (index) => {
      if (index === 0) {
        throw perTokenError;
      }
      return BigInt(index);
    });

    const { results, errors } = await Token.batchBalancesOf(tokens, OWNER);

    expect(attempts.length).toBe(TOKEN_COUNT);
    expect(results.size).toBe(TOKEN_COUNT - 1);
    expect(errors.get(tokens[0]!.address)).toBe(perTokenError);
    const account = signer.walletAccount.getSnapshot()!.address;
    expect(tokens[1]!.decryptBalance).toHaveBeenCalledWith(OWNER, "batch-balances-of", account);
  });

  test("wraps a non-ZamaError per-token failure as DecryptionFailedError", async ({ sdk }) => {
    const tokens = makeTokens(sdk);
    const cause = new Error("boom");
    stubBalances(tokens, async (index) => {
      if (index === 0) {
        throw cause;
      }
      return BigInt(index);
    });

    const { errors } = await Token.batchBalancesOf(tokens, OWNER);

    const error = errors.get(tokens[0]!.address) as ZamaError;
    expect(error).toBeInstanceOf(DecryptionFailedError);
    expect(error.cause).toBe(cause);
  });

  test("returns every error when every token fails non-fatally", async ({ sdk }) => {
    const tokens = makeTokens(sdk);
    stubBalances(tokens, async (index) => {
      throw new DecryptionFailedError(`token ${index} failed`);
    });

    const { results, errors } = await Token.batchBalancesOf(tokens, OWNER);

    expect(results.size).toBe(0);
    expect(tokens.map((token) => errors.get(token.address)?.message)).toEqual(
      tokens.map((_, index) => `token ${index} failed`),
    );
  });

  test("spends a single recovery prompt when the KMS context is revoked", async ({
    sdk,
    provider,
    relayer,
    signer,
  }) => {
    // 8 tokens fit in one permit, so each grant costs exactly one signature
    // and the prompt count below is easy to assert.
    const tokens = makeTokens(sdk, 8);
    vi.mocked(provider.readContract).mockImplementation(async (call: unknown) => {
      const { address } = call as { address: Address };
      return handleAt(tokens.findIndex((t) => t.address === getAddress(address)));
    });
    // The relayer always reverts, so the retry after recovery fails too.
    vi.mocked(relayer.decryptValues).mockRejectedValue(revokedContextRevert());

    await expect(Token.batchBalancesOf(tokens, OWNER)).rejects.toBeInstanceOf(
      RevokedKmsContextError,
    );

    // Two signatures total: the initial grant plus one shared re-grant, not
    // one re-grant per token.
    expect(signer.signTypedData).toHaveBeenCalledTimes(2);
    // Only the first 5 tokens reached the relayer, each at most twice (before
    // and after recovery).
    expect(vi.mocked(relayer.decryptValues).mock.calls.length).toBeLessThanOrEqual(CONCURRENCY * 2);
    // Tokens 5..7 were never dispatched, so their handles were never read.
    expect(vi.mocked(provider.readContract).mock.calls.length).toBeLessThanOrEqual(CONCURRENCY);
  });

  test("completes the batch when the revoked context recovers on retry", async ({
    sdk,
    provider,
    relayer,
  }) => {
    const tokens = makeTokens(sdk, 8);
    vi.mocked(provider.readContract).mockImplementation(async (call: unknown) => {
      const { address } = call as { address: Address };
      return handleAt(tokens.findIndex((t) => t.address === getAddress(address)));
    });
    // The first 3 relayer calls fail with a revoked context; every call after
    // recovery succeeds.
    let decrypts = 0;
    vi.mocked(relayer.decryptValues).mockImplementation(async () => {
      decrypts += 1;
      if (decrypts <= 3) {
        throw revokedContextRevert();
      }
      return [{ type: "uint64", value: 1n } as TypedValue];
    });

    const { results, errors } = await Token.batchBalancesOf(tokens, OWNER);

    // A recovered failure must not trip the abort flag for the rest of the batch.
    expect(results.size).toBe(8);
    expect(errors.size).toBe(0);
  });
});

describe("Token.batchDecryptBalancesAs handle reads", () => {
  test("stops reading handles once a fatal error surfaces", async ({
    sdk,
    provider,
    relayer,
    delegatorAddress,
  }) => {
    const tokens = makeTokens(sdk);
    const fatal = new RpcRateLimitError("throttled");
    let reads = 0;
    vi.mocked(provider.readContract).mockImplementation(async (call: unknown) => {
      const { address } = call as { address: Address };
      reads += 1;
      if (getAddress(address) === tokens[0]!.address) {
        throw fatal;
      }
      return handleAt(tokens.findIndex((t) => t.address === getAddress(address)));
    });
    vi.mocked(relayer.decryptValues).mockResolvedValue([
      { type: "uint64", value: 1n } as TypedValue,
    ]);

    await expect(
      Token.batchDecryptBalancesAs(tokens, { delegatorAddress, maxConcurrency: CONCURRENCY }),
    ).rejects.toBe(fatal);

    expect(reads).toBeLessThan(TOKEN_COUNT);
  });
});
