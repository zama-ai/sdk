import type { DecryptValuesParameters, TypedValue } from "@zama-fhe/sdk";
import { act, renderHook, waitFor } from "@testing-library/react";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { useConfidentialBalance } from "../../balance/use-confidential-balance";
import { describe, expect, test, vi } from "../../test-fixtures";
import { useConfidentialTransfer } from "../use-confidential-transfer";

describe("useConfidentialTransfer", () => {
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
      useConfidentialTransfer({ address: tokenAddress }),
    );

    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    const otherBalanceKey = zamaQueryKeys.confidentialBalance.owner(otherTokenAddress, userAddress);

    queryClient.setQueryData(balanceKey, 1000n);
    queryClient.setQueryData(otherBalanceKey, 777n);

    await act(() =>
      result.current.mutateAsync({ to: recipientAddress, amount: 500n, skipBalanceCheck: true }),
    );

    expect(queryClient).toHaveInvalidatedQueries([balanceKey]);
    expect(queryClient).toHaveCacheUntouched(otherBalanceKey, 777n);
  });

  test("behavior: unwraps caller context for onSuccess with optimistic flag", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
  }) => {
    vi.mocked(signer.writeContract).mockResolvedValue("0xtxhash");

    const expectedContext = { requestId: "transfer-success-optimistic" } as const;
    const onMutate = vi.fn().mockReturnValue(expectedContext);
    const onSuccess = vi.fn();

    const { result } = renderWithProviders(() =>
      useConfidentialTransfer({ address: tokenAddress, optimistic: true }, { onMutate, onSuccess }),
    );

    await act(() =>
      result.current.mutateAsync({ to: recipientAddress, amount: 500n, skipBalanceCheck: true }),
    );

    expect(onMutate).toHaveBeenCalledOnce();
    expect(onSuccess).toHaveBeenCalledOnce();
    const onSuccessContext = onSuccess.mock.calls[0]?.[2];
    expect(onSuccessContext).toBe(expectedContext);
  });

  test("behavior: passes the caller context to onError without optimistic flag", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
  }) => {
    vi.mocked(signer.writeContract).mockRejectedValue(new Error("tx reverted"));

    const expectedContext = { requestId: "transfer-error-default" };
    const onError = vi.fn();

    const { result } = renderWithProviders(() =>
      useConfidentialTransfer(
        { address: tokenAddress },
        { onMutate: () => expectedContext, onError },
      ),
    );

    await act(async () => {
      await expect(
        result.current.mutateAsync({ to: recipientAddress, amount: 500n, skipBalanceCheck: true }),
      ).rejects.toThrow();
    });

    expect(onError.mock.calls[0]?.[2]).toBe(expectedContext);
  });

  test("behavior: unwraps caller context for onError with optimistic flag", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
  }) => {
    vi.mocked(signer.writeContract).mockRejectedValue(new Error("tx reverted"));

    const expectedContext = { requestId: "transfer-error-optimistic" } as const;
    const onMutate = vi.fn().mockReturnValue(expectedContext);
    const onError = vi.fn();

    const { result } = renderWithProviders(() =>
      useConfidentialTransfer({ address: tokenAddress, optimistic: true }, { onMutate, onError }),
    );

    await act(async () => {
      await expect(
        result.current.mutateAsync({ to: recipientAddress, amount: 500n, skipBalanceCheck: true }),
      ).rejects.toThrow();
    });

    expect(onMutate).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledOnce();
    const onErrorContext = onError.mock.calls[0]?.[2];
    expect(onErrorContext).toBe(expectedContext);
  });

  test("behavior: unwraps caller context for onSettled with optimistic flag", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
  }) => {
    vi.mocked(signer.writeContract).mockResolvedValue("0xtxhash");

    const expectedContext = { requestId: "transfer-settled-optimistic" } as const;
    const onMutate = vi.fn().mockReturnValue(expectedContext);
    const onSettled = vi.fn();

    const { result } = renderWithProviders(() =>
      useConfidentialTransfer({ address: tokenAddress, optimistic: true }, { onMutate, onSettled }),
    );

    await act(() =>
      result.current.mutateAsync({ to: recipientAddress, amount: 500n, skipBalanceCheck: true }),
    );

    expect(onMutate).toHaveBeenCalledOnce();
    expect(onSettled).toHaveBeenCalledOnce();
    const onSettledContext = onSettled.mock.calls[0]?.[3];
    expect(onSettledContext).toBe(expectedContext);
  });

  test("behavior: the mutation and per-call callbacks expose the caller context with optimistic flag", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
  }) => {
    vi.mocked(signer.writeContract).mockResolvedValue("0xtxhash");

    const expectedContext = { requestId: "transfer-per-call" };
    const onSuccess = vi.fn();

    const { result } = renderWithProviders(() =>
      useConfidentialTransfer(
        { address: tokenAddress, optimistic: true },
        { onMutate: () => expectedContext },
      ),
    );

    await act(() =>
      result.current.mutateAsync(
        { to: recipientAddress, amount: 500n, skipBalanceCheck: true },
        { onSuccess },
      ),
    );

    await waitFor(() => expect(result.current.context).toBe(expectedContext));
    expect(onSuccess.mock.calls[0]?.[2]).toBe(expectedContext);
  });

  test("behavior: rolls back the optimistic update when the caller's onMutate throws", async ({
    renderWithProviders,
    recipientAddress,
    tokenAddress,
    userAddress,
  }) => {
    const { result, queryClient } = renderWithProviders(() =>
      useConfidentialTransfer(
        { address: tokenAddress, optimistic: true },
        {
          onMutate: () => {
            throw new Error("onMutate boom");
          },
        },
      ),
    );
    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    queryClient.setQueryData(balanceKey, 5000n);

    await act(async () => {
      await expect(
        result.current.mutateAsync({ to: recipientAddress, amount: 1200n, skipBalanceCheck: true }),
      ).rejects.toThrow("onMutate boom");
    });

    expect(queryClient.getQueryData(balanceKey)).toBe(5000n);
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
    const handleB = `0x${"44".repeat(32)}`;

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
        transfer: useConfidentialTransfer({ address: tokenAddress }),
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

describe("useConfidentialTransfer optimistic updates", () => {
  test("behavior: optimistic subtract on mutate", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
    userAddress,
  }) => {
    let resolveTransfer: (value: string) => void;
    vi.mocked(signer.writeContract).mockReturnValue(
      new Promise((resolve) => {
        resolveTransfer = resolve as (value: string) => void;
      }),
    );

    const { result, queryClient } = renderWithProviders(() =>
      useConfidentialTransfer({ address: tokenAddress, optimistic: true }),
    );

    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    queryClient.setQueryData(balanceKey, 5000n);
    const cancelSpy = vi.spyOn(queryClient, "cancelQueries");
    const setQueryDataSpy = vi.spyOn(queryClient, "setQueryData");

    await act(async () => {
      result.current.mutate({ to: recipientAddress, amount: 1200n, skipBalanceCheck: true });
    });

    await waitFor(() => {
      expect(queryClient.getQueryData(balanceKey)).toBe(3800n);
    });
    expect(cancelSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: expect.arrayContaining(["zama.confidentialBalance"]) }),
    );
    expect(cancelSpy.mock.invocationCallOrder[0]).toBeDefined();
    expect(setQueryDataSpy.mock.invocationCallOrder[0]).toBeDefined();
    expect(cancelSpy.mock.invocationCallOrder[0]!).toBeLessThan(
      setQueryDataSpy.mock.invocationCallOrder[0]!,
    );

    await act(async () => {
      resolveTransfer!("0xtxhash");
    });
  });

  test("optimistic: no error when balance cache is empty", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
    userAddress,
  }) => {
    vi.mocked(signer.writeContract).mockResolvedValue("0xtxhash");

    const { result, queryClient } = renderWithProviders(() =>
      useConfidentialTransfer({ address: tokenAddress, optimistic: true }),
    );

    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);

    await act(() =>
      result.current.mutateAsync({ to: recipientAddress, amount: 500n, skipBalanceCheck: true }),
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryData(balanceKey)).toBeUndefined();
  });

  test("optimistic: cancelQueries uses confidential balance key prefix", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
    userAddress,
  }) => {
    vi.mocked(signer.writeContract).mockResolvedValue("0xtxhash");

    const { result, queryClient } = renderWithProviders(() =>
      useConfidentialTransfer({ address: tokenAddress, optimistic: true }),
    );

    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    queryClient.setQueryData(balanceKey, 1000n);
    const cancelSpy = vi.spyOn(queryClient, "cancelQueries");

    await act(() =>
      result.current.mutateAsync({ to: recipientAddress, amount: 500n, skipBalanceCheck: true }),
    );

    expect(cancelSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: expect.arrayContaining(["zama.confidentialBalance"]) }),
    );
  });

  test("behavior: no optimistic update without flag", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
    userAddress,
  }) => {
    let resolveTransfer: (value: string) => void;
    vi.mocked(signer.writeContract).mockReturnValue(
      new Promise((resolve) => {
        resolveTransfer = resolve as (value: string) => void;
      }),
    );

    const { result, queryClient } = renderWithProviders(() =>
      useConfidentialTransfer({ address: tokenAddress }),
    );

    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    queryClient.setQueryData(balanceKey, 5000n);

    await act(async () => {
      result.current.mutate({ to: recipientAddress, amount: 1200n, skipBalanceCheck: true });
    });

    expect(queryClient.getQueryData(balanceKey)).toBe(5000n);

    await act(async () => {
      resolveTransfer!("0xtxhash");
    });
  });

  test("behavior: rolls back optimistic on error", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
    userAddress,
  }) => {
    let rejectTransfer: (error: Error) => void;
    vi.mocked(signer.writeContract).mockReturnValue(
      new Promise((_, reject) => {
        rejectTransfer = reject;
      }),
    );

    const { result, queryClient } = renderWithProviders(() =>
      useConfidentialTransfer({ address: tokenAddress, optimistic: true }),
    );

    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    queryClient.setQueryData(balanceKey, 5000n);
    const cancelSpy = vi.spyOn(queryClient, "cancelQueries");
    const setQueryDataSpy = vi.spyOn(queryClient, "setQueryData");

    await act(async () => {
      result.current.mutate({ to: recipientAddress, amount: 1200n, skipBalanceCheck: true });
    });

    // The rerender replaces the mutation callbacks before the transaction fails.
    await waitFor(() => expect(result.current.isPending).toBe(true));
    await waitFor(() => expect(signer.writeContract).toHaveBeenCalled());
    await act(async () => {
      rejectTransfer!(new Error("tx reverted"));
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(queryClient.getQueryData(balanceKey)).toBe(5000n);
    expect(cancelSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: expect.arrayContaining(["zama.confidentialBalance"]) }),
    );
    expect(cancelSpy.mock.invocationCallOrder[0]).toBeDefined();
    expect(setQueryDataSpy.mock.invocationCallOrder[0]).toBeDefined();
    expect(cancelSpy.mock.invocationCallOrder[0]!).toBeLessThan(
      setQueryDataSpy.mock.invocationCallOrder[0]!,
    );
    expect(setQueryDataSpy).toHaveBeenCalledWith(balanceKey, 3800n);
    expect(setQueryDataSpy).toHaveBeenCalledWith(balanceKey, 5000n);
  });

  test("behavior: onError still fires when rollback throws (try/finally resilience)", async ({
    renderWithProviders,
    signer,
    recipientAddress,
    tokenAddress,
    userAddress,
  }) => {
    vi.mocked(signer.writeContract).mockRejectedValue(new Error("tx reverted"));

    const onError = vi.fn();

    const { result, queryClient } = renderWithProviders(() =>
      useConfidentialTransfer({ address: tokenAddress, optimistic: true }, { onError }),
    );

    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    queryClient.setQueryData(balanceKey, 5000n);

    // Sabotage setQueryData after the optimistic write so rollback throws
    const originalSetQueryData = queryClient.setQueryData.bind(queryClient);
    let callCount = 0;
    vi.spyOn(queryClient, "setQueryData").mockImplementation(
      (key: readonly unknown[], value: unknown) => {
        callCount++;
        // First call is the optimistic subtract, let it through.
        // Second call (rollback) should throw.
        if (callCount <= 1) {
          return originalSetQueryData(key, value);
        }
        throw new Error("rollback boom");
      },
    );

    // Suppress the expected unhandled rejection from the rollback error
    // propagating through the mutation executor.
    const suppress = (reason: unknown) => {
      if (reason instanceof Error && reason.message === "rollback boom") {
        return;
      }
      throw reason;
    };
    process.on("unhandledRejection", suppress);

    try {
      await act(async () => {
        result.current.mutate({ to: recipientAddress, amount: 500n, skipBalanceCheck: true });
      });

      await waitFor(() => expect(result.current.isError).toBe(true));

      // The caller's onError must have been called despite the rollback failure
      expect(onError).toHaveBeenCalledOnce();
      expect(onError.mock.calls[0]?.[0]).toBeInstanceOf(Error);
    } finally {
      process.removeListener("unhandledRejection", suppress);
    }
  });
});
