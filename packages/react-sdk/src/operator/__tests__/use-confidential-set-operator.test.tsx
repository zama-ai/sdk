import { act } from "@testing-library/react";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { describe, expect, test, vi } from "../../test-fixtures";
import { useConfidentialSetOperator } from "../use-confidential-set-operator";

describe("useConfidentialSetOperator", () => {
  test("cache: invalidates operator query after confidential set operator", async ({
    renderWithProviders,
    signer,
    otherTokenAddress,
    recipientAddress,
    tokenAddress,
  }) => {
    vi.mocked(signer.writeContract).mockResolvedValue("0xtxhash");

    const { result, queryClient } = renderWithProviders(() =>
      useConfidentialSetOperator(tokenAddress),
    );

    const operatorKey = zamaQueryKeys.confidentialIsOperator.token(tokenAddress);
    const otherOperatorKey = zamaQueryKeys.confidentialIsOperator.token(otherTokenAddress);
    queryClient.setQueryData(operatorKey, true);
    queryClient.setQueryData(otherOperatorKey, false);

    await act(() => result.current.mutateAsync({ operator: recipientAddress }));

    expect(queryClient.getQueryData(operatorKey)).toBe(true);
    expect(queryClient).toHaveCacheInvalidated(operatorKey);
    expect(queryClient).toHaveCacheUntouched(otherOperatorKey, false);
  });
});
