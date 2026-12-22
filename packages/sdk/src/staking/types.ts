import type { Hex } from "viem";
import type {
  Batch,
  BatchBase,
  BatchRef,
  JoinCall,
  JoinInput,
  OpenBatch,
  OperatorApprovalCall,
  PreparedJoin,
  VaultLeg,
} from "../vaults/types";

/** Whether a join stakes the confidential token or unstakes a pool's confidential staked token. */
export type StakingDirection = "stake" | "unstake";

type WithPoolId<T> = Omit<T, "vaultId"> & {
  /** The staking pool. */
  readonly poolId: string;
};

/** What `prepareStake` and `prepareUnstake` take for a group. */
export interface GroupStakingInput<TPoolId extends string = string> extends JoinInput {
  /** The pool of the group the amount goes to. */
  readonly poolId: TPoolId;
}

/** One pool's part of a join. */
export type StakingLeg = WithPoolId<VaultLeg>;

/** A call of a prepared stake or unstake. */
export type StakingCall =
  | WithPoolId<OperatorApprovalCall>
  | (Omit<JoinCall, "leg"> & {
      /** The leg this call funds; for a router call, the chosen pool's leg. */
      readonly leg: StakingLeg;
    });

/** A stake or unstake built but not sent. */
export type PreparedStaking = Omit<WithPoolId<PreparedJoin>, "direction" | "legs" | "calls"> & {
  /** Whether it stakes or unstakes. */
  readonly direction: StakingDirection;
  /** Every pool joined, in group order, the zero legs included. */
  readonly legs: readonly StakingLeg[];
  /** Every call in send order: the operator approvals the account lacks, then the joins. */
  readonly calls: readonly StakingCall[];
};

/** What `stake` and `unstake` return. */
export interface StakingOutcome {
  /** The batch each leg landed in, in group order. */
  readonly batches: readonly (BatchRef & { readonly poolId: string })[];
  /** Every transaction sent, operator approvals first. */
  readonly txHashes: readonly Hex[];
}

/** The batch a join into one pool reaches now. */
export type OpenStakingBatch = WithPoolId<OpenBatch>;

interface Dispatched {
  /** When it was dispatched, in chain seconds. */
  readonly dispatchedAt: bigint;
}

/**
 * One stake or unstake batch as read from chain.
 *
 * - `queued`: it collects amounts, and a depositor can still `quit`.
 * - `processing`: it waits for a keeper.
 * - `cooldown`: the pool holds its unstake until `releasesAt`.
 * - `ready`: it settled, and a depositor can `claim`.
 * - `canceled`: it did not go through, and a depositor can `quit` to get the amount back.
 */
export type StakingBatch =
  | (BatchBase & { readonly status: "queued" })
  | (BatchBase &
      Dispatched & {
        readonly status: "processing";
        /**
         * The time after which finalizing cancels the batch instead of settling it, in chain
         * seconds, or `null` when it can no longer be canceled.
         */
        readonly cancelsAt: bigint | null;
      })
  | (BatchBase &
      Dispatched & {
        readonly status: "cooldown";
        /** The earliest time the pool may release it, in chain seconds. */
        readonly releasesAt: bigint;
      })
  | (BatchBase &
      Dispatched & {
        readonly status: "ready";
        /** The rate as a fixed-point number: `rate / 10 ** decimals`. */
        readonly exchangeRate: Extract<Batch, { state: "finalized" }>["exchangeRate"];
      })
  | (BatchBase & Dispatched & { readonly status: "canceled" });

/** A staking batch's status. */
export type StakingStatus = StakingBatch["status"];
