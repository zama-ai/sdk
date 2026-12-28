---
title: StakingClient
description: Reference for defineStakingPool, defineStakingPoolGroup, createStakingClient and the StakingClient methods and types.
---

# StakingClient

The client for confidential staking pools. For how pools, batches and the cooldown work, see the [Staking overview](../../guides/staking/overview.md).

It runs on [`VaultClient`](VaultClient.md), so both throw the same errors and join batches the same way.

## Import

```ts
import {
  createStakingClient,
  defineStakingPool,
  defineStakingPoolGroup,
  type StakingClient,
} from "@zama-fhe/sdk/staking";
```

## defineStakingPool

`defineStakingPool(pool) => StakingPool`

Returns `pool` unchanged, with its `id` kept as a literal type. It checks nothing and reads nothing.

### StakingPool

| Field      | Type                                     | Description                                                                              |
| ---------- | ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| `id`       | `string`                                 | Names the pool in `poolId`, errors and query keys.                                       |
| `chainId`  | `number`                                 | The chain the pool's batchers are on.                                                    |
| `batchers` | `{ stake: Batchers; unstake: Batchers }` | The [batchers](VaultClient.md#batchers) each direction joins: one, or a list of several. |

## defineStakingPoolGroup

`defineStakingPoolGroup({ id, pools }) => StakingPoolGroup`

Returns the group unchanged, with its ids kept as literal types, so a wrong `poolId` is a type error. A group follows the rules of a [`VaultGroup`](VaultClient.md#vaultgroup). `StakingPoolIdOf<typeof POOLS>` is the union of a group's pool ids.

## createStakingClient

`createStakingClient(sdk: ZamaSDK) => StakingClient`

Create one client per SDK.

## Stake and unstake

Each method takes a pool, or a group and the `poolId` of the chosen pool.

| Method                                                           | Returns                    | Same as                                           |
| ---------------------------------------------------------------- | -------------------------- | ------------------------------------------------- |
| `stake(target, { poolId?, amount }, options?)`                   | `Promise<StakingOutcome>`  | [`deposit`](VaultClient.md#deposit)               |
| `unstake(target, { poolId?, amount }, options?)`                 | `Promise<StakingOutcome>`  | [`redeem`](VaultClient.md#redeem)                 |
| `prepareStake(target, { poolId?, account, amount }, options?)`   | `Promise<PreparedStaking>` | [`prepareDeposit`](VaultClient.md#preparedeposit) |
| `prepareUnstake(target, { poolId?, account, amount }, options?)` | `Promise<PreparedStaking>` | [`prepareRedeem`](VaultClient.md#prepareredeem)   |

The options and errors are those of the vault method. An unstake amount is in the pool's staked token.

```ts
const { batches } = await staking.stake(ALPHA, { amount: 1_000_000n });
```

## Batch actions

`claim`, `quit`, `dispatch`, `finalize`, `prepareClaim`, `prepareRecover`, `prepareQuit`, `prepareDispatch` and `prepareFinalize` are those of [`VaultClient`](VaultClient.md#prepare-a-batch-action).

## Reads

### readBatch

`readBatch(batch, account?) => Promise<StakingBatch>`

Reads one batch and the actions that can be sent for it now. Pass `account` to read its deposit and to list `claim` and `quit`.

### readOpenBatches

`readOpenBatches(target, direction) => Promise<OpenStakingBatch[]>`

Reads the batch the next join reaches, for a pool or each pool of a group. `direction` is `"stake"` or `"unstake"`. The errors are those of [`VaultClient.readOpenBatches`](VaultClient.md#readopenbatches).

## Types

### StakingBatch

A `BatchRef` plus the fields below. Times are in chain seconds. `StakingBatch` is a union keyed on `status`: narrow on `status` before reading a field that only some statuses have.

| Field          | Statuses         | Type                                                              | Description                                                                                                                             |
| -------------- | ---------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `status`       | all              | `"queued" \| "processing" \| "cooldown" \| "ready" \| "canceled"` |                                                                                                                                         |
| `dispatchedAt` | all but `queued` | `bigint`                                                          | When it was dispatched.                                                                                                                 |
| `cancelsAt`    | `processing`     | `bigint \| null`                                                  | The time from which finalizing cancels the batch if its funds have not gone to the pool yet, or `null` once the pool holds the unstake. |
| `releasesAt`   | `cooldown`       | `bigint`                                                          | The earliest time the pool may release the batch.                                                                                       |
| `exchangeRate` | `ready`          | `{ rate: bigint; decimals: number }`                              | A claim pays `deposit * rate / 10 ** decimals`, rounded down.                                                                           |

Every status also has `createdAt`, `dispatchableAt`, `paused`, `deposit`, `actions`, `observedAt` and `nextChangeAt`, as in [`Batch`](VaultClient.md#batch).

### StakingOutcome

`{ batches: (BatchRef & { poolId: string })[]; txHashes: Hex[] }`: the batch each leg landed in, and every transaction sent.

### PreparedStaking

A [`PreparedJoin`](VaultClient.md#preparedjoin) with `poolId` in place of `vaultId`, also in its `legs` and `calls`, and with `direction` as `"stake"` or `"unstake"`.

### OpenStakingBatch

An [`OpenBatch`](VaultClient.md#openbatch) with `poolId` in place of `vaultId`.

## TanStack Query

| Export                                                                                           | Wraps                                                                                                                |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `stakingBatchQueryOptions(client, { batch?, account?, query? })`                                 | `readBatch`. Refetches until the batch is ready or canceled: at least hourly, and often while it waits for a keeper. |
| `openStakingBatchesQueryOptions(client, { target, direction })`                                  | `readOpenBatches`                                                                                                    |
| `stakeMutationOptions(client)`, `unstakeMutationOptions(client)`                                 | `stake`, `unstake`. Variables are `{ pool }` or `{ group, poolId }`, plus `amount` and the send options.             |
| `claimMutationOptions(client)`, `quitMutationOptions(client)`, `finalizeMutationOptions(client)` | `claim`, `quit`, `finalize`. Variables are a `BatchRef`, plus an optional `account` for a claim.                     |
| `dispatchMutationOptions(client)`                                                                | `dispatch`. Variables are a `BatcherRef`.                                                                            |

[`stakingQueryKeys`](../react/query-keys.md#stakingquerykeys) holds the query keys, which extend `vaultQueryKeys.all`. The mutation options invalidate nothing. Call `invalidateAfterStakingAction(queryClient)` when a mutation settles, or after you send prepared calls yourself. It invalidates every staking and vault read, and every confidential balance.

## Related

- [Staking overview](../../guides/staking/overview.md)
- [Stake and unstake](../../guides/staking/stake-and-unstake.md)
- [Staking hooks](../react/staking-hooks.md)
