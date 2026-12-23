"use client";

import {
  stakeMutationOptions,
  unstakeMutationOptions,
  type StakingOutcome,
  type StakingVariables,
} from "@zama-fhe/sdk/staking";
import { useVaultMutation, type UseVaultMutationOptions } from "../vaults/use-mutations";
import { useStakingClient } from "./use-staking-client";

/**
 * Stake with the SDK's signer, into a pool or one pool of a group.
 *
 * @returns A mutation whose `data` holds the batch each leg joined and the transaction hashes.
 */
export function useStake<TContext = unknown>(
  options?: UseVaultMutationOptions<StakingOutcome, StakingVariables, TContext>,
) {
  return useVaultMutation(stakeMutationOptions(useStakingClient()), options);
}

/**
 * Unstake with the SDK's signer. For a group, the wallet is first asked for each operator approval
 * the account lacks.
 *
 * @returns A mutation whose `data` holds the batch each leg joined and the transaction hashes.
 */
export function useUnstake<TContext = unknown>(
  options?: UseVaultMutationOptions<StakingOutcome, StakingVariables, TContext>,
) {
  return useVaultMutation(unstakeMutationOptions(useStakingClient()), options);
}
