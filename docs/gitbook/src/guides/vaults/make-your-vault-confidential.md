---
title: Make your vault confidential
description: What a vault team deploys and runs so its users can deposit into and redeem from its ERC-4626 vault with confidential amounts. Wrappers, batchers, the router, a keeper, and the app.
---

# Make your vault confidential

This guide is for a team that runs an ERC-4626 vault and wants its users to deposit and redeem without showing their amounts. You deploy the contracts and run the keeper yourself. The SDK encrypts amounts in your users' browsers and gives your app the deposit and redeem flows, and the Zama Protocol verifies those encrypted inputs and decrypts batch totals.

It assumes the ideas in the [Vaults overview](README.md): batches, keepers, groups and the router.

## What you deploy and run

| Piece                                                 | What it does                                                                          | What you do                                       |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------- |
| [Confidential asset](#1-pick-the-confidential-asset)  | The ERC-7984 token users deposit, such as cUSDC.                                      | Reuse the one the registry lists. Deploy nothing. |
| [Confidential share](#2-wrap-your-share-token)        | An ERC-7984 wrapper over your vault's share token. Users hold it, and redeem with it. | Deploy one.                                       |
| [Deposit and redeem batchers](#3-deploy-the-batchers) | Collect encrypted amounts into a batch and send only the batch total to your vault.   | Deploy one of each, and own them.                 |
| [Vault router](#4-use-the-vault-router)               | Splits one join across the vaults of a group.                                         | Reuse the chain's router. Deploy nothing.         |
| [Keeper](#5-run-a-keeper)                             | Dispatches, settles and claims batches.                                               | Run one, or let users send each step themselves.  |
| [App](#6-connect-your-app)                            | Encrypts amounts, joins batches and follows them.                                     | Use the SDK's vault client.                       |

Encryption and decryption go through a Relayer. On mainnet, Zama's hosted Relayer needs an [API key](../relayer-api-keys.md): your keeper uses it directly, and your app reaches the Relayer through a backend proxy that adds the key, so the key never reaches the browser (see [Authentication](../authentication.md)). You can also self-host a Relayer. On Sepolia, the Relayer needs no key.

## Before you start: check your vault

Your vault sees three accounts, never your users:

- The **deposit batcher** deposits each batch's total and receives the shares.
- The **share wrapper** holds those shares while users hold the confidential share.
- The **redeem batcher** receives shares from the wrapper and redeems each batch's total.

Check these four points before you deploy anything.

**Does the vault settle in the same call?** A standard route calls the vault's ERC-4626 `deposit` and `redeem` and expects the shares, or the assets, back in that call. A vault that settles later, such as one with ERC-7540-style `requestDeposit` and `requestRedeem` settled at the end of an epoch, needs a route that takes several steps, and you write and audit that route yourself. See [Vaults that settle later](#vaults-that-settle-later).

**Can those three accounts deposit and hold shares?** If your vault allowlists depositors or share holders, allow the deposit batcher, the redeem batcher and the share wrapper. A user who unshields the confidential share receives plain shares from the wrapper, so a share-holder allowlist also blocks that user's unshield.

**Is the vault seeded?** Deposit at least one whole unit of the asset into the vault before its batchers go live. A donation to an empty ERC-4626 vault can price its shares so high that a batch's exchange rate rounds to almost nothing: every batch then refunds, or settles with claims that round down to zero.

**How many decimals does the share token have?** Confidential balances are `uint64`, and OpenZeppelin's wrapper caps them at 6 decimals. A wrapper over an 18-decimal share token uses 6 decimals and a rate of 10^12: each confidential unit stands for 10^12 share units.

## Steps

### 1. Pick the confidential asset

Users deposit the confidential version of your vault's asset. Reuse the wrapper the chain's wrappers registry lists for it instead of deploying your own:

- A group deposit pushes the asset to the router, which accepts only registry-listed tokens. See [Use the vault router](#4-use-the-vault-router).
- Every vault on that asset uses the same confidential token, so your users' balances and transfers look like those of any other holder.

Look up the wrapper with the SDK's registry:

```ts
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";

const result = await sdk.registry.getConfidentialToken(USDC);
if (result === null || !result.isValid) {
  throw new Error("The registry lists no confidential wrapper for this asset");
}
const confidentialAsset = result.confidentialTokenAddress;
```

If the registry lists no wrapper for your asset, group deposits cannot use it. A wrapper joins the registry only by a Zama Protocol governance decision, and no listing is guaranteed.

### 2. Wrap your share token

Deploy an ERC-7984 wrapper over your vault's share token. This is the confidential share: the deposit batcher pays it out, and users redeem with it. Start from the [ERC-20 to wrapped ERC-7984 example](https://docs.zama.org/protocol/examples/openzeppelin-confidential-contracts/erc7984/erc7984erc20wrappermock): it inherits OpenZeppelin's [`ERC7984ERC20Wrapper`](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts/blob/v0.5.3/contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol), which is abstract, together with `ZamaEthereumConfig`, and takes the share token, a name, a symbol and a URI. Pin OpenZeppelin Confidential Contracts v0.5.3, the version the [build-your-own path](#build-your-own-batchers) uses. A different wrapper must keep this behavior:

- It reports `IERC7984ERC20Wrapper` through ERC-165. [`BatcherConfidential`](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts/blob/v0.5.3/contracts/finance/BatcherConfidential.sol) reverts at deployment when either of its tokens does not.
- It exposes `unwrapRequester(bytes32)`. Newer batchers check this at deployment, and before they settle a batch.
- A transfer moves the whole amount or nothing. Do not add extensions that freeze balances or call hooks on transfer: the router refunds what a join does not use, and a transfer that silently moves zero leaves that refund in the router.

For an ERC-7575 vault, whose shares live in a separate `share()` token, wrap that token, not the vault. The batchers listed on the addresses page require the share wrapper to wrap the vault itself, so such a vault needs [its own batchers](#build-your-own-batchers).

The share wrapper does not need to be in the registry. A group redemption goes through the router's pull path, which works for any wrapper, and a single vault's redemption goes straight to its redeem batcher.

### 3. Deploy the batchers

A vault has two batchers. The **deposit batcher** takes the confidential asset and pays out the confidential share. The **redeem batcher** does the reverse.

How you get them depends on your vault:

- **Your vault settles in the same call** (ERC-4626 `deposit` and `redeem` return the shares or the assets): you can [deploy from a verified batcher](#deploy-from-a-verified-batcher): compile and deploy your own copy of a batcher Zama deployed. This does not work for an ERC-7575 vault whose shares live in a separate `share()` token: the listed batchers require the share wrapper to wrap the vault itself.
- **Your vault settles later**, or needs any other route: [build your own batchers](#build-your-own-batchers) on OpenZeppelin's [`BatcherConfidential`](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts/blob/v0.5.3/contracts/finance/BatcherConfidential.sol).

{% hint style="warning" %}
Zama does not publish a batcher package for others to deploy, and does not operate, monitor or support batchers that others deploy. The verified source of Zama's batchers is public under its license (BSD-3-Clause-Clear) and is provided as is, without warranty of any kind. Nothing about Zama's own deployments, including any review of them, applies to yours. Zama does not recommend any deployed version. A batcher cannot be upgraded, so a fix in a later version never reaches a batcher already deployed. You are responsible for reviewing, testing and auditing every contract you deploy, and for operating it.
{% endhint %}

You own the batchers you deploy. Keep the owner's powers small: changing the timing for batches opened later, and pausing.

{% hint style="info" %}
A batch decrypts only its total, and who joined each batch is public. When a batch has a single depositor, the total is that depositor's amount. Pick a minimum batch age long enough for several users to join each batch.
{% endhint %}

#### Deploy from a verified batcher

Zama's deposit and redeem batchers are verified on [Sourcify](https://sourcify.dev): their bytecode matches the published source and compiler settings, so anyone can read and rebuild them. To deploy your own copies:

1. **Pick a deployed pair.** Take the deposit batcher and the redeem batcher of one vault from the Ethereum mainnet section of the [Confidential Vault addresses](https://docs.zama.org/protocol/confidential-vault/reference/addresses), and open their verified source. The Sepolia section lists an older version, so deploy the mainnet version on Sepolia too.
2. **Read that version's source.** Several versions are deployed, and they differ in ways that matter to you:

   | Check in the source                                  | Why it matters                                                                                                                                                                                                                                                                                                      |
   | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | The constructor's arguments                          | Some deposit batchers take a seventh argument, `maxSlippageBps`. Deploy with exactly the arguments your version declares.                                                                                                                                                                                           |
   | Whether `dispatchBatch` waits for the previous batch | Some versions let anyone dispatch a batch while the previous one is still dispatched. The SDK waits for the previous batch, but it cannot stop someone else from dispatching early.                                                                                                                                 |
   | Whether it has `closed()`                            | Without it, a batcher cannot close on chain. To replace it, list it as `{ address, lastBatchId }` next to its successor, so joins move to the successor after that batch (see [Several batchers](advanced.md#several-batchers)). Do not pause it to retire it: some versions cancel a dispatched batch when paused. |
   | What a paused batcher does with a dispatched batch   | Some versions cancel the batch, others wait until its deadline.                                                                                                                                                                                                                                                     |

3. **Compile with the verified settings.** The verification lists the compiler version, the optimizer and EVM settings, and the version of every dependency. Compile the same sources with the same settings.
4. **Deploy each batcher** with the arguments its version declares. Most take these:

   | Argument            | Deposit batcher                                                                                                                                 | Redeem batcher                                                 |
   | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
   | `fromToken_`        | The confidential asset from [step 1](#1-pick-the-confidential-asset)                                                                            | The confidential share from [step 2](#2-wrap-your-share-token) |
   | `toToken_`          | The confidential share                                                                                                                          | The confidential asset                                         |
   | `vault_`            | Your ERC-4626 vault                                                                                                                             | Your ERC-4626 vault                                            |
   | `owner_`            | The account that may change the timing, pause and, depending on the version, set the slippage limit or schedule the last batch. Use a multisig. | The same                                                       |
   | `minBatchAge_`      | Seconds a batch stays open before it can be dispatched                                                                                          | The same                                                       |
   | `callbackDeadline_` | Seconds after dispatch before a batch can be canceled                                                                                           | The same                                                       |
   | `maxSlippageBps_`   | Only in versions that declare it. Read its meaning and units in that version's source.                                                          | Not taken                                                      |

   The constructor caps `minBatchAge_` and `callbackDeadline_`; read the limits in your version's source. Check the token arguments before you deploy: the confidential share must wrap the vault's share token, and the confidential asset must wrap the vault's asset. Some versions check both at deployment, and the newest checks only the share side, so check the asset side yourself.

5. **Verify your deployments**, for example on Sourcify, so your users can read what they deposit into.

Then test the whole set on Sepolia, as [Test on Sepolia first](#test-on-sepolia-first) describes.

#### Build your own batchers

Build both on OpenZeppelin's [`BatcherConfidential`](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts/blob/v0.5.3/contracts/finance/BatcherConfidential.sol) from OpenZeppelin Confidential Contracts v0.5.3. It holds the encrypted deposits, accepts them through `confidentialTransferAndCall`, and implements `quit`, `claim`, `dispatchBatch` and `dispatchBatchCallback`. You implement two functions:

- `_executeRoute(batchId, amount)`: called by `dispatchBatchCallback` once the batch total is decrypted and unwrapped. The deposit batcher deposits `amount * fromToken().rate()` of the asset into your vault. The redeem batcher redeems that many shares. It returns `Complete` once the output is in the batcher, `Partial` to wait for a later callback, or `Cancel` to refund the batch. A batch whose total is zero cancels without calling it.
- `routeDescription()`: a human-readable description of the route.

{% hint style="warning" %}
Pin v0.5.3. The SDK calls its `quit(batchId)`, and OpenZeppelin's main branch changes `quit` to take a recipient.
{% endhint %}

##### What to add to the base contract

`BatcherConfidential` lets anyone dispatch a batch at any time, and has no pause and no deadline. Add these behaviors:

- **A minimum age.** `dispatchBatch` reverts until the batch is older than its minimum age. Without it, anyone can dispatch a batch right after its first join, and a batch with one depositor reveals that depositor's amount.
- **One batch in flight.** `dispatchBatch` reverts while the previous batch is still dispatched. The SDK also waits for the previous batch before it dispatches, and this check keeps others from dispatching early.
- **A callback deadline.** The first callback after a batch's deadline cancels it, so depositors can take their money back. A route that has already placed a request with the vault ignores the deadline and waits for the vault instead.
- **A pause.** A paused batcher rejects joins and dispatches. Its callbacks wait without calling the vault until the deadline, and `claim`, `quit` and `recover` keep working, so users can always get their money out.

The SDK reads these functions to route joins and show each batch's progress. Add them with these exact signatures:

| Function                                                                       | Used by                                                                                                       |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `join(address beneficiary, externalEuint64 encryptedAmount, bytes inputProof)` | The router, for group joins. An empty `inputProof` takes an amount already allowed to the caller.             |
| `batchCreatedAt(batchId)`, `batchMinBatchAge(batchId)`                         | The SDK, to know when a batch can be dispatched. Pin the minimum age to each batch when it opens.             |
| `batchDispatchedAt(batchId)`, `batchCallbackDeadline(batchId)`                 | The SDK, to know when a dispatched batch cancels. Pin the deadline to each batch when it opens.               |
| `paused()`                                                                     | The SDK, to skip a paused batcher.                                                                            |
| `closed()`                                                                     | The SDK, to skip a batcher that takes no more batches. Optional: the SDK treats a revert as "not closed".     |
| `recover(batchId, account)`                                                    | Your keeper, to refund a depositor of a canceled batch. Anyone may send it, and the refund goes to `account`. |

The SDK also uses `currentBatchId`, `batchState`, `deposits`, `exchangeRate`, `exchangeRateDecimals`, `fromToken`, `unwrapRequestId` and the `Joined` event, which the base contract already has.

If you add `closed()`, let the owner schedule the last batch after which it returns true.

##### Vaults that settle later

A route for a vault that settles later is your own code: a standard route does not handle it, so have it audited. Each `dispatchBatchCallback` runs `_executeRoute` once. While it returns `Partial`, the batch stays dispatched, and the same callback can be sent again. The route uses this:

1. On the first callback, it places the request with the vault, such as `requestDeposit` or `requestRedeem`, and returns `Partial`.
2. On later callbacks, it returns `Partial` while the request is pending.
3. Once the vault has settled, it collects the output and returns `Complete`. If the vault gave the input back, it returns `Cancel`.

Before the step that returns `Complete`, the route must not change the batcher's balance of the output token: the base contract reverts the callback if it does. Decide as well what happens to a request the vault fills only in part. The base contract settles whole batches, so the route waits, takes the request back, or cancels.

With one batch in flight, a vault whose redemption takes several days settles one redeem batch per redemption period. Run [several redeem batchers](advanced.md#several-batchers) with staggered batches to keep a batch leaving every day.

Your keeper sends the callback again until the batch settles. See [Run a keeper](#5-run-a-keeper).

#### Test on Sepolia first

Whichever path you took, deploy the whole set on Sepolia and run every path before mainnet: a deposit and a redemption through the router, a quit from a pending batch, a batch that cancels at its deadline, and a pause.

### 4. Use the vault router

Ethereum and Sepolia each have one vault router, with no owner and no settings. The SDK uses it for group joins, and reads its address from the [chain preset](../../reference/sdk/network-presets.md)'s `vaultRouterAddress`. Your vaults use it as they are: there is nothing to deploy or register.

- **Group deposits** push the confidential asset to the router, which splits it into the legs. The router accepts only tokens the chain's wrappers registry lists, which is why you [reuse the listed asset](#1-pick-the-confidential-asset).
- **Group redemptions** let the router pull each vault's confidential share under an operator approval. This works for any wrapper.

A vault on its own skips the router: its joins go straight to its batchers.

To hide which of your vaults a user chose, put vaults that take the same asset in one [group](README.md#a-group-hides-which-vault-you-chose). A group can also include vaults run by other teams on the same asset. Agree on the group with them, since every app must join the same vaults in the same order. Include only batchers whose code you have reviewed: each one receives a leg of every join.

### 5. Run a keeper

Every step that moves a batch forward (dispatch, callback, claim and refund) is permissionless, so a keeper is not required: users can send each step for their own batches from your app. In practice users expect to deposit and come back to their shares, so run a keeper.

Each round, for each batcher, the keeper does this:

| Batch state                     | Call                                                                     | Notes                                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `pending`, past its minimum age | `dispatchBatch()`                                                        | Reverts while the batcher is paused. Depending on the version, also while it is closed or the previous batch is still dispatched. |
| `dispatched`                    | `dispatchBatchCallback(batchId, unwrapAmountCleartext, decryptionProof)` | The decrypted total and its proof come from the Zama Protocol. Simulate it first.                                                 |
| `finalized`                     | `claim(batchId, account)` for each depositor                             | The shares, or the assets, always go to `account`.                                                                                |
| `canceled`                      | `recover(batchId, account)` for each depositor                           | The deposit always goes back to `account`.                                                                                        |

The depositors of a batch are the `account` of its `Joined(batchId, account, amount)` events. An account that quit and did not join again gets nothing from a claim or a refund. A batch canceled on a zero total needs no refunds.

The SDK's vault client covers everything except reading the depositors and sending `recover`. This keeper round uses it with a [Node.js setup](../node-js-backend.md), where `sdk` signs with the keeper's wallet, and viem clients for the same account:

```ts
import { parseAbi, parseAbiItem, type Address } from "viem";
import { createVaultClient, type BatchRef } from "@zama-fhe/sdk/vaults";

const vaults = createVaultClient(sdk);

const recoverAbi = parseAbi([
  "function recover(uint256 batchId, address account) returns (bytes32)",
]);
const joinedEvent = parseAbiItem(
  "event Joined(uint256 indexed batchId, address indexed account, bytes32 amount)",
);

async function depositorsOf(batch: BatchRef): Promise<Address[]> {
  const logs = await publicClient.getLogs({
    address: batch.batcher,
    event: joinedEvent,
    args: { batchId: batch.batchId },
    fromBlock: batcherDeployBlock,
  });
  return [...new Set(logs.map((log) => log.args.account!))];
}

async function advance(batch: BatchRef): Promise<void> {
  const read = await vaults.readBatch(batch);
  if (read.actions.includes("dispatch")) {
    // Leave an empty batch open: dispatching it only pays for a canceled batch.
    if ((await depositorsOf(batch)).length === 0) return;
    await vaults.dispatch({ chainId: batch.chainId, batcher: batch.batcher });
  } else if (read.actions.includes("finalize")) {
    // `vaults.finalize(batch)` sends the same call. Preparing it lets the keeper simulate first.
    const { call } = await vaults.prepareFinalize(batch);
    await publicClient.call({ account: keeperAccount, ...call });
    await walletClient.sendTransaction({ account: keeperAccount, ...call });
  } else if (read.state === "finalized") {
    for (const account of await depositorsOf(batch)) {
      await vaults.claim(batch, account);
    }
  } else if (read.state === "canceled") {
    for (const account of await depositorsOf(batch)) {
      await walletClient.writeContract({
        account: keeperAccount,
        address: batch.batcher,
        abi: recoverAbi,
        functionName: "recover",
        args: [batch.batchId, account],
      });
    }
  }
}
```

`sdk`, `publicClient`, `walletClient`, `keeperAccount` and `batcherDeployBlock` stand in for your own setup. Call `advance` on a schedule for the current batch of each batcher that still takes joins (not closed on chain, and not past the `lastBatchId` you set for it), and for every batch not yet claimed or refunded. Catch errors per batch, so one batch does not stop the round: a dispatched batch's decryption may not be ready yet, and a callback that fails its simulation is retried next round. Keep track of which accounts you have already claimed or refunded: a second call pays nothing and only costs gas. On an RPC that limits the block range of `getLogs`, read the events in pages or from an indexer.

For a vault that settles in the same call, a callback that succeeds in simulation finalizes or cancels the batch. If your vault can refuse a deposit, for example at a cap, or lacks idle assets for a redemption, the callback reverts and the batch stays dispatched until the first callback after its deadline cancels it.

For a [vault that settles later](#vaults-that-settle-later), the callback also succeeds while the route only waits, so a plain simulation cannot tell progress from waiting. Either send it on a slower schedule, or simulate the callback followed by a `batchState(batchId)` read with `eth_simulateV1` (viem's `simulateCalls`), and send only when the state changes.

The keeper's account needs gas on the vault's chain. On mainnet it also needs the Relayer API key, since every dispatched batch needs a public decryption.

### 6. Connect your app

Describe each vault with its batcher addresses and use the vault client. Continue with [Vault deposits and redemptions](deposits.md):

```ts
import { defineVault } from "@zama-fhe/sdk/vaults";

export const MY_VAULT = defineVault({
  id: "my-vault",
  chainId: 1,
  batchers: { deposit: "0xMyDepositBatcher", redeem: "0xMyRedeemBatcher" },
});
```

A vault on its own shows which vault a user joined. Each user's amount is still hidden among the other deposits in the same batch. To hide which vault was chosen too, put vaults on the same asset in a group with `defineVaultGroup`: from two vaults up to `MAX_GROUP_VAULTS`. Follow the [privacy rules](README.md#a-group-hides-which-vault-you-chose). Only grow a group: add a new vault at the end, never remove or move one, and start a new group once it is full.

To change a batcher later, deploy a new one and list both. See [Several batchers](advanced.md#several-batchers).

## Next steps

- [Vault deposits and redemptions](deposits.md): deposit, follow the batches and claim from your app.
- [Building a vault UI](building-a-ui.md): what to show in each batch state.
- [`VaultClient`](../../reference/sdk/VaultClient.md): the API reference.
- [Relayer API keys](../relayer-api-keys.md): access to the Zama Protocol on mainnet.
- [Confidential Vault documentation](https://docs.zama.org/protocol/confidential-vault): the batchers and the router Zama runs.
