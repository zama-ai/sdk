---
title: Beta
description: Unreleased changes on the prerelease (beta) line, not yet in a stable release.
---

# Beta

{% hint style="warning" %}
**Unreleased.** The changes on this page are on the prerelease (`beta`) line and are **not yet available in a stable release**. They ship with the next stable release, at which point this page is retitled to that version and folded into the version list above. Treat everything here as a preview: details may still change before release.
{% endhint %}

## Signers

**`ViemSigner` signs and sends as the account it reports.** After the wallet switches accounts, writes and signatures now go out as the new account instead of the `WalletClient`'s original one. See [ViemSigner](../reference/sdk/ViemSigner.md).
