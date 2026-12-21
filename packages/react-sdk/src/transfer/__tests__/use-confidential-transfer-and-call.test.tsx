import { act, renderHook, waitFor } from "@testing-library/react";
import type { DecryptValuesParameters, Hex, TypedValue } from "@zama-fhe/sdk";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { describe, encryptedValueOfType, expect, test, vi } from "../../test-fixtures";
import { useConfidentialBalance } from "../../balance/use-confidential-balance";
import { useConfidentialTransferAndCall } from "../use-confidential-transfer-and-call";

// Opaque payload forwarded to the receiver hook — the hook never inspects it.
const DATA = "0xdeadbeef" as Hex;

describe("useConfidentialTransferAndCall", () => {
  test("cache: invalidates balance after transfer", async ({
    renderWithProviders,
    signer,
    otherTokenAddress,
    recipientAddress,
    tokenAddress,
    userAddress,
  }) => {
    vi.mocked(signer.writeContract).mockResolvedValue("0xtxhash");

    const { result, queryClient } = renderWithProviders(() =>
      useConfidentialTransferAndCall({ address: tokenAddress }),
    );

    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    const otherBalanceKey = zamaQueryKeys.confidentialBalance.owner(otherTokenAddress, userAddress);

    queryClient.setQueryData(balanceKey, 1000n);
    queryClient.setQueryData(otherBalanceKey, 777n);

    await act(() =>
      result.current.mutateAsync({
        to: recipientAddress,
        amount: 500n,
        data: DATA,
        skipBalanceCheck: true,
      }),
    );

    expect(queryClient).toHaveInvalidatedQueries([balanceKey]);
    expect(queryClient).toHaveCacheUntouched(otherBalanceKey, 777n);
  });

  test("optimistic: subtracts the amount from the cached balance while the transfer is pending", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
    userAddress,
  }) => {
    let resolveTransfer: (hash: Hex) => void = () => {};
    vi.mocked(signer.writeContract).mockReturnValue(
      new Promise<Hex>((resolve) => {
        resolveTransfer = resolve;
      }),
    );

    const { result, queryClient } = renderWithProviders(() =>
      useConfidentialTransferAndCall({ address: tokenAddress, optimistic: true }),
    );
    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    queryClient.setQueryData(balanceKey, 5000n);

    act(() => {
      result.current.mutate({
        to: recipientAddress,
        amount: 1200n,
        data: DATA,
        skipBalanceCheck: true,
      });
    });

    await waitFor(() => expect(queryClient.getQueryData(balanceKey)).toBe(3800n));
    await act(async () => resolveTransfer("0xtxhash"));
  });

  test("optimistic: puts the cached balance back when the transfer fails", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
    userAddress,
  }) => {
    vi.mocked(signer.writeContract).mockRejectedValue(new Error("tx reverted"));

    const { result, queryClient } = renderWithProviders(() =>
      useConfidentialTransferAndCall({ address: tokenAddress, optimistic: true }),
    );
    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    queryClient.setQueryData(balanceKey, 5000n);

    act(() => {
      result.current.mutate({
        to: recipientAddress,
        amount: 1200n,
        data: DATA,
        skipBalanceCheck: true,
      });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryClient.getQueryData(balanceKey)).toBe(5000n);
  });

  test("optimistic: passes the caller's onMutate context to onError", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
  }) => {
    vi.mocked(signer.writeContract).mockRejectedValue(new Error("tx reverted"));
    const callerContext = { requestId: "transfer-and-call" };
    const onError = vi.fn();

    const { result } = renderWithProviders(() =>
      useConfidentialTransferAndCall(
        { address: tokenAddress, optimistic: true },
        { onMutate: () => callerContext, onError },
      ),
    );

    await act(async () => {
      await expect(
        result.current.mutateAsync({
          to: recipientAddress,
          amount: 500n,
          data: DATA,
          skipBalanceCheck: true,
        }),
      ).rejects.toThrow("Transaction failed during transferAndCall");
    });

    expect(onError).toHaveBeenCalledOnce();
    expect(onError.mock.calls[0]?.[2]).toBe(callerContext);
  });

  test("composition: transfer invalidates confidential balance", async ({
    createWrapper,
    signer,
    relayer,
    provider,
    handle,
    recipientAddress,
    tokenAddress,
    userAddress,
  }) => {
    const handleB = encryptedValueOfType("euint64", "44");

    // Both Phase 1 (handleQuery) and Phase 2 (token.balanceOf) read the handle
    // via provider.readContract; track the "current" handle and flip it on the
    // transaction write so the post-transfer refetch sees handleB.
    let currentHandle: string = handle;
    vi.mocked(provider.readContract).mockImplementation(async () => currentHandle);
    vi.mocked(relayer.decryptValues).mockImplementation(
      async ({ encryptedValues }: DecryptValuesParameters) => [
        { type: "uint64", value: encryptedValues[0] === handle ? 1000n : 500n } as TypedValue,
      ],
    );
    vi.mocked(signer.writeContract).mockImplementation(async () => {
      currentHandle = handleB;
      return "0xtxhash";
    });

    const { Wrapper } = createWrapper({ signer, relayer });
    const { result } = renderHook(
      () => ({
        balance: useConfidentialBalance({ address: tokenAddress, account: userAddress }),
        transfer: useConfidentialTransferAndCall({ address: tokenAddress }),
      }),
      { wrapper: Wrapper },
    );

    await waitFor(
      () => {
        expect(result.current.balance.data).toBe(1000n);
      },
      { timeout: 5_000 },
    );

    await act(() =>
      result.current.transfer.mutateAsync({
        to: recipientAddress,
        amount: 500n,
        data: DATA,
        skipBalanceCheck: true,
      }),
    );

    await waitFor(
      () => {
        expect(result.current.balance.data).toBe(500n);
      },
      { timeout: 5_000 },
    );
  });
});
