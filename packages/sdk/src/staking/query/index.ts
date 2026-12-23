import { getAddress, type Address } from "viem";
// Keep the TanStack imports type-only, so the staking barrel runs without TanStack Query.
import type { MutationFactoryOptions, QueryFactoryOptions } from "../../query/factory-types";
import { assertNonNullable } from "../../utils/assertions";
import { vaultQueryKeys, type BatchQueryConfig } from "../../vaults/query";
import { openBatchesRefetchInterval, unsettledRefetchInterval } from "../../vaults/query/refetch";
import type { BatchRef, JoinInput, SendJoinOptions } from "../../vaults/types";
import type { StakingClient } from "../client";
import type { StakingPool, StakingPoolGroup, StakingPoolIdOf } from "../config";
import type { OpenStakingBatch, StakingBatch, StakingDirection, StakingOutcome } from "../types";

export {
  claimMutationOptions,
  dispatchMutationOptions,
  finalizeMutationOptions,
  invalidateAfterVaultAction as invalidateAfterStakingAction,
  quitMutationOptions,
} from "../../vaults/query";

/** Query keys for the staking module. They extend `vaultQueryKeys.all`, so one invalidation covers both. */
export const stakingQueryKeys = {
  /** A prefix of every staking key. */
  all: [...vaultQueryKeys.all, "staking"] as const,
  batch: (batch: BatchRef | undefined, account: Address | undefined) =>
    [
      ...stakingQueryKeys.all,
      {
        kind: "batch",
        chainId: batch?.chainId,
        batcher: batch === undefined ? undefined : getAddress(batch.batcher),
        batchId: batch?.batchId,
        account: account === undefined ? undefined : getAddress(account),
      },
    ] as const,
  openBatches: (target: StakingPool | StakingPoolGroup, direction: StakingDirection) =>
    [
      ...stakingQueryKeys.all,
      {
        kind: "openBatches",
        chainId: "pools" in target ? target.pools[0].chainId : target.chainId,
        // A pool and a group may share an id, and read different batchers.
        scope: "pools" in target ? "group" : "pool",
        id: target.id,
        direction,
      },
    ] as const,
};

function batchRefetchInterval(read: StakingBatch | undefined): number | false {
  return read === undefined || read.status === "ready" || read.status === "canceled"
    ? false
    : unsettledRefetchInterval(read, read.status === "processing");
}

/**
 * Query options that read one batch with {@link StakingClient.readBatch}. They refetch when the
 * batch's `nextChangeAt` passes, at least every hour, and poll while it waits for a keeper; a
 * `refetchInterval` passed to `useQuery` replaces both.
 */
export function stakingBatchQueryOptions(
  client: StakingClient,
  config: BatchQueryConfig = {},
): QueryFactoryOptions<
  StakingBatch,
  Error,
  StakingBatch,
  ReturnType<typeof stakingQueryKeys.batch>
> {
  const { batch, account } = config;
  return {
    refetchInterval: (query) => batchRefetchInterval(query.state.data),
    queryKey: stakingQueryKeys.batch(batch, account),
    queryFn: async () => {
      assertNonNullable(batch, "stakingBatchQueryOptions: batch");
      return client.readBatch(batch, account);
    },
    enabled: batch !== undefined && config.query?.enabled !== false,
  };
}

/** Configuration for {@link openStakingBatchesQueryOptions}. */
export interface OpenStakingBatchesQueryConfig {
  /** The pool or group to read. */
  readonly target: StakingPool | StakingPoolGroup;
  /** Whether the stake or the unstake batchers are read. */
  readonly direction: StakingDirection;
}

/**
 * Query options that read the open batch of a pool, or of each pool of a group that is not closed.
 * They refetch when a batch comes within a minute of its due time, and poll until a keeper
 * dispatches it; a `refetchInterval` passed to `useQuery` replaces both.
 */
export function openStakingBatchesQueryOptions(
  client: StakingClient,
  { target, direction }: OpenStakingBatchesQueryConfig,
): QueryFactoryOptions<
  readonly OpenStakingBatch[],
  Error,
  readonly OpenStakingBatch[],
  ReturnType<typeof stakingQueryKeys.openBatches>
> {
  return {
    refetchInterval: (query) => openBatchesRefetchInterval(query.state.data),
    queryKey: stakingQueryKeys.openBatches(target, direction),
    queryFn: async () => client.readOpenBatches(target, direction),
  };
}

/** An amount for a pool on its own, or for a pool of a group, picked by id. */
export type StakingVariables<TGroup extends StakingPoolGroup = StakingPoolGroup> = Pick<
  JoinInput,
  "amount"
> &
  SendJoinOptions &
  (
    | { readonly pool: StakingPool; readonly poolId?: never; readonly group?: never }
    | { readonly group: TGroup; readonly poolId: StakingPoolIdOf<TGroup>; readonly pool?: never }
  );

async function join(
  client: StakingClient,
  direction: StakingDirection,
  { skipBalanceCheck, onJoinSubmitted, amount, ...target }: StakingVariables,
): Promise<StakingOutcome> {
  const options = { skipBalanceCheck, onJoinSubmitted };
  return target.pool === undefined
    ? client[direction](target.group, { poolId: target.poolId, amount }, options)
    : client[direction](target.pool, { amount }, options);
}

/** Mutation options over {@link StakingClient.stake}. */
export function stakeMutationOptions(
  client: StakingClient,
): MutationFactoryOptions<readonly ["zama.staking.stake"], StakingVariables, StakingOutcome> {
  return {
    mutationKey: ["zama.staking.stake"] as const,
    mutationFn: async (variables) => join(client, "stake", variables),
  };
}

/** Mutation options over {@link StakingClient.unstake}. */
export function unstakeMutationOptions(
  client: StakingClient,
): MutationFactoryOptions<readonly ["zama.staking.unstake"], StakingVariables, StakingOutcome> {
  return {
    mutationKey: ["zama.staking.unstake"] as const,
    mutationFn: async (variables) => join(client, "unstake", variables),
  };
}
