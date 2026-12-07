import { act } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { UnshieldAlreadyFinalizedError } from "@zama-fhe/sdk";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { describe, expect, test, vi } from "../../test-fixtures";
import { useFinalizeUnwrap } from "../use-finalize-unwrap";

describe("useFinalizeUnwrap", () => {
  test("cache: invalidates balance, allowance, and wagmi after finalize", async ({
    renderWithProviders,
    unwrapRequestId,
    otherTokenAddress,
    tokenAddress,
    userAddress,
    wagmiBalanceKey,
  }) => {
    const { result, queryClient } = renderWithProviders(() => useFinalizeUnwrap(tokenAddress));

    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    const allowanceKey = zamaQueryKeys.underlyingAllowance.token(tokenAddress);
    const otherBalanceKey = zamaQueryKeys.confidentialBalance.owner(otherTokenAddress, userAddress);
    const otherAllowanceKey = zamaQueryKeys.underlyingAllowance.token(otherTokenAddress);

    queryClient.setQueryData(balanceKey, 3000n);
    queryClient.setQueryData(allowanceKey, 500n);
    queryClient.setQueryData(wagmiBalanceKey, 2000n);
    queryClient.setQueryData(otherBalanceKey, 777n);
    queryClient.setQueryData(otherAllowanceKey, 333n);

    await act(() => result.current.mutateAsync({ unwrapRequestId }));

    expect(queryClient).toHaveInvalidatedQueries([balanceKey, allowanceKey]);
    expect(queryClient).toHaveCacheInvalidated(wagmiBalanceKey);
    expect(queryClient).toHaveCacheUntouched(otherBalanceKey, 777n);
    expect(queryClient).toHaveCacheUntouched(otherAllowanceKey, 333n);
  });

  test("cache: invalidates balance, allowance, and wagmi when another account finalized first", async ({
    renderWithProviders,
    provider,
    signer,
    unwrapRequestId,
    tokenAddress,
    userAddress,
    wagmiBalanceKey,
  }) => {
    // The wrapper holds persistent ACL access to its own request ids.
    vi.mocked(provider.readContract).mockImplementation(async (call: unknown) =>
      (call as { functionName: string }).functionName === "persistAllowed" ? true : undefined,
    );
    vi.mocked(signer.writeContract).mockRejectedValueOnce(
      new Error('The contract reverted with custom error "InvalidUnwrapRequest".'),
    );
    const onError = vi.fn();
    const { result, queryClient } = renderWithProviders(() =>
      useFinalizeUnwrap(tokenAddress, { onError }),
    );

    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    const allowanceKey = zamaQueryKeys.underlyingAllowance.token(tokenAddress);
    queryClient.setQueryData(balanceKey, 3000n);
    queryClient.setQueryData(allowanceKey, 500n);
    queryClient.setQueryData(wagmiBalanceKey, 2000n);

    await act(async () => {
      await expect(result.current.mutateAsync({ unwrapRequestId })).rejects.toBeInstanceOf(
        UnshieldAlreadyFinalizedError,
      );
    });

    expect(onError).toHaveBeenCalledWith(
      expect.any(UnshieldAlreadyFinalizedError),
      expect.anything(),
      undefined,
      expect.anything(),
    );
    expect(queryClient).toHaveInvalidatedQueries([balanceKey, allowanceKey]);
    expect(queryClient).toHaveCacheInvalidated(wagmiBalanceKey);
  });

  test("cache: leaves balances alone when the finalize fails for another reason", async ({
    renderWithProviders,
    signer,
    unwrapRequestId,
    tokenAddress,
    userAddress,
  }) => {
    vi.mocked(signer.writeContract).mockRejectedValueOnce(new Error("user rejected"));
    const { result, queryClient } = renderWithProviders(() => useFinalizeUnwrap(tokenAddress));

    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    queryClient.setQueryData(balanceKey, 3000n);

    await act(async () => {
      await expect(result.current.mutateAsync({ unwrapRequestId })).rejects.toThrow();
    });

    expect(queryClient).toHaveCacheUntouched(balanceKey, 3000n);
  });

  test("behavior: forwards onSuccess callback", async ({
    renderWithProviders,
    unwrapRequestId,
    tokenAddress,
    userAddress,
    wagmiBalanceKey,
    mutateAndExpectOnSuccess,
  }) => {
    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    const allowanceKey = zamaQueryKeys.underlyingAllowance.token(tokenAddress);
    const onSuccess = vi.fn();

    const { result, queryClient } = renderWithProviders(() =>
      useFinalizeUnwrap(tokenAddress, { onSuccess }),
    );

    queryClient.setQueryData(balanceKey, 3000n);
    queryClient.setQueryData(allowanceKey, 500n);
    queryClient.setQueryData(wagmiBalanceKey, 2000n);

    await mutateAndExpectOnSuccess(
      () => result.current.mutateAsync({ unwrapRequestId }),
      onSuccess,
      (client: QueryClient) => {
        expect(client).toHaveInvalidatedQueries([balanceKey, allowanceKey]);
        expect(client).toHaveCacheInvalidated(wagmiBalanceKey);
      },
    );
  });
});
