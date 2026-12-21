import { act, waitFor } from "@testing-library/react";
import { ZERO_ENCRYPTED_VALUE } from "@zama-fhe/sdk";
import { describe, expect, test, vi } from "../../test-fixtures";
import { useDecryptBalanceAs } from "../use-decrypt-balance-as";

describe("useDecryptBalanceAs", () => {
  test("behavior: calls decryptBalanceAs and returns balance", async ({
    renderWithProviders,
    provider,
    recipientAddress,
    tokenAddress,
  }) => {
    // Return zero handle so decryptBalanceAs short-circuits to 0n
    vi.mocked(provider.readContract).mockResolvedValue(ZERO_ENCRYPTED_VALUE);

    const { result } = renderWithProviders(() => useDecryptBalanceAs(tokenAddress));

    act(() => {
      result.current.mutate({ delegatorAddress: recipientAddress });
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toBe(0n);
  });

  test("clears the decrypted balance when the wallet account changes", async ({
    renderWithProviders,
    provider,
    switchWalletAccount,
    recipientAddress,
    tokenAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(ZERO_ENCRYPTED_VALUE);

    const { result } = renderWithProviders(() => useDecryptBalanceAs(tokenAddress));

    act(() => {
      result.current.mutate({ delegatorAddress: recipientAddress });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    switchWalletAccount();

    await waitFor(() => expect(result.current.isIdle).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
