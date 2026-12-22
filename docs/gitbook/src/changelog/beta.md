---
title: Beta
description: Unreleased changes on the prerelease (beta) line, not yet in a stable release.
---

# Beta

{% hint style="warning" %}
**Unreleased.** The changes on this page are on the prerelease (`beta`) line and are **not yet available in a stable release**. They ship with the next stable release, at which point this page is retitled to that version and folded into the version list above. Treat everything here as a preview: details may still change before release.
{% endhint %}

## Wrappers registry

**The default token lists are served from `https://registry.zama.org`.** If your app sets a Content Security Policy, allow it in `connect-src` in place of `https://raw.githubusercontent.com`. The Polygon preset no longer sets `tokenListUrl`, because no list is published for Polygon; `listPairs` reads its pairs on-chain. See [WrappersRegistry](../reference/sdk/WrappersRegistry.md#listpairs).

## Vaults

**A batch says when its vault can pay out.** When a vault settles asynchronously, such as an unstake with a cooldown, a dispatched batch now has `asyncRequest`, with `releasesAt`, the earliest time the vault may settle it. Until then, `actions` no longer lists `finalize`, and `useBatch` stops polling every 15 seconds. `cancelsAt` does not apply while `asyncRequest` is set, so check that before you label a button as a cancel. See [`Batch`](../reference/sdk/VaultClient.md#batch).
