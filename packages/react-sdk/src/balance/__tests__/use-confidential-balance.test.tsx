import type { Address, DecryptValuesParameters, TypedValue } from "@zama-fhe/sdk";
import { act, waitFor } from "@testing-library/react";
import { describe, encryptedValueOfType, expect, test, vi } from "../../test-fixtures";
import { useConfidentialBalance } from "../use-confidential-balance";

describe("useConfidentialBalance", () => {
  test("behavior: disabled when account is undefined (signer-less mount)", ({
    renderWithProviders,
    provider,
    tokenAddress,
  }) => {
    const { result } = renderWithProviders(() =>
      useConfidentialBalance({ address: tokenAddress, account: undefined }),
    );

    expect(result.current.isPending).toBe(true);
    expect(result.current.fetchStatus).toBe("idle");
    expect(provider.readContract).not.toHaveBeenCalled();
  });

  test("behavior: enabled: false reads and decrypts nothing", ({
    renderWithProviders,
    provider,
    relayer,
    signer,
    tokenAddress,
    userAddress,
  }) => {
    const { result } = renderWithProviders(() =>
      useConfidentialBalance({ address: tokenAddress, account: userAddress }, { enabled: false }),
    );

    expect(result.current.fetchStatus).toBe("idle");
    expect(provider.readContract).not.toHaveBeenCalled();
    expect(relayer.decryptValues).not.toHaveBeenCalled();
    expect(signer.signTypedData).not.toHaveBeenCalled();
  });

  test("behavior: uses the caller-supplied account even when it differs from the connected signer", async ({
    renderWithProviders,
    relayer,
    provider,
    tokenAddress,
  }) => {
    const handle = encryptedValueOfType("euint64", "cd");
    vi.mocked(provider.readContract).mockResolvedValue(handle);
    vi.mocked(relayer.decryptValues).mockResolvedValue([
      { type: "uint64", value: 456n } as TypedValue,
    ]);

    const OTHER = "0x9C9c9c9c9c9c9C9c9c9C9C9c9c9C9c9c9c9c9C9c" as Address;
    const { result } = renderWithProviders(() =>
      useConfidentialBalance({ address: tokenAddress, account: OTHER }),
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true), { timeout: 5_000 });
    expect(result.current.data).toBe(456n);
    expect(provider.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: "confidentialBalanceOf", args: [OTHER] }),
    );
  });

  describe("lifecycle", () => {
    test("behavior: balance updates on refetch when handle changes", async ({
      renderWithProviders,
      relayer,
      provider,
      tokenAddress,
      userAddress,
    }) => {
      const handleA = encryptedValueOfType("euint64", "ab");
      const handleB = encryptedValueOfType("euint64", "bc");
      let currentHandle: string = handleA;
      vi.mocked(provider.readContract).mockImplementation(async () => currentHandle);
      vi.mocked(relayer.decryptValues).mockImplementation(
        async ({ encryptedValues }: DecryptValuesParameters) => {
          const value = encryptedValues[0] === handleA ? 111n : 222n;
          return [{ type: "uint64", value } as TypedValue];
        },
      );

      const { result } = renderWithProviders(() =>
        useConfidentialBalance({ address: tokenAddress, account: userAddress }),
      );

      await waitFor(() => expect(result.current.isSuccess).toBe(true), { timeout: 5_000 });
      expect(result.current.data).toBe(111n);

      currentHandle = handleB;
      await act(async () => {
        await result.current.refetch();
      });

      await waitFor(() => expect(result.current.data).toBe(222n), { timeout: 5_000 });
      expect(relayer.decryptValues).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ encryptedValues: [handleA] }),
      );
      expect(relayer.decryptValues).toHaveBeenLastCalledWith(
        expect.objectContaining({ encryptedValues: [handleB] }),
      );
    });
  });
});
