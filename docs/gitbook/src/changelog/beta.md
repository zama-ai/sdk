---
title: Beta
description: Unreleased changes on the prerelease (beta) line, not yet in a stable release.
---

# Beta

{% hint style="warning" %}
**Unreleased.** The changes on this page are on the prerelease (`beta`) line and are **not yet available in a stable release**. They ship with the next stable release, at which point this page is retitled to that version and folded into the version list above. Treat everything here as a preview: details may still change before release.
{% endhint %}

## Signers

**`EthersSigner` signs and sends as the account it reports.** With `{ ethereum }`, `signTypedData` and `writeContract` use the account in `walletAccount`, not the wallet's first account. If the wallet switched before the SDK heard about it and no longer gives access to that account, they throw a `WalletAccountChangedError` instead of acting for the new account. If no account is connected, they throw a `WalletNotConnectedError` and no longer ask the wallet to connect, as `ViemSigner` does. See [EthersSigner](../reference/sdk/EthersSigner.md#ethereum).

## Wrappers registry

**The default token lists are served from `https://registry.zama.org`.** If your app sets a Content Security Policy, allow it in `connect-src` in place of `https://raw.githubusercontent.com`. The Polygon preset no longer sets `tokenListUrl`, because no list is published for Polygon; `listPairs` reads its pairs on-chain. See [WrappersRegistry](../reference/sdk/WrappersRegistry.md#listpairs).

## Vaults

**A batch says when its vault can pay out.** When a vault settles asynchronously, such as an unstake with a cooldown, a dispatched batch now has `asyncRequest`, with `releasesAt`, the earliest time the vault may settle it. Until then, its `phase` is `"cooldown"` instead of `"processing"`, `actions` no longer lists `finalize`, and `useBatch` stops polling every 15 seconds. Past `cancelsAt`, `finalize` can still settle a batch whose funds have gone to the vault, so do not label the button as a cancel. See [`Batch`](../reference/sdk/VaultClient.md#batch).

## Staking

**Stake a confidential token with its own API.** `@zama-fhe/sdk/staking` and `@zama-fhe/react-sdk/staking` stake into a pool and unstake from it, and report each batch as `queued`, `processing`, `cooldown`, `ready` or `canceled`. See the [Staking overview](../guides/staking/overview.md).
