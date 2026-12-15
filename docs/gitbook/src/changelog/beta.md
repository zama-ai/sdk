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

## Errors

**Global HCU rate limits.** On chains with a time-based FHE compute budget, a busy network can now return [`GlobalHcuRateLimitExceededError`](../reference/sdk/errors.md#globalhcuratelimitexceedederror) (`GLOBAL_HCU_RATE_LIMIT_EXCEEDED`). Use `retryAfterSeconds(error)` to decide when to simulate again. Chains with a per-block budget still return `HcuBlockLimitExceededError` (`HCU_BLOCK_LIMIT_EXCEEDED`).

**`ViemProvider` and `WagmiProvider` now throw `TransactionReplacedError` when a transaction is cancelled or replaced.** Before, the receipt wait returned the replacement's receipt as a success, for a call that never ran. The new error has code `TRANSACTION_REPLACED` and carries `txHash` and `reason` (`"cancelled"` or `"replaced"`). A speed-up that keeps the recipient, value and calldata still succeeds. See [`TransactionReplacedError`](../reference/sdk/errors.md#transactionreplacederror).

**A transaction the user rejects in the wallet now throws `SigningRejectedError`.** Before, a rejected write such as `shield`, `unshield` or `confidentialTransfer` threw `TransactionRevertedError`, as if it had failed on chain. Nothing was sent, so you can offer to try again. If you match `TRANSACTION_REVERTED` to detect a rejection, match `SIGNING_REJECTED` instead. See [`SigningRejectedError`](../reference/sdk/errors.md#signingrejectederror).

## Unshield

**A cancelled unwrap no longer leaves a resume prompt that never goes away.** When the unwrap of `unshield` or `unshieldAll` reverts while the SDK waits for it (or, with `ViemProvider` or `WagmiProvider`, is cancelled or replaced), the SDK now clears its saved entry, so `getPendingUnshield()` stops returning a hash that is never mined. See [Handle interrupted unshields](../guides/unshield-tokens.md#4-handle-interrupted-unshields).

## Decryption

**`sdk.decryption.decryptPublicValues` takes `{ proof: false }` to return clear values only, cached per encrypted value.** Use it to display values: the SDK keeps each one in `storage`, so a later call asks the relayer only for the values it has not seen. Without the option, the call still returns the proof and calls the relayer every time, since a proof only verifies for the exact list it was issued for. The default form now also writes its clear values to the cache, and throws [`DecryptionFailedError`](../reference/sdk/errors.md#decryptionfailederror) when the relayer's response does not match the requested encrypted values. See [Decrypt public values](../guides/encrypt-decrypt.md#4-decrypt-public-values-advanced).

**A decrypt still running when the decrypt cache is cleared no longer caches its values.** Before, a `decryptValues`, `delegatedDecryptValues` or `delegatedBatchDecryptValues` call in flight during `permits.clear()`, `permits.revokePermits()` or a wallet account change wrote its values to storage after the clear, so the cleared account's values stayed cached. The call still returns its values. See [Persistent caching](../guides/encrypt-decrypt.md#persistent-caching).
