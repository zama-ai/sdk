import type { Address } from "viem";
import { WalletAccountChangedError } from "../../errors";
import { describe, encryptedValueOfType, expect, test, vi } from "../../test-fixtures";
import { Token } from "../../token/token";
import { confidentialBalanceQueryOptions } from "../confidential-balance";

describe("confidentialBalanceQueryOptions", () => {
  const tokenAddress = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
  const owner = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;
  const OTHER = "0x5555555555555555555555555555555555555555" as Address;

  test("query key includes tokenAddress and owner (no handle)", ({ createMockToken, signer }) => {
    const token = createMockToken(tokenAddress);
    const walletAccount = signer.walletAccount.getSnapshot();
    const options = confidentialBalanceQueryOptions(
      token,
      { tokenAddress, account: owner },
      { walletAccount },
    );

    expect(options.queryKey).toEqual([
      "zama.confidentialBalance",
      {
        tokenAddress,
        walletAddress: walletAccount!.address,
        walletChainId: walletAccount!.chainId,
        owner,
      },
    ]);
  });

  test("enabled is true when owner is provided", ({ createMockToken, signer }) => {
    const token = createMockToken(tokenAddress);
    const options = confidentialBalanceQueryOptions(
      token,
      { tokenAddress, account: owner },
      { walletAccount: signer.walletAccount.getSnapshot() },
    );

    expect(options.enabled).toBe(true);
  });

  test("enabled is false when owner is undefined", ({ createMockToken }) => {
    const token = createMockToken(tokenAddress);
    const options = confidentialBalanceQueryOptions(token, { tokenAddress });

    expect(options.enabled).toBe(false);
  });

  test("enabled is false when query.enabled is false", ({ createMockToken, signer }) => {
    const token = createMockToken(tokenAddress);
    const options = confidentialBalanceQueryOptions(
      token,
      { tokenAddress, account: owner, query: { enabled: false } },
      { walletAccount: signer.walletAccount.getSnapshot() },
    );

    expect(options.enabled).toBe(false);
  });

  test("enabled is false when signer-backed credentials are absent", ({ createSDK }) => {
    const sdk = createSDK({ signer: undefined });
    const token = new Token(sdk, tokenAddress);

    const options = confidentialBalanceQueryOptions(token, { tokenAddress, account: owner });

    expect(options.enabled).toBe(false);
  });

  test("queryFn decrypts the owner's balance for the wallet account in the queryKey", async ({
    createMockToken,
    signer,
    mockQueryContext,
  }) => {
    const token = createMockToken(tokenAddress);
    vi.mocked(token.decryptBalance).mockResolvedValue(42n);
    const walletAccount = signer.walletAccount.getSnapshot();

    const options = confidentialBalanceQueryOptions(
      token,
      { tokenAddress, account: owner },
      { walletAccount },
    );

    const value = await options.queryFn(mockQueryContext(options.queryKey));
    expect(value).toBe(42n);
    expect(token.decryptBalance).toHaveBeenCalledWith(owner, "balance-of", walletAccount!.address);
  });

  test("queryFn without a signerContext decrypts through the public balanceOf", async ({
    createMockToken,
    mockQueryContext,
  }) => {
    const token = createMockToken(tokenAddress);
    vi.mocked(token.balanceOf).mockResolvedValue(42n);

    const options = confidentialBalanceQueryOptions(token, { tokenAddress, account: owner });

    await expect(options.queryFn(mockQueryContext(options.queryKey))).resolves.toBe(42n);
    expect(token.balanceOf).toHaveBeenCalledWith(owner);
    expect(token.decryptBalance).not.toHaveBeenCalled();
  });

  test("queryFn refuses to decrypt once the wallet is on another account than the queryKey", async ({
    token,
    provider,
    relayer,
    signer,
    mockQueryContext,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(encryptedValueOfType("euint64"));
    const options = confidentialBalanceQueryOptions(
      token,
      { tokenAddress: token.address, account: owner },
      { walletAccount: signer.walletAccount.getSnapshot() },
    );
    vi.mocked(signer.requireWalletAccount).mockReturnValue({ address: OTHER, chainId: 31337 });

    await expect(options.queryFn(mockQueryContext(options.queryKey))).rejects.toBeInstanceOf(
      WalletAccountChangedError,
    );
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });
});
