---
title: Stake and unstake
description: Define a staking pool, stake or unstake a confidential token with the Zama SDK, and follow each batch through its cooldown to the payout.
---

# Stake and unstake

{% hint style="info" %}
Available in the Core SDK and React SDK.
{% endhint %}

This guide takes a stake from the form to the payout. It assumes the ideas in the [Staking overview](overview.md): pools, batches and the cooldown.

## Steps

### 1. Define a pool

The SDK ships no pool, so use the batcher addresses of the pools you offer. A pool can have several unstake batchers, so that a batch can leave while an earlier one is in its cooldown. List them all:

```ts
// pools.ts
import { defineStakingPool } from "@zama-fhe/sdk/staking";

export const ALPHA = defineStakingPool({
  id: "alpha",
  chainId: 1,
  batchers: { stake: "0xAlphaStake", unstake: ["0xAlphaUnstakeA", "0xAlphaUnstakeB"] },
});

export const BETA = defineStakingPool({
  id: "beta",
  chainId: 1,
  batchers: { stake: "0xBetaStake", unstake: "0xBetaUnstake" },
});
```

An unstake joins the open batch that is dispatched next. Never remove a batcher from a list. See [Several batchers](../vaults/advanced.md#several-batchers) for how a batch is chosen and how to replace a batcher.

### 2. Stake

`sdk` is the `ZamaSDK` from [Configuration](../configuration.md#4-create-the-config). The React hooks take it from the provider.

{% tabs %}
{% tab title="Core SDK" %}

```ts
import { createStakingClient } from "@zama-fhe/sdk/staking";
import { ALPHA } from "./pools";

const staking = createStakingClient(sdk);

const { batches } = await staking.stake(ALPHA, { amount: 1_000_000n });
await saveBatches(batches);
```

{% endtab %}
{% tab title="React SDK" %}

```tsx
import { matchZamaError } from "@zama-fhe/sdk";
import { useStake } from "@zama-fhe/react-sdk/staking";
import { ALPHA } from "./pools";

function StakeButton() {
  const stake = useStake({
    onSuccess: ({ batches }) => saveBatches(batches),
    // VAULT_JOIN_UNCONFIRMED: the stake was mined, so a retry would stake twice.
    onError: (error) =>
      matchZamaError(error, { VAULT_JOIN_UNCONFIRMED: (e) => showUnconfirmedStake(e.txHash) }),
  });

  return (
    <button
      disabled={stake.isPending}
      onClick={() => stake.mutate({ pool: ALPHA, amount: 1_000_000n })}
    >
      {stake.isPending ? "Staking..." : "Stake"}
    </button>
  );
}
```

{% endtab %}
{% endtabs %}

The amount is in the token's base units: `1_000_000n` is 1 token when the token has 6 decimals. Before sending, the SDK checks the confidential balance, because a confidential transfer above the balance moves zero instead of reverting.

Store the batches: without them, your app cannot read, claim or quit the stake. `batchId` is a `bigint`, so convert it before `JSON.stringify`. See [Store the batches](../vaults/deposits.md#4-store-the-batches) for a helper.

### 3. Follow the batch

`batchRef` is one of the batches you stored. `readBatch` returns its `status` and the `actions` you can send now. Pass the account to list `claim` and `quit`. Each status has only the fields that apply to it:

{% tabs %}
{% tab title="Core SDK" %}

```ts
const batch = await staking.readBatch(batchRef, "0xUser");

if (batch.status === "cooldown") {
  showRelease(batch.releasesAt); // in chain seconds
}
```

{% endtab %}
{% tab title="React SDK" %}

```tsx
import { useStakingBatch } from "@zama-fhe/react-sdk/staking";

const { data: batch } = useStakingBatch(batchRef, { account: "0xUser" });
```

`useStakingBatch` refetches on its own until the batch is ready or canceled.

{% endtab %}
{% endtabs %}

### 4. Get the tokens

A keeper normally pays the staked token to the account. To claim a `ready` batch yourself, for example when the keeper is late:

{% tabs %}
{% tab title="Core SDK" %}

```ts
await staking.claim(batchRef, "0xUser");
```

{% endtab %}
{% tab title="React SDK" %}

```tsx
import { useClaim } from "@zama-fhe/react-sdk/staking";

const claim = useClaim();
claim.mutate({ ...batchRef, account: "0xUser" });
```

{% endtab %}
{% endtabs %}

The claim pays `amount * rate / 10 ** decimals`, rounded down, with `rate` and `decimals` from the batch's `exchangeRate`. To take the amount back while the batch is `queued` or `canceled`, use `quit`.

## Unstake

An unstake has the same steps. Its amount is in the staked token, and its payout is the original token:

{% tabs %}
{% tab title="Core SDK" %}

```ts
const { batches } = await staking.unstake(ALPHA, { amount: 500_000n });
```

{% endtab %}
{% tab title="React SDK" %}

```tsx
import { useUnstake } from "@zama-fhe/react-sdk/staking";

const unstake = useUnstake({ onSuccess: ({ batches }) => saveBatches(batches) });
unstake.mutate({ pool: ALPHA, amount: 500_000n });
```

{% endtab %}
{% endtabs %}

## Track rewards

Rewards raise the price of the staked token in steps, each time the pool collects them. The SDK has no method for the price, so read it from the pool's staking contract. The stake batcher's `vault()` returns its address:

```ts
import { parseAbi } from "viem";

// `publicClient` comes from the Configuration guide.

const abi = parseAbi([
  "function vault() view returns (address)",
  "function toToken() view returns (address)",
  "function convertToAssets(uint256 shares) view returns (uint256)",
]);
const ONE = 10n ** 18n;

const stakeBatcher = "0xAlphaStake";
const [stakingContract, stakedToken] = await Promise.all([
  publicClient.readContract({ address: stakeBatcher, abi, functionName: "vault" }),
  publicClient.readContract({ address: stakeBatcher, abi, functionName: "toToken" }),
]);
const price = await publicClient.readContract({
  address: stakingContract,
  abi,
  functionName: "convertToAssets",
  args: [ONE],
});

const balance = await sdk.createToken(stakedToken).balanceOf("0xUser");
const value = (balance * price) / ONE;
```

`balanceOf` decrypts as the SDK's signer. To read the balance of another account, use [`decryptBalanceAs`](../../reference/sdk/Token.md#decryptbalanceas), which needs a delegation from it.

`value` is in the base units of the token you stake. The math assumes that both confidential tokens have the same decimals, and that the staking contract has 18. Do not read the price with `previewRedeem`: it always reverts.

To book each reward, index the `RewardsCollected(uint256 assets)` event of the staking contract. `assets` is the total for the pool. The reward of one account is `(balance * (priceAt - priceBefore)) / ONE`, where `balance` is what the account held at that block, and `priceAt` and `priceBefore` are `convertToAssets(ONE)` at the block of the event and at the block before it.

An amount earns rewards from when its stake batch settles until a keeper places its unstake with the pool.

## Send through your own pipeline

An app that sends its own transactions, such as a custody service, uses the `prepare*` methods. `prepareStake` and `prepareUnstake` encrypt the amount and return plain `{ to, data, value }` calls:

```ts
const prepared = await staking.prepareStake(
  ALPHA,
  { account: "0xUser", amount: 1_000_000n },
  { skipBalanceCheck: true },
);
for (const call of prepared.calls) {
  await sendTransaction(call);
}
```

Send the calls from `account`: the encryption proof is bound to it. The balance check only works when `account` is the SDK's signer. When you skip it, check the balance yourself.

`prepareClaim`, `prepareQuit` and `prepareRecover` return one such call each. For a pool on its own, each step is one contract call:

| Step              | Method           | Contract         | Function                                                                                         | Selector     |
| ----------------- | ---------------- | ---------------- | ------------------------------------------------------------------------------------------------ | ------------ |
| Stake             | `prepareStake`   | The token        | `confidentialTransferAndCall(address to, bytes32 encryptedAmount, bytes inputProof, bytes data)` | `0xde642119` |
| Unstake           | `prepareUnstake` | The staked token | `confidentialTransferAndCall(address to, bytes32 encryptedAmount, bytes inputProof, bytes data)` | `0xde642119` |
| Claim             | `prepareClaim`   | The batcher      | `claim(uint256 batchId, address account)`                                                        | `0xddd5e1b2` |
| Quit              | `prepareQuit`    | The batcher      | `quit(uint256 batchId)`                                                                          | `0x344cbc68` |
| Refund an account | `prepareRecover` | The batcher      | `recover(uint256 batchId, address account)`                                                      | `0x4eea48e2` |

In a stake or unstake, `to` is the batcher and `data` is empty (`0x`). The cooldown needs no transaction from the user. The token also has a `confidentialTransferAndCall` overload without `inputProof`, which the SDK does not send.

Send a claim only for a `ready` batch, and a refund only for a `canceled` one. Anyone can send them, and the tokens always go to `account`. The batch's `actions` never list a refund. Only the depositor can send a quit.

To find the batch of a stake or unstake you sent yourself, read the `Joined(batchId, account, amount)` event that `prepared.legs[0].batcher` emits in the receipt. A group join has one event per leg. The batcher also emits `BatchDispatched(batchId)`, `BatchFinalized(batchId, exchangeRate)`, `BatchCanceled(batchId)`, `Claimed(batchId, account, amount)` and `Quit(batchId, account, amount)`. Each `amount` is encrypted.

## Hide the chosen pool

To keep the chosen pool out of the transaction, stake through a group. The chosen pool gets the amount, and every other pool of the group that takes joins gets an encrypted zero:

```ts
import { defineStakingPoolGroup } from "@zama-fhe/sdk/staking";
import { ALPHA, BETA } from "./pools";

export const POOLS = defineStakingPoolGroup({ id: "pools", pools: [ALPHA, BETA] });

await staking.stake(POOLS, { poolId: "beta", amount: 1_000_000n });
await staking.unstake(POOLS, { poolId: "beta", amount: 500_000n });
```

- All pools of a group must stake the same token. A group holds up to [`MAX_GROUP_VAULTS`](../../reference/sdk/VaultClient.md#max_group_vaults) pools.
- The batch totals are public. If nobody else joins a pool's batch, its total shows whether the user chose that pool, and the amount if they did.
- Each pool adds to the gas cost of a stake.
- The first unstake through a group asks for one operator approval per pool.
- Unstake through the group too. An unstake from the pool on its own shows which pool it was.
- To quit, quit the batch of every pool of the join.

A pool group follows the same rules as a vault group. Read [A group hides which vault you chose](../vaults/overview.md#a-group-hides-which-vault-you-chose) before you use one.

## Errors

Staking throws the vault errors, and their messages name a pool as a vault: for example, [`VaultBatcherPausedError`](../../reference/sdk/errors.md#vaultbatcherpausederror) when every batcher of the pool is paused or closed. The pool's `id` is in their `vaultId` field.

## Next steps

- [`StakingClient`](../../reference/sdk/StakingClient.md): every method and type
- [Staking hooks](../../reference/react/staking-hooks.md): the React API
