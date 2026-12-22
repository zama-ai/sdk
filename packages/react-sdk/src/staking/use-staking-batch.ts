"use client";

import type { UseQueryOptions } from "@tanstack/react-query";
import { stakingBatchQueryOptions, type BatchRef, type StakingBatch } from "@zama-fhe/sdk/staking";
import type { Address } from "viem";
import { useQuery } from "../utils/query";
import { useStakingClient } from "./use-staking-client";

/** TanStack Query options accepted by {@link useStakingBatch}. */
export interface UseStakingBatchOptions extends Omit<
  UseQueryOptions<StakingBatch>,
  "queryKey" | "queryFn" | "enabled"
> {
  /** Read this account's deposit, and list `claim` and `quit` for it. */
  account?: Address;
  /** Set this to `false` to disable this query from automatically running. */
  enabled?: boolean;
}

/**
 * One stake or unstake batch's status, timings, and the actions that can be sent for it now.
 * Refetches when `nextChangeAt` passes and polls while the batch waits for a keeper.
 *
 * @param batch - The query stays disabled while this is `undefined`.
 * @returns `data` holds the batch, with the fields its `status` has.
 */
export function useStakingBatch(batch: BatchRef | undefined, options?: UseStakingBatchOptions) {
  const { account, enabled = true, ...rest } = options ?? {};
  const baseOptions = stakingBatchQueryOptions(useStakingClient(), { batch, account });
  return useQuery<StakingBatch>({
    ...baseOptions,
    ...rest,
    enabled: Boolean(baseOptions.enabled) && enabled,
  });
}
