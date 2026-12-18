---
title: Handle wallet prompts, batchers and custom sending
description: Wallet prompts, paused batchers, several batchers per vault, bundling wallets, and sending vault calls through your own pipeline.
---

# Handle wallet prompts, batchers and custom sending

{% hint style="info" %}
Available in the Core SDK and React SDK.
{% endhint %}

This page covers what an integration needs beyond [Vault deposits and redemptions](deposits.md): planning wallet prompts, handling paused batchers and vaults with several batchers, and sending calls yourself. It uses the `STABLE` group from [step 1](deposits.md#1-define-a-group) of that guide.

## Wallet prompts

Each transaction is one wallet prompt. Most actions send one transaction. A group redemption can send several:

| Action                          | One vault   | Group of N vaults |
| ------------------------------- | ----------- | ----------------- |
| `deposit`                       | 1           | 1                 |
| `redeem`                        | 1           | **up to N + 1**   |
| `claim`, `dispatch`, `finalize` | 1 per batch | 1 per batch       |
| `quit` the whole join           | 1           | N                 |

A group redemption first approves the router as operator on each share token the account has not approved yet, one prompt each, then sends the join. An approval lasts 365 days, so redemptions within that time ask for none. To skip the approvals, use a [bundling wallet](#bundling-wallets). For why the router needs them, see [A group join goes through the vault router](overview.md#a-group-join-goes-through-the-vault-router).

The router's address comes from `vaultRouterAddress` in the [chain preset](../../reference/sdk/network-presets.md). For a chain whose preset names none, set it on the chain you pass to the SDK, or group joins through the router throw `ConfigurationError`.

## Paused batchers

A paused batcher rejects joins. When a vault has [several batchers](#several-batchers), joins go to the others. When every batcher of a vault is paused or closed, the vault takes no joins. A group join leaves that vault out and sends a leg to every other vault, so the group still takes joins; the vault takes no joins from anyone, so leaving it out does not reveal the chosen one. When the chosen vault takes no joins, `deposit` and `redeem` check this first and throw `VaultBatcherPausedError`, naming the vault. `readOpenBatches` leaves a closed group member out too, and throws it for a vault on its own, or a group, whose batchers are all closed. Claims and quits still work, so existing deposits are never stuck.

A group join hides the chosen vault among the vaults that take joins at that time. While only one does, every join goes to it, and anyone can see that.

To disable a vault before the user picks it, read its `paused` from [`readOpenBatches`](deposits.md#show-the-open-batches). A group member with no entry is closed and takes no joins.

## Several batchers

A direction can have several batchers. A vault whose redemptions take days can run several redeem batchers with staggered batches, so that a batch leaves every day. A replaced batcher also stays in the list, so its batches stay readable, claimable and quittable. List them all:

```ts
import { defineVault } from "@zama-fhe/sdk/vaults";

export const ALPHA = defineVault({
  id: "alpha",
  chainId: 1,
  batchers: {
    deposit: [{ address: "0xAlphaDepositV1", lastBatchId: 41n }, "0xAlphaDepositV2"],
    redeem: ["0xAlphaRedeemA", "0xAlphaRedeemB", "0xAlphaRedeemC"],
  },
});
```

The client reads every batcher when it prepares a join, and the join goes to the open batch that is dispatched next. It skips a batcher that is:

- paused,
- closed on chain, or
- past its `lastBatchId`. Set `lastBatchId` only for a batcher whose contract has no `closed()`.

Among the open batches, the join goes to the first match:

1. The batch due soonest that is due at least a minute from now and whose previous batch is not still in flight. A batch due sooner, or already due, can be dispatched before the join lands.
2. The batch due soonest whose previous batch is still in flight. Its wait has already started, while a join that misses a dispatch waits behind the batch that just left.
3. The open batch due soonest.

Ties go to the lowest batcher address, so every client picks the same batch. The choice follows the chain, not the clock, so you can ship a new list before a batcher opens or closes. Stored batches name their own batcher, so they keep working. [`readOpenBatches`](deposits.md#show-the-open-batches) shows the batch the next join reaches.

{% hint style="warning" %}
Never remove a batcher from the list, even once its batches settled. Every batcher of a vault direction must serve the same ERC-4626 vault with the same asset and share token.
{% endhint %}

The earlier `BatcherHistory` form (`{ retired, latest }`) is deprecated. It still works, and reads as the list `[...retired, latest]`. So `latest` now takes joins as soon as it is open, even before a retired batcher reaches its `lastBatchId`.

## Bundling wallets

A wallet that lands several calls together or not at all, such as an EIP-5792 `wallet_sendCalls` batch, a Safe, or a smart account, can skip the router and its approvals. Prepare the join with `route: "direct"`, which returns one transfer per vault, straight to its batcher:

```ts
const prepared = await vaults.prepareRedeem(
  STABLE,
  { vaultId: "beta", account: "0xUser", amount: 500n },
  { route: "direct" },
);
await sendBundle(prepared.calls);
```

`sendBundle` stands in for your wallet's atomic batch call.

{% hint style="danger" %}
Send the direct calls of a group as one atomic bundle. Sent one by one, they can show which vault the user picked. See [A group join goes through the vault router](overview.md#a-group-join-goes-through-the-vault-router).
{% endhint %}

## Send through your own pipeline

An app with its own transaction pipeline, such as a queue or a custody service, uses the `prepare*` methods. They read the chain and encrypt, and return plain calls for you to send:

```ts
import { invalidateAfterVaultAction } from "@zama-fhe/sdk/vaults";

const prepared = await vaults.prepareDeposit(STABLE, {
  vaultId: "beta",
  account: "0xUser",
  amount: 1_000_000n,
});
for (const call of prepared.calls) {
  await sendTransaction(call);
}
invalidateAfterVaultAction(queryClient);
```

`sendTransaction` stands in for your pipeline. Send the calls in order, from `account`: the encryption proofs are bound to it. Then call `invalidateAfterVaultAction` so the React hooks read fresh data. Store a prepared join only in the user's own storage, as [the privacy rules](overview.md#a-group-hides-which-vault-you-chose) say. See [`PreparedJoin`](../../reference/sdk/VaultClient.md#preparedjoin) for its fields.

### Check the balance

`prepareDeposit` and `prepareRedeem` check the balance by default. The check decrypts as the SDK's signer, so it only works when `account` is the signer. For any other account, or with no signer, they throw `BalanceCheckUnavailableError` until you pass `skipBalanceCheck: true`.

{% hint style="warning" %}
**If you skip the check, check the balance yourself.** A join above the balance does not revert: it joins every batch with nothing and still costs the transaction. Follow [Decrypt every leg together](overview.md#a-group-hides-which-vault-you-chose).
{% endhint %}

### Act on a batch

The batch actions take a `BatchRef`, except `prepareDispatch`, which acts on whatever batch is open on a batcher:

```ts
const claim = vaults.prepareClaim(batchRef, "0xUser");
const recover = vaults.prepareRecover(batchRef, "0xUser");
const quit = vaults.prepareQuit(batchRef);
const dispatch = vaults.prepareDispatch({ chainId: 1, batcher });
const { call: finalize } = await vaults.prepareFinalize(batchRef);
```

`prepareClaim`, `prepareRecover`, `prepareQuit` and `prepareDispatch` read nothing, so a batch may have changed state by the time you send. Read it with `readBatch` first and send only what its `actions` lists. `actions` never lists a recover: send one only for a batch whose `state` is `canceled`.

### Find the batches of a join

A prepared join cannot know its batch ids: they exist once the join is mined. Read them from the `Joined(batchId, account, amount)` events in the receipt, one per leg, emitted by the batcher in `prepared.legs[i].batcher`. With a `BatchRef` per leg, read and act on batches as any other app does.

## Next steps

- [Building a vault UI](building-a-ui.md): what to show and offer in each batch state
- [`VaultClient`](../../reference/sdk/VaultClient.md#prepare-a-join): the `prepare*` methods in full
- [Multi-Vault Router](https://docs.zama.org/protocol/confidential-vault/concepts/multi-vault-router): how the router fans one transaction out on-chain
