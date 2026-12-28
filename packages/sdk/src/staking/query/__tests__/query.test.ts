import { describe, expect, test, vi } from "../../../test-fixtures";
import { vaultQueryKeys } from "../../../vaults/query";
import { createStakingClient } from "../../client";
import { defineStakingPool, defineStakingPoolGroup } from "../../config";
import type { StakingBatch } from "../../types";
import {
  openStakingBatchesQueryOptions,
  stakeMutationOptions,
  stakingBatchQueryOptions,
  stakingQueryKeys,
  unstakeMutationOptions,
} from "..";

const BATCHER = "0xAaaAaAAaAaAAaAaAAaaAaaAaAaAAaAaAaAAAAaaA";
const POOL = defineStakingPool({
  id: "alpha",
  chainId: 1,
  batchers: { stake: BATCHER, unstake: BATCHER },
});
const GROUP = defineStakingPoolGroup({ id: "alpha", pools: [POOL, { ...POOL, id: "beta" }] });
const BASE = {
  chainId: 1,
  batcher: BATCHER,
  batchId: 1n,
  createdAt: 900n,
  dispatchableAt: 1_000n,
  dispatchedAt: 1_000n,
  paused: false,
  deposit: null,
  actions: [],
  observedAt: 1_000n,
} as const;

describe("stakingBatchQueryOptions", () => {
  test.for<[string, StakingBatch, number | false]>([
    [
      "a queued batch, at its next change",
      { ...BASE, status: "queued", nextChangeAt: 1_060n },
      61_000,
    ],
    [
      "a processing batch, for a keeper",
      { ...BASE, status: "processing", cancelsAt: 1_900n, nextChangeAt: 1_900n },
      15_000,
    ],
    [
      "a cooldown, at least hourly",
      { ...BASE, status: "cooldown", releasesAt: 700_000n, nextChangeAt: 700_000n },
      3_600_000,
    ],
    ["not a canceled batch", { ...BASE, status: "canceled", nextChangeAt: null }, false],
    [
      "not a ready batch",
      { ...BASE, status: "ready", exchangeRate: { rate: 1n, decimals: 0 }, nextChangeAt: null },
      false,
    ],
  ])("refetches %s", ([, batch, expected], { sdk }) => {
    const { refetchInterval } = stakingBatchQueryOptions(createStakingClient(sdk), { batch });
    if (typeof refetchInterval !== "function") {
      throw new TypeError("expected a refetch schedule");
    }
    expect(refetchInterval({ state: { data: batch } } as never)).toBe(expected);
  });
});

test("staking keys fall under the vault prefix, and a pool and a group with one id differ", ({
  sdk,
}) => {
  const client = createStakingClient(sdk);
  const { queryKey } = openStakingBatchesQueryOptions(client, { target: POOL, direction: "stake" });
  expect(queryKey.slice(0, vaultQueryKeys.all.length)).toEqual(vaultQueryKeys.all);
  expect(queryKey).not.toEqual(stakingQueryKeys.openBatches(GROUP, "stake"));
  expect(queryKey).not.toEqual(stakingQueryKeys.openBatches(POOL, "unstake"));
});

test("a batch is cached per account", () => {
  const ref = { chainId: 1, batcher: BATCHER, batchId: 1n } as const;
  const other = "0x6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a";
  expect(stakingQueryKeys.batch(ref, BATCHER)).not.toEqual(stakingQueryKeys.batch(ref, other));
});

test("the mutations send a pool on its own, and a pool of a group", async ({ sdk }) => {
  const client = createStakingClient(sdk);
  const outcome = { batches: [], txHashes: [] };
  const options = { skipBalanceCheck: true, onJoinSubmitted: () => {} };
  const stake = vi.spyOn(client, "stake").mockResolvedValue(outcome);
  const unstake = vi.spyOn(client, "unstake").mockResolvedValue(outcome);
  await stakeMutationOptions(client).mutationFn({ pool: POOL, amount: 1n, ...options });
  await unstakeMutationOptions(client).mutationFn({
    group: GROUP,
    poolId: "beta",
    amount: 2n,
    ...options,
  });
  expect(stake).toHaveBeenCalledWith(POOL, { amount: 1n }, options);
  expect(unstake).toHaveBeenCalledWith(GROUP, { poolId: "beta", amount: 2n }, options);
});
