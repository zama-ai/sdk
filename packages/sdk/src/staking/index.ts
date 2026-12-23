/**
 * Confidential staking: batched stakes and unstakes.
 *
 * @packageDocumentation
 */
export { createStakingClient, type StakingClient } from "./client";
export {
  defineStakingPool,
  defineStakingPoolGroup,
  type StakingPool,
  type StakingPoolGroup,
  type StakingPoolIdOf,
} from "./config";
export type {
  GroupStakingInput,
  OpenStakingBatch,
  PreparedStaking,
  StakingBatch,
  StakingCall,
  StakingDirection,
  StakingLeg,
  StakingOutcome,
} from "./types";
export type { BatcherEntry, Batchers } from "../vaults/config";
export type {
  BatchAction,
  BatchBase,
  BatchRef,
  BatcherRef,
  Call,
  DispatchedTimes,
  GroupJoinOptions,
  JoinInput,
  JoinOptions,
  JoinRoute,
  PreparedFinalize,
  SendJoinOptions,
} from "../vaults/types";
export type { BatchQueryConfig } from "../vaults/query";

export * from "./query";
