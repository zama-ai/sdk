import type { Address, DecryptValuesParameters, TypedValue } from "@zama-fhe/sdk";
import { waitFor } from "@testing-library/react";
import { describe, encryptedValueOfType, expect, test, vi } from "../../test-fixtures";
import { useConfidentialBalances } from "../use-confidential-balances";

describe("useConfidentialBalances", () => {
  test("behavior: enabled: false reads and decrypts nothing", ({
    renderWithProviders,
    provider,
    relayer,
    signer,
    tokenAddress,
    otherTokenAddress,
    userAddress,
  }) => {
    const { result } = renderWithProviders(() =>
      useConfidentialBalances(
        { addresses: [tokenAddress, otherTokenAddress], account: userAddress },
        { enabled: false },
      ),
    );

    expect(result.current.fetchStatus).toBe("idle");
    expect(provider.readContract).not.toHaveBeenCalled();
    expect(relayer.decryptValues).not.toHaveBeenCalled();
    expect(signer.signTypedData).not.toHaveBeenCalled();
  });

  test("default", async ({
    renderWithProviders,
    relayer,
    provider,
    tokenAddress,
    otherTokenAddress,
    userAddress,
  }) => {
    const handleA = encryptedValueOfType("euint64", "bb");
    const handleB = encryptedValueOfType("euint64", "cc");
    vi.mocked(provider.readContract).mockImplementation(
      async ({ address }: { address: Address }) => {
        if (address === tokenAddress) {
          return handleA;
        }
        if (address === otherTokenAddress) {
          return handleB;
        }
        throw new Error(`Unexpected readContract address ${address}`);
      },
    );
    vi.mocked(relayer.decryptValues).mockImplementation(
      async ({ encryptedValues }: DecryptValuesParameters) => {
        const value = encryptedValues[0] === handleA ? 10n : 20n;
        return [{ type: "uint64", value } as TypedValue];
      },
    );

    const { result } = renderWithProviders(() =>
      useConfidentialBalances({
        addresses: [tokenAddress, otherTokenAddress],
        account: userAddress,
      }),
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true), { timeout: 5_000 });

    expect(result.current.data?.results.get(tokenAddress)).toBe(10n);
    expect(result.current.data?.results.get(otherTokenAddress)).toBe(20n);
    expect(provider.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: "confidentialBalanceOf", address: tokenAddress }),
    );
    expect(provider.readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: "confidentialBalanceOf",
        address: otherTokenAddress,
      }),
    );
  });

  test("preserves the caller token address casing in result maps", async ({
    renderWithProviders,
    relayer,
    provider,
    userAddress,
  }) => {
    const mixedCaseToken = "0x52908400098527886E0F7030069857D2E4169EE7" as Address;
    const handle = encryptedValueOfType("euint64", "dd");

    vi.mocked(provider.readContract).mockResolvedValue(handle);
    vi.mocked(relayer.decryptValues).mockResolvedValue([
      { type: "uint64", value: 33n } as TypedValue,
    ]);

    const { result } = renderWithProviders(() =>
      useConfidentialBalances({ addresses: [mixedCaseToken], account: userAddress }),
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true), { timeout: 5_000 });

    expect(result.current.data?.results.get(mixedCaseToken)).toBe(33n);
  });

  test("behavior: uses the caller-supplied account even when it differs from the connected signer", async ({
    renderWithProviders,
    relayer,
    provider,
    tokenAddress,
  }) => {
    const handle = encryptedValueOfType("euint64", "ef");
    vi.mocked(provider.readContract).mockResolvedValue(handle);
    vi.mocked(relayer.decryptValues).mockResolvedValue([
      { type: "uint64", value: 77n } as TypedValue,
    ]);

    const OTHER = "0x9C9c9c9c9c9c9C9c9c9C9C9c9c9C9c9c9c9c9C9c" as Address;
    const { result } = renderWithProviders(() =>
      useConfidentialBalances({ addresses: [tokenAddress], account: OTHER }),
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true), { timeout: 5_000 });
    expect(result.current.data?.results.get(tokenAddress)).toBe(77n);
    expect(provider.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: "confidentialBalanceOf", args: [OTHER] }),
    );
  });

  describe("lifecycle", () => {
    test("behavior: disabled when tokenAddresses empty", ({ renderWithProviders, userAddress }) => {
      const { result } = renderWithProviders(() =>
        useConfidentialBalances({ addresses: [], account: userAddress }),
      );

      expect(result.current.isPending).toBe(true);
      expect(result.current.fetchStatus).toBe("idle");
    });

    test("behavior: disabled when account is undefined (signer-less mount)", ({
      renderWithProviders,
      provider,
      tokenAddress,
    }) => {
      const { result } = renderWithProviders(() =>
        useConfidentialBalances({ addresses: [tokenAddress], account: undefined }),
      );

      expect(result.current.isPending).toBe(true);
      expect(result.current.fetchStatus).toBe("idle");
      expect(provider.readContract).not.toHaveBeenCalled();
    });
  });
});
