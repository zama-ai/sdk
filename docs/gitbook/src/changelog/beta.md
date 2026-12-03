---
title: Beta
description: Unreleased changes on the prerelease (beta) line, not yet in a stable release.
---

# Beta

{% hint style="warning" %}
**Unreleased.** The changes on this page are on the prerelease (`beta`) line and are **not yet available in a stable release**. They ship with the next stable release, at which point this page is retitled to that version and folded into the version list above. Treat everything here as a preview: details may still change before release.
{% endhint %}

## Daemon

**The Go and Rust clients connect only to a daemon that runs as their own UID.** An application that runs as another user, such as root, now fails to connect with `daemon socket peer runs as UID …, expected UID …`. Run it as the daemon's UID. The Go client refuses to connect on platforms other than Linux and macOS. The container healthcheck now also fails when the socket file does not belong to the user it runs as. See [Client cannot connect to the daemon](../native/operations/monitor-and-troubleshoot.md#client-cannot-connect-to-the-daemon).

The daemon image now ships `ws` 8.23.1.

## Errors

**A transaction whose receipt could not be read now throws `TransactionOutcomeUnknownError`.** When the SDK sent a transaction but could not read its receipt (an RPC error, a rate limit or a timeout), it used to throw `TransactionRevertedError`. The transaction may still have been mined, so it now throws [`TransactionOutcomeUnknownError`](../reference/sdk/errors.md#transactionoutcomeunknownerror) with code `TRANSACTION_OUTCOME_UNKNOWN`. The error carries `txHash` and is not retryable: look up `txHash` before you send the operation again. `resumeUnshield` throws it too when it cannot read the unwrap receipt, and keeps the saved entry.

**Behavior change:** code that catches `TransactionRevertedError` or `TRANSACTION_REVERTED` for a receipt timeout now gets the new error. The Go and Rust clients now see `TRANSACTION_OUTCOME_UNKNOWN` in that case, as the native docs already describe. A transaction that was mined and reverted still throws `TransactionRevertedError`.

## Unshield

**`finalizeUnwrap` reports a request that someone else already finalized as `UnshieldAlreadyFinalizedError`.** Anyone can finalize an unwrap request, and the funds always go to the requester. When another account or tab finalizes first, `WrappedToken.finalizeUnwrap` and `useFinalizeUnwrap` used to fail with a plain `TransactionRevertedError`. They now throw [`UnshieldAlreadyFinalizedError`](../reference/sdk/errors.md#unshieldalreadyfinalizederror), the same error `unshield`, `unshieldAll` and `resumeUnshield` throw. Treat it as completion. A request id from another wrapper still throws the finalize's own error, usually `TransactionRevertedError`. `useFinalizeUnwrap` now refreshes balances when it gets this error.

**Type change: `UnshieldAlreadyFinalizedError.unwrapTxHash` is now `Hex | undefined`.** `finalizeUnwrap` does not know the unwrap transaction hash, so the field is `undefined` when that method throws the error. `unshield`, `unshieldAll` and `resumeUnshield` still set it. TypeScript code that passes `error.unwrapTxHash` where a `Hex` is required needs a check for `undefined`.

## T-Rex Zenith testnet removed

The SDK no longer supports the T-Rex Zenith testnet (chain ID `936486`), which has been shut down. The `zenithTrexTestnet` preset is removed from `@zama-fhe/sdk/chains`, from the built-in `chains` map and from the deprecated `DefaultRegistryAddresses`. Use `hoodi` for a cleartext testnet.

## Stored permits are checked before reuse

The SDK now checks the signature of each stored permit locally before reusing it, and removes permits that fail the check. `sdk.permits.hasPermit`, `hasDelegationPermit`, `grantPermit`, `grantDelegationPermit` and decrypts that need the relayer (values that are not cached and not zero) run this check. The first check initializes the FHE backend.

When the check cannot run (for example the backend failed to initialize), nothing is signed or removed, and these methods throw the new `PermitCheckUnavailableError` (`PERMIT_CHECK_UNAVAILABLE`). This changes `hasPermit` and `hasDelegationPermit`, which returned `false` in this case and now reject with `PermitCheckUnavailableError`, so the `useHasPermit` query errors. When the transport key pair is invalid, they evict it and return `false`. Handle the error of a permit check with a retry rather than a grant button: see [PermitCheckUnavailableError](../reference/sdk/errors.md#permitcheckunavailableerror).

The SDK also loads a stored permit only when its recorded signer, and the chain and delegator it was signed for, match the scope it is stored under. Any other entry is ignored, and the SDK asks for a new signature as usual.

## Delegated decrypt cache keyed by signer and delegator

Cached clear values of delegated decrypts are now keyed by the connected signer and the delegator. Entries cached by earlier versions are not read, so each value decrypts once more and is then cached again.

The `accountAddress` argument of `sdk.decryption.delegatedDecryptValues` and the `accountAddress` option of `delegatedBatchDecryptValues` are deprecated and ignored. Remove them: `delegatedDecryptValues` now takes `options` as its third argument, as in `delegatedDecryptValues(encryptedInputs, delegatorAddress, { waitForPropagation: false })`. The four-argument form still works and is marked deprecated. The same field is deprecated in the native clients: `AccountAddress` in the Go client and `account_address` in the Rust client, which warns at compile time when a caller sets it. `Token.decryptBalanceAs` and `batchDecryptBalancesAs` still use `accountAddress` to pick whose balance to read.

## Offline transactions are checked against the request

`offline.prepare` now checks that the transaction the provider prepares matches the configured chain and the call the SDK built: chain ID, target, calldata and value. A mismatch throws `ConfigurationError` instead of returning a transaction for the custodian to sign. See [Offline](../reference/sdk/Offline.md#prepare).

## Cached decrypted values are tagged when a derivation secret is set

With `transportKeyPairDerivationSecret` set, each cached decrypted value is now stored with an HMAC-SHA-256 tag over its storage key and value. The SDK removes a cached value whose tag is missing or does not verify, and decrypts it again, so an attacker who can write to storage cannot plant decrypted values. Values cached by earlier versions have no tag, so each decrypts once more after upgrading. Without the secret, the cache is unchanged. See [Wrapped at rest](../concepts/security-model.md#wrapped-at-rest-transportkeypairderivationsecret).
