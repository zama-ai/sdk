---
title: Beta
description: Unreleased changes on the prerelease (beta) line, not yet in a stable release.
---

# Beta

{% hint style="warning" %}
**Unreleased.** The changes on this page are on the prerelease (`beta`) line and are **not yet available in a stable release**. They ship with the next stable release, at which point this page is retitled to that version and folded into the version list above. Treat everything here as a preview: details may still change before release.
{% endhint %}

## Decrypt cache

**Decrypted `euint8`, `euint16` and `euint32` values are now cached.** Before, every decrypt of one of these went to the relayer again and logged a `CachingService.set failed` warning. See [Persistent caching](../guides/encrypt-decrypt.md#persistent-caching).

## Transactions

`ViemProvider` and `WagmiProvider` now throw `TransactionRevertedError` when the wallet cancels a transaction or replaces it with other calldata, instead of reporting success for a call that never ran.
