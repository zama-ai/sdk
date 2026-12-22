---
title: Staking hooks
description: React hooks that stake and unstake a confidential token and follow each batch.
---

# Staking hooks

The React hooks over [`StakingClient`](../sdk/StakingClient.md). For a walkthrough, see [Stake and unstake](../../guides/staking/stake-and-unstake.md).

## Import

```ts
import {
  useClaim,
  useDispatch,
  useFinalize,
  useOpenStakingBatches,
  useQuit,
  useStake,
  useStakingBatch,
  useStakingClient,
  useUnstake,
} from "@zama-fhe/react-sdk/staking";
```

## Mutations

`useStake(options?)` and `useUnstake(options?)` send with the SDK's signer. They resolve once the amount joined a batch, not once the batch settled, with a [`StakingOutcome`](../sdk/StakingClient.md#stakingoutcome).

```tsx
const stake = useStake({ onSuccess: ({ batches }) => saveBatches(batches) });

stake.mutate({ pool: ALPHA, amount: 1_000_000n });
stake.mutate({ group: POOLS, poolId: "beta", amount: 1_000_000n });
```

| Variable           | Type                         | Description                                                                   |
| ------------------ | ---------------------------- | ----------------------------------------------------------------------------- |
| `pool`             | `StakingPool`                | A pool on its own. Pass this, or `group` and `poolId`.                        |
| `group`, `poolId`  | `StakingPoolGroup`, `string` | A group, and the pool of it that gets the amount.                             |
| `amount`           | `bigint`                     | In base units: the token for a stake, the staked token for an unstake.        |
| `skipBalanceCheck` | `boolean \| undefined`       | Skips the balance check, which runs by default.                               |
| `onJoinSubmitted`  | `(txHash: Hex) => void`      | Called once the wallet has sent the transaction, before the SDK waits for it. |

[`useClaim`](./useClaim.md), [`useQuit`](./useQuit.md), [`useDispatch`](./useDispatch.md) and [`useFinalize`](./useFinalize.md) are the vault hooks: a batch is the same for both.

When a mutation settles, successful or not, the hook invalidates every staking and vault read, and every confidential balance.

## Queries

`useStakingBatch(batch, options?)` reads one [`StakingBatch`](../sdk/StakingClient.md#stakingbatch). Pass `account` in the options to list `claim` and `quit`. It is disabled while `batch` is `undefined`, and stops refetching once the batch is ready or canceled.

```tsx
const { data: batch } = useStakingBatch(batchRef, { account: "0xUser" });
```

`useOpenStakingBatches(target, direction, options?)` reads the batch the next stake or unstake reaches, for a pool or each pool of a group.

```tsx
const { data: open } = useOpenStakingBatches(ALPHA, "stake");
```

## useStakingClient

Returns the [`StakingClient`](../sdk/StakingClient.md) of the SDK in context. Use it for the `prepare*` methods.

## Related

- [StakingClient](../sdk/StakingClient.md)
- [Staking overview](../../guides/staking/overview.md)
