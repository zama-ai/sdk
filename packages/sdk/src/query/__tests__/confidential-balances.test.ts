import type { Address } from "viem";
import { DecryptionFailedError, WalletAccountChangedError } from "../../errors";
import { describe, expect, test, vi } from "../../test-fixtures";
import * as batchBalances from "../../token/batch-balances";
import { Token } from "../../token/token";
import { confidentialBalancesQueryOptions } from "../confidential-balances";

describe("confidentialBalancesQueryOptions", () => {
  const tokenA = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
  const tokenB = "0x3C3C3C3C3c3C3c3C3C3C3C3C3c3c3c3c3c3c3c3C" as Address;
  const owner = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;
  const OTHER = "0x5555555555555555555555555555555555555555" as Address;

  test("query key includes tokenAddresses and owner (no handles)", ({
    createMockToken,
    signer,
  }) => {
    const t1 = createMockToken(tokenA);
    const t2 = createMockToken(tokenB);
    const walletAccount = signer.walletAccount.getSnapshot();
    const options = confidentialBalancesQueryOptions(
      [t1, t2],
      { account: owner },
      { walletAccount },
    );

    expect(options.queryKey).toEqual([
      "zama.confidentialBalances",
      {
        tokenAddresses: [tokenA, tokenB],
        walletAddress: walletAccount!.address,
        walletChainId: walletAccount!.chainId,
        owner,
      },
    ]);
  });

  test("enabled is true when tokens and owner are provided", ({ createMockToken, signer }) => {
    const t1 = createMockToken(tokenA);
    const options = confidentialBalancesQueryOptions(
      [t1],
      { account: owner },
      { walletAccount: signer.walletAccount.getSnapshot() },
    );

    expect(options.enabled).toBe(true);
  });

  test("enabled is false when owner is undefined", ({ createMockToken }) => {
    const t1 = createMockToken(tokenA);
    const options = confidentialBalancesQueryOptions([t1]);

    expect(options.enabled).toBe(false);
  });

  test("enabled is false when the token list is empty", () => {
    const options = confidentialBalancesQueryOptions([], { account: owner });

    expect(options.enabled).toBe(false);
  });

  test("enabled is false when query.enabled is false", ({ createMockToken, signer }) => {
    const t1 = createMockToken(tokenA);
    const options = confidentialBalancesQueryOptions(
      [t1],
      { account: owner, query: { enabled: false } },
      { walletAccount: signer.walletAccount.getSnapshot() },
    );

    expect(options.enabled).toBe(false);
  });

  test("enabled is false when signer-backed credentials are absent", ({ createSDK }) => {
    const sdk = createSDK({ signer: undefined });
    const token = new Token(sdk, tokenA);

    const options = confidentialBalancesQueryOptions([token], { account: owner });

    expect(options.enabled).toBe(false);
  });

  test("queryFn batch-decrypts the owner's balances for the wallet account in the queryKey", async ({
    createMockToken,
    signer,
    mockQueryContext,
  }) => {
    const t1 = createMockToken(tokenA);
    const t2 = createMockToken(tokenB);
    const mockResult = {
      results: new Map<Address, bigint>([
        [tokenA, 10n],
        [tokenB, 20n],
      ]),
      errors: new Map(),
    };
    const spy = vi.spyOn(batchBalances, "batchBalancesOf").mockResolvedValue(mockResult);
    const walletAccount = signer.walletAccount.getSnapshot();

    const options = confidentialBalancesQueryOptions(
      [t1, t2],
      { account: owner },
      { walletAccount },
    );

    const query = await options.queryFn(mockQueryContext(options.queryKey));

    expect(spy).toHaveBeenCalledWith([t1, t2], owner, walletAccount!.address);
    expect(query).toBe(mockResult);
    expect(query.results.get(tokenA)).toBe(10n);
    expect(query.results.get(tokenB)).toBe(20n);
    expect(query.errors.size).toBe(0);
  });

  test("queryFn refuses to sign or decrypt once the wallet is on another account than the queryKey", async ({
    sdk,
    relayer,
    signer,
    mockQueryContext,
  }) => {
    const options = confidentialBalancesQueryOptions(
      [new Token(sdk, tokenA), new Token(sdk, tokenB)],
      { account: owner },
      { walletAccount: signer.walletAccount.getSnapshot() },
    );
    vi.mocked(signer.requireWalletAccount).mockReturnValue({ address: OTHER, chainId: 31337 });

    await expect(options.queryFn(mockQueryContext(options.queryKey))).rejects.toBeInstanceOf(
      WalletAccountChangedError,
    );
    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("queryFn without a signerContext decrypts for the wallet's current account", async ({
    createMockToken,
    mockQueryContext,
  }) => {
    const t1 = createMockToken(tokenA);
    const mockResult = { results: new Map([[tokenA, 10n]]), errors: new Map() };
    const spy = vi.spyOn(batchBalances, "batchBalancesOf").mockResolvedValue(mockResult);

    const options = confidentialBalancesQueryOptions([t1], { account: owner });

    await expect(options.queryFn(mockQueryContext(options.queryKey))).resolves.toBe(mockResult);
    expect(spy).toHaveBeenCalledWith([t1], owner, undefined);
  });

  test("queryFn propagates errors thrown by batchBalancesOf (total failure)", async ({
    createMockToken,
    signer,
    mockQueryContext,
  }) => {
    const t1 = createMockToken(tokenA);
    vi.spyOn(batchBalances, "batchBalancesOf").mockRejectedValue(
      new DecryptionFailedError("all failed"),
    );

    const options = confidentialBalancesQueryOptions(
      [t1],
      { account: owner },
      { walletAccount: signer.walletAccount.getSnapshot() },
    );

    await expect(options.queryFn(mockQueryContext(options.queryKey))).rejects.toThrow(
      DecryptionFailedError,
    );
  });
});
