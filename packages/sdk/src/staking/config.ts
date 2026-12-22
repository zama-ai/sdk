import type { Batchers, Vault, VaultGroup } from "../vaults/config";

/** One staking pool: its chain and the batchers each direction joins. */
export interface StakingPool<TPoolId extends string = string> {
  /** Names the pool in errors and query keys, and is what a group join passes as `poolId`. */
  readonly id: TPoolId;
  /** The chain the pool's batchers are on. */
  readonly chainId: number;
  /** The batchers each direction joins. */
  readonly batchers: {
    /** Take the confidential token to stake. */
    readonly stake: Batchers;
    /** Take the pool's confidential staked token. */
    readonly unstake: Batchers;
  };
}

/** Pools that stake one confidential token, joined together so that the chosen one stays hidden. */
export interface StakingPoolGroup<
  TGroupId extends string = string,
  TPoolId extends string = string,
> {
  /** Names the group in errors and query keys. */
  readonly id: TGroupId;
  /**
   * The pools, in leg order, up to `MAX_GROUP_VAULTS`. They must be on one chain, and their stake
   * batchers must take the same confidential token.
   */
  readonly pools: readonly [StakingPool<TPoolId>, StakingPool<TPoolId>, ...StakingPool<TPoolId>[]];
}

/** The pool ids of a group. */
export type StakingPoolIdOf<TGroup extends StakingPoolGroup> =
  TGroup extends StakingPoolGroup<string, infer TPoolId> ? TPoolId : never;

/**
 * Define a staking pool, keeping its id as a literal type. Returns `pool` as is and checks nothing.
 *
 * @example
 * ```ts
 * export const ALPHA = defineStakingPool({
 *   id: "alpha",
 *   chainId: 1,
 *   batchers: { stake: "0xAlphaStake", unstake: ["0xAlphaUnstakeA", "0xAlphaUnstakeB"] },
 * });
 * ```
 */
export function defineStakingPool<const TPoolId extends string>(
  pool: StakingPool<TPoolId>,
): StakingPool<TPoolId> {
  return pool;
}

/**
 * Define a group of staking pools, keeping its ids as literal types. Returns `group` as is and
 * checks nothing.
 *
 * @example
 * ```ts
 * export const POOLS = defineStakingPoolGroup({ id: "pools", pools: [ALPHA, BETA] });
 * ```
 */
export function defineStakingPoolGroup<const TGroupId extends string, const TPoolId extends string>(
  group: StakingPoolGroup<TGroupId, TPoolId>,
): StakingPoolGroup<TGroupId, TPoolId> {
  return group;
}

/** The vault a pool is to the vault client. */
export function vaultOf({ id, chainId, batchers }: StakingPool): Vault {
  return { id, chainId, batchers: { deposit: batchers.stake, redeem: batchers.unstake } };
}

/** The vault group a pool group is to the vault client. */
export function vaultGroupOf({
  id,
  pools: [first, second, ...rest],
}: StakingPoolGroup): VaultGroup {
  return { id, vaults: [vaultOf(first), vaultOf(second), ...rest.map(vaultOf)] };
}
