import { act, waitFor } from "@testing-library/react";
import { ZERO_ENCRYPTED_VALUE } from "@zama-fhe/sdk";
import { useMemo } from "react";
import { useZamaSDK } from "../../provider";
import { describe, expect, test, vi } from "../../test-fixtures";
import { useBatchDecryptBalancesAs } from "../use-batch-decrypt-balances-as";

describe("useBatchDecryptBalancesAs", () => {
  test("clears the decrypted balances when the wallet account changes", async ({
    renderWithProviders,
    provider,
    switchWalletAccount,
    recipientAddress,
    tokenAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(ZERO_ENCRYPTED_VALUE);

    const { result } = renderWithProviders(() => {
      const sdk = useZamaSDK();
      const tokens = useMemo(() => [sdk.createToken(tokenAddress)], [sdk]);
      return useBatchDecryptBalancesAs(tokens);
    });

    act(() => {
      result.current.mutate({ delegatorAddress: recipientAddress });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    switchWalletAccount();

    await waitFor(() => expect(result.current.isIdle).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
