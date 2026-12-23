import type { Address } from "viem";
import { createVaultClient, type VaultClient } from "../vaults/client";
import type {
  Batch,
  BatchRef,
  GroupJoinOptions,
  JoinInput,
  JoinOptions,
  JoinOutcome,
  PreparedJoin,
  SendJoinOptions,
  VaultCall,
} from "../vaults/types";
import type { ZamaSDK } from "../zama-sdk";
import {
  vaultGroupOf,
  vaultOf,
  type StakingPool,
  type StakingPoolGroup,
  type StakingPoolIdOf,
} from "./config";
import type {
  GroupStakingInput,
  OpenStakingBatch,
  PreparedStaking,
  StakingBatch,
  StakingCall,
  StakingDirection,
  StakingOutcome,
} from "./types";

const JOIN_DIRECTION = { stake: "deposit", unstake: "redeem" } as const;

type BatchMethods = Pick<
  VaultClient,
  | "claim"
  | "dispatch"
  | "finalize"
  | "prepareClaim"
  | "prepareDispatch"
  | "prepareFinalize"
  | "prepareQuit"
  | "prepareRecover"
  | "quit"
>;

/** A pool or group input; a pool on its own has no `poolId`. */
type AnyInput<TInput> = TInput & { readonly poolId?: string };

/** Reads staking batches, and builds and sends stakes and unstakes. */
export interface StakingClient extends BatchMethods {
  /**
   * Stake into a pool with the SDK's signer. It resolves once the amount joined a batch, not once
   * it is staked. A claim pays the staked token after the batch settles.
   *
   * @throws as {@link VaultClient.deposit}. The errors name a pool as a vault.
   */
  stake(
    pool: StakingPool,
    input: Omit<JoinInput, "account">,
    options?: SendJoinOptions,
  ): Promise<StakingOutcome>;
  /**
   * Stake into one pool of a group, with an encrypted zero for every other pool that takes joins,
   * so that the transaction does not show which pool was chosen. The public total of a batch with no
   * other depositor still can.
   *
   * @throws as {@link VaultClient.deposit} for a group.
   */
  stake<TGroup extends StakingPoolGroup>(
    group: TGroup,
    input: Omit<GroupStakingInput<StakingPoolIdOf<TGroup>>, "account">,
    options?: SendJoinOptions,
  ): Promise<StakingOutcome>;
  /**
   * Unstake from a pool with the SDK's signer. The amount is in the pool's staked token.
   *
   * @throws as {@link VaultClient.redeem}. The errors name a pool as a vault.
   */
  unstake(
    pool: StakingPool,
    input: Omit<JoinInput, "account">,
    options?: SendJoinOptions,
  ): Promise<StakingOutcome>;
  /**
   * Unstake from one pool of a group, with an encrypted zero for every other pool that takes joins.
   * It first asks the wallet for each operator approval of the router the account lacks.
   *
   * @throws as {@link VaultClient.redeem} for a group.
   */
  unstake<TGroup extends StakingPoolGroup>(
    group: TGroup,
    input: Omit<GroupStakingInput<StakingPoolIdOf<TGroup>>, "account">,
    options?: SendJoinOptions,
  ): Promise<StakingOutcome>;
  /**
   * Build a stake into a pool, for `input.account` to send: one call to its stake batcher.
   *
   * @throws as {@link VaultClient.prepareDeposit}. The errors name a pool as a vault.
   */
  prepareStake(
    pool: StakingPool,
    input: JoinInput,
    options?: JoinOptions,
  ): Promise<PreparedStaking>;
  /**
   * Build a stake into one pool of a group. With `route: "direct"`, send the calls as one atomic
   * bundle, and with `skipBalanceCheck`, decrypt every leg's token together: doing either for only
   * some legs shows which pool was chosen.
   *
   * @throws as {@link VaultClient.prepareDeposit} for a group.
   */
  prepareStake<TGroup extends StakingPoolGroup>(
    group: TGroup,
    input: GroupStakingInput<StakingPoolIdOf<TGroup>>,
    options?: GroupJoinOptions,
  ): Promise<PreparedStaking>;
  /**
   * Build an unstake from a pool, for `input.account` to send: one call to its unstake batcher.
   *
   * @throws as {@link VaultClient.prepareRedeem}. The errors name a pool as a vault.
   */
  prepareUnstake(
    pool: StakingPool,
    input: JoinInput,
    options?: JoinOptions,
  ): Promise<PreparedStaking>;
  /**
   * Build an unstake from one pool of a group. With `route: "direct"`, send the calls as one atomic
   * bundle, and with `skipBalanceCheck`, decrypt every leg's token together: doing either for only
   * some legs shows which pool was chosen.
   *
   * @throws as {@link VaultClient.prepareRedeem} for a group.
   */
  prepareUnstake<TGroup extends StakingPoolGroup>(
    group: TGroup,
    input: GroupStakingInput<StakingPoolIdOf<TGroup>>,
    options?: GroupJoinOptions,
  ): Promise<PreparedStaking>;
  /**
   * One batch's status and timings, and what can be sent for it now. Pass `account` to read its
   * encrypted deposit and to list `claim` and `quit`.
   */
  readBatch(batch: BatchRef, account?: Address): Promise<StakingBatch>;
  /**
   * The batch a join reaches now, for a pool or each pool of a group, with when it can be
   * dispatched. A group member whose batchers are all closed is left out.
   *
   * @throws as {@link VaultClient.readOpenBatches}. The errors name a pool as a vault.
   */
  readOpenBatches(
    target: StakingPool | StakingPoolGroup,
    direction: StakingDirection,
  ): Promise<readonly OpenStakingBatch[]>;
}

