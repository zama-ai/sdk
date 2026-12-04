---
title: Beta
description: Unreleased changes on the prerelease (beta) line, not yet in a stable release.
---

# Beta

{% hint style="warning" %}
**Unreleased.** The changes on this page are on the prerelease (`beta`) line and are **not yet available in a stable release**. They ship with the next stable release, at which point this page is retitled to that version and folded into the version list above. Treat everything here as a preview: details may still change before release.
{% endhint %}

## Signers

**`ViemSigner` signs and sends as the account it reports.** With the `ethereum` option, writes and signatures now go out as the account the wallet switched to, instead of the `WalletClient`'s original one. A `WalletClient` with a local or smart account signs only as itself, so it now throws [`ConfigurationError`](../reference/sdk/errors.md#configurationerror) on signatures and writes once the wallet reports a different account. A `WalletClient` with an `account` but no `chain` no longer signs or writes directly: it throws `WalletNotConnectedError`. See [ViemSigner](../reference/sdk/ViemSigner.md#ethereum).

## React hooks

**`useDelegatedDecryptValues`, `useDecryptBalanceAs` and `useBatchDecryptBalancesAs` now reset when the wallet account changes.** Before, a mounted hook kept the previous account's decrypted `data` after a switch or disconnect.

## Decrypt cache

**Repeat public decryptions reuse the earlier result.** `sdk.decryption.decryptPublicValues` and `useDecryptPublicValues` keep each result in memory for up to 15 minutes, per chain and exact ordered list of encrypted values, so a repeat call returns the same values and proof without calling the relayer. See [Decrypt public values](../guides/encrypt-decrypt.md#4-decrypt-public-values-advanced).
