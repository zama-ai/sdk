"use client";

import type { UseQueryOptions } from "@tanstack/react-query";
import {
  openStakingBatchesQueryOptions,
  type OpenStakingBatch,
  type StakingDirection,
  type StakingPool,
  type StakingPoolGroup,
} from "@zama-fhe/sdk/staking";
import { useQuery } from "../utils/query";
import { useStakingClient } from "./use-staking-client";

/**
 * The batch a stake or unstake reaches now, with when it can be dispatched.
 *
 * @returns `data` holds the open batch of each pool that is not closed, in group order.
 */
export function useOpenStakingBatches(
  target: StakingPool | StakingPoolGroup,
  direction: StakingDirection,
  options?: Omit<UseQueryOptions<readonly OpenStakingBatch[]>, "queryKey" | "queryFn">,
) {
  return useQuery<readonly OpenStakingBatch[]>({
    ...openStakingBatchesQueryOptions(useStakingClient(), { target, direction }),
    ...options,
  });
}
