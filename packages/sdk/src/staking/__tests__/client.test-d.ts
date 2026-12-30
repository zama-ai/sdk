import { describe, expectTypeOf, test } from "vitest";
import { defineVault } from "../../vaults/config";
import type { StakingClient } from "../client";
import { defineStakingPool, defineStakingPoolGroup, type StakingPoolIdOf } from "../config";
import type {
  claimMutationOptions,
  dispatchMutationOptions,
  finalizeMutationOptions,
  quitMutationOptions,
} from "../query";
import type { StakingBatch } from "../types";

const STAKE = "0xAaaAaAAaAaAAaAaAAaaAaaAaAaAAaAaAaAAAAaaA";
const UNSTAKE = "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB";
const batchers = { stake: STAKE, unstake: UNSTAKE } as const;

const ALPHA = defineStakingPool({ id: "alpha", chainId: 1, batchers });
const BETA = defineStakingPool({ id: "beta", chainId: 1, batchers });
const POOLS = defineStakingPoolGroup({ id: "pools", pools: [ALPHA, BETA] });
const VAULT = defineVault({
  id: "vault",
  chainId: 1,
  batchers: { deposit: STAKE, redeem: UNSTAKE },
});

declare const client: StakingClient;

describe("staking types", () => {
  test("a stake takes a pool, or a group and one of its pool ids", () => {
    expectTypeOf<StakingPoolIdOf<typeof POOLS>>().toEqualTypeOf<"alpha" | "beta">();
    // Type-only: never called.
    const calls = () => {
      void client.stake(ALPHA, { amount: 1n });
      void client.stake(POOLS, { poolId: "beta", amount: 1n });
      // @ts-expect-error a group needs poolId
      void client.stake(POOLS, { amount: 1n });
      // @ts-expect-error not a pool of the group
      void client.stake(POOLS, { poolId: "gamma", amount: 1n });
      // @ts-expect-error a vault is not a staking pool
      void client.stake(VAULT, { amount: 1n });
    };
    expectTypeOf(calls).toBeFunction();
  });

  test("the batch mutation options take a staking client", () => {
    expectTypeOf<StakingClient>().toExtend<Parameters<typeof claimMutationOptions>[0]>();
    expectTypeOf<StakingClient>().toExtend<Parameters<typeof quitMutationOptions>[0]>();
    expectTypeOf<StakingClient>().toExtend<Parameters<typeof dispatchMutationOptions>[0]>();
    expectTypeOf<StakingClient>().toExtend<Parameters<typeof finalizeMutationOptions>[0]>();
  });

  test("the release time exists only in the cooldown", () => {
    expectTypeOf<
      Extract<StakingBatch, { status: "cooldown" }>["releasesAt"]
    >().toEqualTypeOf<bigint>();
    expectTypeOf<Extract<StakingBatch, { status: "processing" }>>().not.toHaveProperty(
      "releasesAt",
    );
  });
});
