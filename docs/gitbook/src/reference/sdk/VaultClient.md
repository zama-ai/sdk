---
title: VaultClient
description: Reference for defineVault, defineVaultGroup, createVaultClient and the VaultClient methods and types.
---

# VaultClient

The client for confidential ERC-4626 vaults. For how batches, keepers and groups work, see the [Vaults overview](../../guides/vaults/overview.md).

## Import

```ts
import {
  createVaultClient,
  defineVault,
  defineVaultGroup,
  type VaultClient,
} from "@zama-fhe/sdk/vaults";
```

## defineVault

`defineVault(vault) => Vault`

Returns `vault` unchanged, with its `id` kept as a literal type. Like viem's `defineChain`, it checks nothing and reads nothing.

```ts
export const ALPHA = defineVault({
  id: "alpha",
  chainId: 1,
  batchers: { deposit: "0xAlphaDeposit", redeem: ["0xAlphaRedeemA", "0xAlphaRedeemB"] },
});
```

### Vault

| Field      | Type                                      | Description                                                   |
| ---------- | ----------------------------------------- | ------------------------------------------------------------- |
| `id`       | `string`                                  | Names the vault in `vaultId`, errors and query keys.          |
| `chainId`  | `number`                                  | The chain the vault's batchers are on.                        |
| `batchers` | `{ deposit: Batchers; redeem: Batchers }` | The batchers each direction joins: one, or a list of several. |

A vault names no token: the client reads each batcher's `fromToken()`. A join or read throws `ConfigurationError` when a direction lists no batcher, or for an invalid batcher address or `lastBatchId`. A read of a vault on its own, or a join into the chosen vault, throws `VaultBatcherPausedError` when every batcher of the direction is closed. A group member in that state is left out.

### Batchers

An address, or a list of addresses and `BatcherEntry` objects. A list must not be empty.

`BatcherEntry` fields:

| Field         | Type                  | Description                                                                                   |
| ------------- | --------------------- | --------------------------------------------------------------------------------------------- |
| `address`     | `Address`             | The batcher's address.                                                                        |
| `lastBatchId` | `bigint \| undefined` | The last batch joins may land in. Set it only for a batcher whose contract has no `closed()`. |

