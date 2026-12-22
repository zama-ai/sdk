import { act } from "@testing-library/react";
import { defineStakingPool } from "@zama-fhe/sdk/staking";
import { createVaultClient, vaultQueryKeys, type VaultClient } from "@zama-fhe/sdk/vaults";
import { describe, expect, test, vi } from "../../test-fixtures";
import { useStake, useStakingBatch } from "..";

const BATCHER = "0xAaaAaAAaAaAAaAaAAaaAaaAaAaAAaAaAaAAAAaaA";
const POOL = defineStakingPool({
  id: "alpha",
  chainId: 31337,
  batchers: { stake: BATCHER, unstake: BATCHER },
});

// Each hook makes its own client, so the spy goes on the class they share.
const vaultClientPrototype = Object.getPrototypeOf(createVaultClient({} as never)) as VaultClient;

describe("useStake", () => {
  test("stakes into the pool and invalidates vault and staking reads", async ({
    renderWithProviders,
  }) => {
    const outcome = {
      batches: [{ vaultId: "alpha", chainId: 31337, batcher: BATCHER, batchId: 4n }],
      txHashes: [],
    } as const;
    vi.spyOn(vaultClientPrototype, "deposit").mockResolvedValue(outcome);
    const { result, queryClient } = renderWithProviders(() => useStake());
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const sent = await act(() => result.current.mutateAsync({ pool: POOL, amount: 1n }));
    expect(sent.batches[0]).toMatchObject({ poolId: "alpha", batchId: 4n });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: vaultQueryKeys.all });
  });
});

describe("useStakingBatch", () => {
  test("stays idle without a batch", ({ renderWithProviders }) => {
    const { result } = renderWithProviders(() => useStakingBatch(undefined));
    expect(result.current.fetchStatus).toBe("idle");
  });
});
