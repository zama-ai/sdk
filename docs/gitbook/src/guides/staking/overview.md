---
title: Staking
description: How confidential staking works from the SDK. Pools, batches, the cooldown of an unstake, and which pool to offer.
---

# Staking overview

The staking client stakes a confidential token into a pool, and unstakes from it, without revealing the amounts. This page explains the ideas the [stake and unstake guide](stake-and-unstake.md) relies on.

{% hint style="info" %}
Available in the Core SDK (`@zama-fhe/sdk/staking`) and the React SDK (`@zama-fhe/react-sdk/staking`). Both are separate subpaths, so apps that do not use staking do not bundle them.
{% endhint %}

## A pool pays out a staked token

You stake a confidential token and receive the pool's own confidential staked token in the same account. Rewards raise the value of the staked token, so there is no reward to claim. See [Track rewards](stake-and-unstake.md#track-rewards). To unstake, you send the staked token back and receive the original token.

## A stake settles in a batch

A stake is not done when its transaction is mined. The amount joins the open batch of the pool, together with the amounts of other stakers. Only the batch's total and the accounts that joined it are public. If one account joins a batch alone, [the total is its amount](https://docs.zama.org/protocol/confidential-vault/understand/confidentiality#single-depositor-batches). An unstake works the same way. A batch has one of five statuses:

| `status`     | What happened                                  | What the staker can do          |
| ------------ | ---------------------------------------------- | ------------------------------- |
| `queued`     | The batch is open and collects amounts.        | `quit`, to take the amount back |
| `processing` | The batch waits for a keeper or for the pool.  | Wait                            |
| `cooldown`   | The pool holds the unstake until `releasesAt`. | Wait                            |
| `ready`      | The batch settled at the pool's exchange rate. | `claim`, to receive the tokens  |
| `canceled`   | The batch did not go through.                  | `quit`, to take the amount back |

A keeper, an off-chain service, moves batches forward and pays the stakers. In the normal flow the user sends one transaction and waits.

A staker can quit a `queued` or a `canceled` batch only. Once the batch is dispatched, the amount stays in it until it settles.

## The cooldown of an unstake

An unstake can have a cooldown, often of several days. After dispatch the batch is `processing`. Once a keeper places the unstake with the pool, it is `cooldown` until `releasesAt`, then `processing` again until a keeper settles it. If the pool gives no release time, it stays `processing`. An unstake that the pool can pay at once can skip the cooldown.

Each batch belongs to a batcher, the contract that collects the amounts. An unstake batcher dispatches a batch only after its previous batch has settled, cooldown included, so a `queued` unstake can wait for days. A pool with [several unstake batchers](stake-and-unstake.md#1-define-a-pool) shortens that wait.

## Which pool to offer

Your app chooses the pools it offers:

- **A composite pool** spreads its stake over several operators. Offer it by default to users who do not want to choose an operator.
- **A single-operator pool** stakes with one operator. Offer it when users choose their operator.

The SDK treats both the same way: each is a [`StakingPool`](../../reference/sdk/StakingClient.md#stakingpool).

A stake into a pool on its own shows which pool it went to. To keep the pool out of the transaction, [stake through a group](stake-and-unstake.md#hide-the-chosen-pool). This is optional.

## Next steps

- [Stake and unstake](stake-and-unstake.md): from the pool definition to the payout
- [`StakingClient`](../../reference/sdk/StakingClient.md): the API reference