A join reaches the open batch that is dispatched next among the batchers that are not paused or closed. See [Several batchers](../../guides/vaults/advanced.md#several-batchers).

v4 removes `BatcherHistory` (`{ retired, latest }`): write the list `[...retired, latest]`. A join or read of a vault with any other shape throws `ConfigurationError`.

## defineVaultGroup

`defineVaultGroup(group) => VaultGroup`

Returns `group` unchanged, with its ids kept as literal types. It checks nothing. On the `VaultClient` methods, a `vaultId` that is not in the group is a type error. The React hooks type `vaultId` as `string`. A vault can be in several groups and still be joined on its own.

```ts
export const STABLE = defineVaultGroup({ id: "stable", vaults: [ALPHA, BETA] });
```

### VaultGroup

| Field    | Type      | Description                                                                                                     |
| -------- | --------- | --------------------------------------------------------------------------------------------------------------- |
| `id`     | `string`  | Names the group in errors and query keys.                                                                       |
| `vaults` | `Vault[]` | The vaults, in leg order: at least two (a type error otherwise), up to [`MAX_GROUP_VAULTS`](#max_group_vaults). |

The vaults must be on one chain, and their deposit batchers must take the same asset. A join or read throws `ConfigurationError` when a group has more than `MAX_GROUP_VAULTS` vaults, mixes chains, or names a vault twice. A deposit also throws it when the deposit batchers take different assets.

`VaultIdOf<typeof STABLE>` is the union of a group's vault ids.

### MAX_GROUP_VAULTS

`4`. The most vaults a group may hold.

## createVaultClient

`createVaultClient(sdk: ZamaSDK) => VaultClient`

Returns a client bound to the [`ZamaSDK`](ZamaSDK.md). It reads nothing until first used and holds no config, so one client serves every group and chain. `VaultClient` is exported as a type only. In React, use [`useVaultClient`](../react/useVaultClient.md).

## Prepare a join

The `prepare*` join methods read the chain, check the join, and encrypt, then return the calls without sending them. See [Send through your own pipeline](../../guides/vaults/advanced.md#send-through-your-own-pipeline).

### prepareDeposit

`prepareDeposit(target, input, options?) => Promise<PreparedJoin>`

Builds a deposit of the asset into one vault: a leg for every vault of a group that takes joins, or one call for a vault on its own. A group member whose batchers are all paused or closed is left out. Only `input.account` can send the calls.

| Parameter | Type                          | Description                                             |
| --------- | ----------------------------- | ------------------------------------------------------- |
| `target`  | `Vault \| VaultGroup`         | The group, or a vault to join on its own.               |
| `input`   | [`JoinInput`](#joininput)     | The account, the amount, and for a group the `vaultId`. |
| `options` | [`JoinOptions`](#joinoptions) | The balance check, and for a group the route.           |

```ts
const prepared = await vaults.prepareDeposit(STABLE, {
  vaultId: "beta",
  account: "0xUser",
  amount: 1_000_000n,
});
```

**Throws:**

- [`ChainMismatchError`](errors.md#chainmismatcherror) when a wallet is connected and the provider is not on the target's chain.
- [`ConfigurationError`](errors.md#configurationerror) when the provider is not on the target's chain with no wallet connected, the vault is not in the group, the group is invalid (see [`VaultGroup`](#vaultgroup)), the join uses the router and the chain has none, or a vault lists no batcher.
- [`VaultBatcherPausedError`](errors.md#vaultbatcherpausederror) when no batcher of the chosen vault is open: each one is paused or closed. This check always runs.
- [`VaultBatcherReadFailedError`](errors.md#vaultbatcherreadfailederror) when a batcher of any vault of the target cannot be read. Retryable when the cause is.
- [`InsufficientConfidentialBalanceError`](errors.md#insufficientconfidentialbalanceerror) when the balance is below `amount`.
- [`BalanceCheckUnavailableError`](errors.md#balancecheckunavailableerror) when the balance cannot be decrypted: no signer is connected, or `account` is not the signer. Pass `skipBalanceCheck: true`.
- [`WalletAccountChangedError`](errors.md#walletaccountchangederror) when the wallet switches to another account during the balance check.

### prepareRedeem

`prepareRedeem(target, input, options?) => Promise<PreparedJoin>`

Builds a redemption of one vault's shares. Same parameters and errors as [`prepareDeposit`](#preparedeposit), with `amount` in shares. On the router route, `calls` starts with an operator approval of the router on each share token the account has not approved, valid for 365 days.

```ts
const prepared = await vaults.prepareRedeem(STABLE, {
  vaultId: "beta",
  account: "0xUser",
  amount: 500n,
});
```

### How a join is routed

| Target                       | `route`    | `calls`                                                                                  |
| ---------------------------- | ---------- | ---------------------------------------------------------------------------------------- |
| A vault on its own           | `"direct"` | One transfer to its batcher.                                                             |
| A group, deposit, `"router"` | `"router"` | One transfer of the asset to the router, which funds every leg.                          |
| A group, redeem, `"router"`  | `"router"` | The missing operator approvals, then one router call that pulls every leg's share token. |
| A group, `"direct"`          | `"direct"` | One transfer per vault, straight to its batcher.                                         |

## Prepare a batch action

Each batch action takes the batch as a [`BatchRef`](#batchref), which names its batcher rather than its vault.

### prepareClaim

`prepareClaim(batch: BatchRef, account: Address) => Call`

Builds the claim of a finalized batch. Anyone may send it. It pays `account`, whoever sends it. Reads nothing.

```ts
const call = vaults.prepareClaim(batchRef, "0xUser");
```

### prepareRecover

`prepareRecover(batch: BatchRef, account: Address) => Call`

Builds the refund of `account`'s deposit from a canceled batch. Anyone may send it. It pays `account`, whoever sends it. A second recover pays an encrypted zero without reverting. Reads nothing.

```ts
const call = vaults.prepareRecover(batchRef, "0xUser");
```

### prepareQuit

`prepareQuit(batch: BatchRef) => Call`

Builds the refund of the sender's deposit from a pending or canceled batch. Only the depositor may send it. Reads nothing.

```ts
const call = vaults.prepareQuit(batchRef);
```

### prepareDispatch

`prepareDispatch(batcher: BatcherRef) => Call`

Builds the dispatch of the batcher's open batch. Anyone may send it. It reverts while the batch is younger than its minimum age or the batcher is paused. Reads nothing.

```ts
const call = vaults.prepareDispatch({ chainId: 1, batcher: "0xBetaDeposit" });
```

### prepareFinalize

`prepareFinalize(batch: BatchRef) => Promise<PreparedFinalize>`

Builds the settlement of a dispatched batch, with its publicly decrypted amount. Anyone may send it. It can cancel the batch instead: when the batch's total is zero, when the vault gives the batch's funds back, or when those funds have not gone to the vault by `cancelsAt`.

When the vault settles asynchronously, the first settlement places the vault's request and leaves the batch dispatched. Send another one once `asyncRequest.releasesAt` has passed.

```ts
const { call } = await vaults.prepareFinalize(batchRef);
```

**Throws:**

- [`VaultBatchNotDispatchedError`](errors.md#vaultbatchnotdispatchederror) when the batch is not dispatched. The error carries the batch's `state`.
- [`ChainMismatchError`](errors.md#chainmismatcherror) when a wallet is connected and the provider is not on the batch's chain.
- [`ConfigurationError`](errors.md#configurationerror) when the provider is not on the batch's chain with no wallet connected, or the batcher reports an unknown batch state.
- [`DecryptionFailedError`](errors.md#decryptionfailederror) when the public decryption returns no value.

## Send methods

Each send method prepares the same calls as its `prepare*` counterpart, signs them with the SDK's signer, and waits for each receipt. Every send method throws:

- [`SignerNotConfiguredError`](errors.md#signernotconfigurederror) when the SDK has no signer.
- [`ChainMismatchError`](errors.md#chainmismatcherror) when the wallet is not on the target's or batch's chain.
- [`SigningRejectedError`](errors.md#signingrejectederror) when the user rejects a transaction in the wallet.
- [`TransactionRevertedError`](errors.md#transactionrevertederror) when a transaction reverts or fails to send.
- [`TransactionOutcomeUnknownError`](errors.md#transactionoutcomeunknownerror) when a transaction was sent but its receipt could not be read.

`deposit`, `redeem`, `quit`, and `claim` (when `account` is not passed) also throw [`WalletAccountChangedError`](errors.md#walletaccountchangederror) when the wallet switches to another account after the checks ran.

### deposit

`deposit(target, input, options?) => Promise<JoinOutcome>`

Deposits with the signer's account. `input` is [`JoinInput`](#joininput) without `account`. A group join uses the router route. A vault on its own is joined directly.

| Option             | Type                    | Description                                                                                         |
| ------------------ | ----------------------- | --------------------------------------------------------------------------------------------------- |
| `skipBalanceCheck` | `boolean`               | Skips the balance check. Default `false`.                                                           |
| `onJoinSubmitted`  | `(txHash: Hex) => void` | Called once the wallet has sent the join, before the receipt. If it throws, the SDK logs a warning. |

```ts
const { batches } = await vaults.deposit(STABLE, { vaultId: "beta", amount: 1_000_000n });
```

**Throws:** as [`prepareDeposit`](#preparedeposit), and `VaultJoinUnconfirmedError` when the join was mined but the SDK could not match a `Joined` event to every leg.

### redeem

`redeem(target, input, options?) => Promise<JoinOutcome>`

Redeems shares with the signer's account. Same input and options as [`deposit`](#deposit). In a group, it first sends each missing operator approval, one transaction each.

```ts
const { batches } = await vaults.redeem(STABLE, { vaultId: "beta", amount: 500n });
```

**Throws:** as [`prepareRedeem`](#prepareredeem), and `VaultJoinUnconfirmedError`.

### claim

`claim(batch: BatchRef, account?: Address) => Promise<TransactionResult>`

Claims a finalized batch for `account`. `account` defaults to the signer.

```ts
await vaults.claim(batchRef, "0xUser");
```

### quit

`quit(batch: BatchRef) => Promise<TransactionResult>`

Takes the signer's deposit back from a pending or canceled batch. The signer must be the depositor.

```ts
await vaults.quit(batchRef);
```

### dispatch

`dispatch(batcher: BatcherRef) => Promise<TransactionResult>`

Dispatches the batcher's open batch.

```ts
await vaults.dispatch({ chainId: 1, batcher: "0xBetaDeposit" });
```

### finalize

`finalize(batch: BatchRef) => Promise<TransactionResult>`

Settles a dispatched batch, or cancels it. [`prepareFinalize`](#preparefinalize) says when it cancels, and when a batch needs more than one call.

```ts
await vaults.finalize(batchRef);
```

**Throws:** as [`prepareFinalize`](#preparefinalize).

## Reads

Reads go to the target's or batch's chain, whatever chain the wallet is on. This needs a provider that can read another chain, such as `WagmiProvider`. `ViemProvider` and `EthersProvider` are bound to one chain and throw `ConfigurationError` for another.

### readBatch

`readBatch(batch, account?) => Promise<Batch>`

Reads one batch and the actions that can be sent for it now. Pass `account` to read its deposit and to list `claim` and `quit`.

```ts
const batch = await vaults.readBatch(batchRef, "0xUser");
if (batch.actions.includes("claim")) {
  await vaults.claim(batchRef, "0xUser");
}
```

### readOpenBatches

`readOpenBatches(target, direction) => Promise<OpenBatch[]>`

Reads, for every vault of the target in group order, the open batch a join reaches now. When no batcher of a vault is open, it returns a paused batcher's batch with `paused: true`. A group member whose batchers are all closed is left out.

```ts
const open = await vaults.readOpenBatches(STABLE, "deposit");
```

**Throws:**

- [`ConfigurationError`](errors.md#configurationerror) when a vault lists no batcher, or a batcher address or `lastBatchId` is invalid.
- [`VaultBatcherPausedError`](errors.md#vaultbatcherpausederror) when every batcher of a vault on its own, or of every vault of a group, is closed.
- [`VaultBatcherReadFailedError`](errors.md#vaultbatcherreadfailederror) when a batcher of a vault cannot be read.

## Types

### JoinInput

| Field     | Type      | Description                                                                 |
| --------- | --------- | --------------------------------------------------------------------------- |
| `vaultId` | `string`  | Group joins only (`GroupJoinInput`): the vault that gets the amount.        |
| `account` | `Address` | The account that will send the calls.                                       |
| `amount`  | `bigint`  | Plaintext, in base units: the asset for a deposit, shares for a redemption. |

### JoinOptions

| Field              | Type                   | Default    | Description                                                                               |
| ------------------ | ---------------------- | ---------- | ----------------------------------------------------------------------------------------- |
| `route`            | `"router" \| "direct"` | `"router"` | Group joins only (`GroupJoinOptions`). See [How a join is routed](#how-a-join-is-routed). |
| `skipBalanceCheck` | `boolean`              | `false`    | Skips the balance check.                                                                  |

### PreparedJoin

Plain data. Its bigints need a replacer to go through `JSON.stringify`. It holds the chosen vault and the amount in cleartext.

| Field       | Type                    | Description                                                                              |
| ----------- | ----------------------- | ---------------------------------------------------------------------------------------- |
| `direction` | `"deposit" \| "redeem"` |                                                                                          |
| `chainId`   | `number`                | The chain to send the calls on.                                                          |
| `groupId`   | `string \| undefined`   | The group joined, or `undefined` for a vault on its own.                                 |
| `vaultId`   | `string`                | The vault that gets the amount.                                                          |
| `account`   | `Address`               | The account that must send the calls.                                                    |
| `amount`    | `bigint`                | In the asset for a deposit, in shares for a redemption.                                  |
| `route`     | `"direct" \| "router"`  |                                                                                          |
| `legs`      | `VaultLeg[]`            | Every vault joined, in group order, the zero legs included. A vault left out has no leg. |
| `calls`     | `VaultCall[]`           | Every call in send order: the missing operator approvals, then the joins.                |

A `VaultLeg` is `{ vaultId, batcher, token, amount }`: the batcher the leg joins, the token it spends, and its amount, zero for every leg but the chosen one.

### VaultCall

A `Call` (`{ to, data, value: 0n }`) tagged with its `kind`:

| `kind`               | Extra fields                   | Meaning                                                                                               |
| -------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `"operatorApproval"` | `vaultId`, `operator`, `until` | An ERC-7984 approval of `operator` (the router) on the token at `to`, until `until` in chain seconds. |
| `"join"`             | `leg`                          | A join. A router call carries the chosen vault's leg.                                                 |

### JoinOutcome

| Field      | Type                                 | Description                                                                                      |
| ---------- | ------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `batches`  | `(BatchRef & { vaultId: string })[]` | The batch each leg landed in, in group order. A vault left out has no entry: match by `vaultId`. |
| `txHashes` | `Hex[]`                              | Every transaction sent, approvals first.                                                         |

### BatchRef

`{ chainId: number; batcher: Address; batchId: bigint }`: one batch on one batcher. `BatcherRef` is the same without `batchId`.

### PreparedFinalize

A `BatchRef` plus `unwrapAmountCleartext` (the publicly decrypted amount), `decryptionProof`, and `call`, the `dispatchBatchCallback` call to send.

### Batch

A `BatchRef` plus the fields below. Times are in chain seconds. `Batch` is a union keyed on `state`: narrow on `state` before reading the fields only some states have.

| Field            | Type                                                     | Description                                                                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state`          | `"pending" \| "dispatched" \| "finalized" \| "canceled"` |                                                                                                                                                                                                                                  |
| `createdAt`      | `bigint`                                                 | When the batch opened.                                                                                                                                                                                                           |
| `dispatchableAt` | `bigint`                                                 | When anyone may dispatch it.                                                                                                                                                                                                     |
| `dispatchedAt`   | `bigint`                                                 | Not `pending`. When it was dispatched.                                                                                                                                                                                           |
| `cancelsAt`      | `bigint`                                                 | Not `pending`. The time from which finalizing cancels the batch if its funds have not gone to the vault yet. If they have, it can still settle.                                                                                  |
| `phase`          | `"processing" \| "cooldown"`                             | `dispatched` only. `"cooldown"` while `asyncRequest.releasesAt` is ahead, `"processing"` otherwise. Narrow on `phase === "cooldown"` to read `asyncRequest.releasesAt` as a `bigint`.                                            |
| `asyncRequest`   | `{ releasesAt: bigint \| null } \| null`                 | `dispatched` only. The request the vault holds for the batch when it settles asynchronously, such as an unstake in its cooldown. `releasesAt` is the earliest time the vault may settle it, or `null` when the vault gives none. |
| `exchangeRate`   | `{ rate: bigint; decimals: number }`                     | `finalized` only. A claim pays `deposit * rate / 10 ** decimals`, rounded down.                                                                                                                                                  |
| `paused`         | `boolean`                                                | Whether the batcher is paused. A paused batcher takes no join and no dispatch.                                                                                                                                                   |
| `deposit`        | `EncryptedValue \| null`                                 | The account's encrypted deposit, or `null` when no account was given.                                                                                                                                                            |
| `actions`        | `("claim" \| "quit" \| "dispatch" \| "finalize")[]`      | What can be sent at `observedAt`.                                                                                                                                                                                                |
| `observedAt`     | `bigint`                                                 | The block timestamp of the read.                                                                                                                                                                                                 |
| `nextChangeAt`   | `bigint \| null`                                         | The next time the batch can change on its own: `dispatchableAt` while pending; `asyncRequest.releasesAt`, or `cancelsAt` without a request, while dispatched; otherwise `null`.                                                  |

When each action is listed:

| Action     | Listed when                                                                                                            |
| ---------- | ---------------------------------------------------------------------------------------------------------------------- |
| `claim`    | The account joined the batch, and the batch is finalized.                                                              |
| `quit`     | The account joined the batch, and the batch is pending or canceled.                                                    |
| `dispatch` | The batch is pending, the batcher is not paused, the previous batch is not in flight, and `dispatchableAt` has passed. |
| `finalize` | The batch is dispatched, and its `phase` is `"processing"`.                                                            |

`claim` and `quit` are listed without decrypting the deposit. A deposit that was paid out reads as an encrypted zero, so they stay listed after the payout. Sending them again moves nothing.

### OpenBatch

A `BatchRef` for the batch the next join lands in, plus:

| Field            | Type      | Description                                                      |
| ---------------- | --------- | ---------------------------------------------------------------- |
| `vaultId`        | `string`  |                                                                  |
| `dispatchableAt` | `bigint`  | When anyone may dispatch the batch, in chain seconds.            |
| `paused`         | `boolean` | Whether no batcher of the vault is open, so no join can be sent. |
| `observedAt`     | `bigint`  | The block timestamp of the read.                                 |

## TanStack Query

The `vaults` subpath exports framework-agnostic query and mutation options over the client. The [React hooks](../react/README.md) are built on them.

| Export                                                                                           | Wraps                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `batchQueryOptions(client, { batch?, account?, query? })`                                        | `readBatch`. Refetches when `nextChangeAt` passes, at least every hour, and polls while the batch waits for a keeper. Stops polling once the batch is finalized or canceled. Disabled until `batch` is set. |
| `openBatchesQueryOptions(client, { group \| vault, direction })`                                 | `readOpenBatches`. Refetches when a batch comes within a minute of its due time, and polls until a keeper dispatches it. Stops polling while every vault is paused.                                         |
| `depositMutationOptions(client)`, `redeemMutationOptions(client)`                                | `deposit`, `redeem`. Variables are `{ group, vaultId }` or `{ vault }`, plus `amount` and the send options.                                                                                                 |
| `claimMutationOptions(client)`, `quitMutationOptions(client)`, `finalizeMutationOptions(client)` | `claim`, `quit`, `finalize`. Variables are a `BatchRef`, plus an optional `account` for a claim.                                                                                                            |
| `dispatchMutationOptions(client)`                                                                | `dispatch`. Variables are a `BatcherRef`.                                                                                                                                                                   |

The mutation options invalidate nothing. Call `invalidateAfterVaultAction(queryClient)` when a mutation settles, as the React hooks do, or after you send prepared calls yourself. It invalidates every vault read and every confidential balance. For the keys, see [`vaultQueryKeys`](../react/query-keys.md#vaultquerykeys).

## Related

- [Vaults overview](../../guides/vaults/overview.md)
- [Vault deposits and redemptions](../../guides/vaults/deposits.md)
- [Errors](errors.md#vaultbatcherpausederror): the vault errors