function withPoolId<T extends { readonly vaultId: string }>({ vaultId, ...rest }: T) {
  return { ...rest, poolId: vaultId };
}

function toOutcome({ batches, txHashes }: JoinOutcome): StakingOutcome {
  return { batches: batches.map(withPoolId), txHashes };
}

function toStakingCall(call: VaultCall): StakingCall {
  return call.kind === "join" ? { ...call, leg: withPoolId(call.leg) } : withPoolId(call);
}

function toPrepared(direction: StakingDirection, prepared: PreparedJoin): PreparedStaking {
  const [leg, ...legs] = prepared.legs;
  const [call, ...calls] = prepared.calls;
  return {
    ...withPoolId(prepared),
    direction,
    legs: [withPoolId(leg), ...legs.map(withPoolId)],
    calls: [toStakingCall(call), ...calls.map(toStakingCall)],
  };
}

function toStakingBatch(batch: Batch): StakingBatch {
  switch (batch.state) {
    case "pending": {
      const { state: _, ...rest } = batch;
      return { ...rest, status: "queued" };
    }
    case "dispatched": {
      const { state: _, asyncRequest, cancelsAt, ...rest } = batch;
      const releasesAt = asyncRequest?.releasesAt ?? null;
      return releasesAt !== null && releasesAt > batch.observedAt
        ? { ...rest, status: "cooldown", releasesAt }
        : { ...rest, status: "processing", cancelsAt: asyncRequest === null ? cancelsAt : null };
    }
    case "finalized": {
      const { state: _, cancelsAt: _cancelsAt, ...rest } = batch;
      return { ...rest, status: "ready" };
    }
    case "canceled": {
      const { state: _, cancelsAt: _cancelsAt, ...rest } = batch;
      return { ...rest, status: "canceled" };
    }
    default:
      return batch satisfies never;
  }
}

/**
 * Create a client for staking pools. Create one per SDK.
 *
 * @example
 * ```ts
 * const staking = createStakingClient(sdk);
 * const { batches } = await staking.stake(ALPHA, { amount: 1_000_000n });
 * ```
 */
export function createStakingClient(sdk: ZamaSDK): StakingClient {
  const vaults = createVaultClient(sdk);

  async function send(
    direction: StakingDirection,
    target: StakingPool | StakingPoolGroup,
    { amount, poolId }: AnyInput<Omit<JoinInput, "account">>,
    options?: SendJoinOptions,
  ): Promise<StakingOutcome> {
    const join = JOIN_DIRECTION[direction];
    return toOutcome(
      "pools" in target
        ? await vaults[join](vaultGroupOf(target), { amount, vaultId: String(poolId) }, options)
        : await vaults[join](vaultOf(target), { amount }, options),
    );
  }

  async function prepare(
    direction: StakingDirection,
    target: StakingPool | StakingPoolGroup,
    { account, amount, poolId }: AnyInput<JoinInput>,
    options?: GroupJoinOptions,
  ): Promise<PreparedStaking> {
    const method = direction === "stake" ? "prepareDeposit" : "prepareRedeem";
    return toPrepared(
      direction,
      "pools" in target
        ? await vaults[method](
            vaultGroupOf(target),
            { account, amount, vaultId: String(poolId) },
            options,
          )
        : await vaults[method](vaultOf(target), { account, amount }, options),
    );
  }

  return {
    stake: (
      target: StakingPool | StakingPoolGroup,
      input: AnyInput<Omit<JoinInput, "account">>,
      options?: SendJoinOptions,
    ) => send("stake", target, input, options),
    unstake: (
      target: StakingPool | StakingPoolGroup,
      input: AnyInput<Omit<JoinInput, "account">>,
      options?: SendJoinOptions,
    ) => send("unstake", target, input, options),
    prepareStake: (
      target: StakingPool | StakingPoolGroup,
      input: AnyInput<JoinInput>,
      options?: GroupJoinOptions,
    ) => prepare("stake", target, input, options),
    prepareUnstake: (
      target: StakingPool | StakingPoolGroup,
      input: AnyInput<JoinInput>,
      options?: GroupJoinOptions,
    ) => prepare("unstake", target, input, options),
    readBatch: async (batch, account) => toStakingBatch(await vaults.readBatch(batch, account)),
    readOpenBatches: async (target, direction) => {
      const open = await vaults.readOpenBatches(
        "pools" in target ? vaultGroupOf(target) : vaultOf(target),
        JOIN_DIRECTION[direction],
      );
      return open.map(withPoolId);
    },
    claim: (batch, account) => vaults.claim(batch, account),
    quit: (batch) => vaults.quit(batch),
    dispatch: (batch) => vaults.dispatch(batch),
    finalize: (batch) => vaults.finalize(batch),
    prepareClaim: (batch, account) => vaults.prepareClaim(batch, account),
    prepareRecover: (batch, account) => vaults.prepareRecover(batch, account),
    prepareQuit: (batch) => vaults.prepareQuit(batch),
    prepareDispatch: (batch) => vaults.prepareDispatch(batch),
    prepareFinalize: (batch) => vaults.prepareFinalize(batch),
  };
}
