import { act, waitFor } from "@testing-library/react";
import { defineStakingPool } from "@zama-fhe/sdk/staking";
import { createVaultClient, vaultQueryKeys, type VaultClient } from "@zama-fhe/sdk/vaults";
import { describe, expect, test, vi } from "../../test-fixtures";
import { useStake, useStakingBatch, useUnstake } from "..";

const BATCHER = "0xAaaAaAAaAaAAaAaAAaaAaaAaAaAAaAaAaAAAAaaA";
const POOL = defineStakingPool({
  id: "alpha",
  chainId: 31337,
  batchers: { stake: BATCHER, unstake: BATCHER },
});

// Each hook makes its own client, so the spy goes on the class they share.
const vaultClientPrototype = Object.getPrototypeOf(createVaultClient({} as never)) as VaultClient;

describe("useStake and useUnstake", () => {
  test.for([
    ["useStake", useStake, "deposit"],
    ["useUnstake", useUnstake, "redeem"],
  ] as const)(
    "%s joins the pool and invalidates vault and staking reads",
    async ([, useJoin, join], { renderWithProviders }) => {
      const send = vi
        .spyOn(vaultClientPrototype, join)
        .mockResolvedValue({
          batches: [{ vaultId: "alpha", chainId: 31337, batcher: BATCHER, batchId: 4n }],
          txHashes: [],
        });
      const { result, queryClient } = renderWithProviders(() => useJoin());
      const invalidate = vi.spyOn(queryClient, "invalidateQueries");
      const sent = await act(() => result.current.mutateAsync({ pool: POOL, amount: 1n }));
      expect(send).toHaveBeenCalledOnce();
      expect(sent.batches[0]).toMatchObject({ poolId: "alpha", batchId: 4n });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: vaultQueryKeys.all });
    },
  );
});

describe("useStakingBatch", () => {
  test("reads the batch for the account", async ({ renderWithProviders, userAddress }) => {
    const ref = { chainId: 31337, batcher: BATCHER, batchId: 4n } as const;
    const read = vi
      .spyOn(vaultClientPrototype, "readBatch")
      .mockResolvedValue({
        ...ref,
        state: "pending",
        createdAt: 990n,
        dispatchableAt: 1_090n,
        paused: false,
        deposit: null,
        actions: ["quit"],
        observedAt: 1_000n,
        nextChangeAt: 1_090n,
      });
    const { result } = renderWithProviders(() => useStakingBatch(ref, { account: userAddress }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toMatchObject({ status: "queued", actions: ["quit"] });
    expect(read).toHaveBeenCalledWith(ref, userAddress);
  });

  test("stays idle without a batch", ({ renderWithProviders }) => {
    const { result } = renderWithProviders(() => useStakingBatch(undefined));
    expect(result.current.fetchStatus).toBe("idle");
  });
});
