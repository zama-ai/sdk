import { act } from "@testing-library/react";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { describe, test, vi } from "../../test-fixtures";
import { useConfidentialTransferFrom } from "../use-confidential-transfer-from";

describe("useConfidentialTransferFrom", () => {
  test("cache: invalidates balance after transfer from", async ({
    renderWithProviders,
    signer,
    otherTokenAddress,
    recipientAddress,
    tokenAddress,
    transferFromAddress,
    userAddress,
  }) => {
    vi.mocked(signer.writeContract).mockResolvedValue("0xtxhash");

    const { result, queryClient } = renderWithProviders(() =>
      useConfidentialTransferFrom(tokenAddress),
    );

    const balanceKey = zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress);
    const otherBalanceKey = zamaQueryKeys.confidentialBalance.owner(otherTokenAddress, userAddress);
    queryClient.setQueryData(balanceKey, 1000n);
    queryClient.setQueryData(otherBalanceKey, 777n);

    await act(() =>
      result.current.mutateAsync({ from: transferFromAddress, to: recipientAddress, amount: 100n }),
    );

    expect(queryClient).toHaveInvalidatedQueries([balanceKey]);
    expect(queryClient).toHaveCacheUntouched(otherBalanceKey, 777n);
  });
});
