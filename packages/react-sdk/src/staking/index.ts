/**
 * React hooks for confidential staking.
 *
 * @packageDocumentation
 */
export { useStakingClient } from "./use-staking-client";
export { useStakingBatch, type UseStakingBatchOptions } from "./use-staking-batch";
export { useOpenStakingBatches } from "./use-open-staking-batches";
export { useStake, useUnstake } from "./use-mutations";
// These act on a batch, which is the same for a vault and a staking pool.
export {
  useClaim,
  useDispatch,
  useFinalize,
  useQuit,
  type UseVaultMutationOptions,
} from "../vaults/use-mutations";
