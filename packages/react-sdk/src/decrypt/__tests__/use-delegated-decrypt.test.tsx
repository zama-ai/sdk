import { act, waitFor } from "@testing-library/react";
import { MAX_UINT64, type TypedValue } from "@zama-fhe/sdk";
import { describe, expect, test, vi } from "../../test-fixtures";
import { useDelegatedDecryptValues } from "../use-delegated-decrypt";

describe("useDelegatedDecryptValues", () => {
  test("delegates to sdk.decryption.delegatedDecryptValues", async ({
    renderWithProviders,
    relayer,
    provider,
    handle,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64); // getDelegationExpiry → permanent
    vi.mocked(relayer.decryptValues).mockResolvedValue([
      { type: "uint64", value: 300n } as TypedValue,
    ]);

    const tokenAddress = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as `0x${string}`;
    const delegatorAddress = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as `0x${string}`;

    const { result } = renderWithProviders(() => useDelegatedDecryptValues());

    result.current.mutate({
      encryptedInputs: [{ encryptedValue: handle, contractAddress: tokenAddress }],
      delegatorAddress: delegatorAddress,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(relayer.decryptValues).toHaveBeenCalledOnce();
    expect(result.current.data).toEqual({ [handle]: 300n });
  });

  test("clears delegated decrypt results when the wallet account changes", async ({
    renderWithProviders,
    relayer,
    provider,
    signer,
    handle,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
    vi.mocked(relayer.decryptValues).mockResolvedValue([
      { type: "uint64", value: 300n } as TypedValue,
    ]);

    const tokenAddress = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as `0x${string}`;
    const delegatorAddress = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as `0x${string}`;

    const { result } = renderWithProviders(() => useDelegatedDecryptValues());

    act(() => {
      result.current.mutate({
        encryptedInputs: [{ encryptedValue: handle, contractAddress: tokenAddress }],
        delegatorAddress,
      });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const listener = vi.mocked(signer.walletAccount.subscribe).mock.calls[0]![0];
    act(() => {
      listener({
        previous: { address: "0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa", chainId: 31337 },
        next: { address: "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB", chainId: 31337 },
      });
    });

    await waitFor(() => expect(result.current.isIdle).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
