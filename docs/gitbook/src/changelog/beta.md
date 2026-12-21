---
title: Beta
description: Unreleased changes on the prerelease (beta) line, not yet in a stable release.
---

# Beta

{% hint style="warning" %}
**Unreleased.** The changes on this page are on the prerelease (`beta`) line and are **not yet available in a stable release**. They ship with the next stable release, at which point this page is retitled to that version and folded into the version list above. Treat everything here as a preview: details may still change before release.
{% endhint %}

## Wrappers registry

**`listPairs` reads the chain's token list.** The confidential token registry is being upgraded so that it no longer lists its pairs on-chain. The Mainnet, Polygon, Sepolia, and BNB Smart Chain Testnet presets now set `tokenListUrl`, and `WrappersRegistry.listPairs` returns the list's entries that the registry confirms. On a chain without a list, or when the list cannot be read, it reads the on-chain enumeration as before. Pass `tokenListUrls` to `WrappersRegistry`, or set `tokenListUrl` on a custom chain, to point a chain at another list. If your app sets a Content Security Policy, allow `https://raw.githubusercontent.com` in `connect-src`. See [WrappersRegistry](../reference/sdk/WrappersRegistry.md#listpairs).

**The deprecated pair-listing methods and hooks read the list too.** On a chain with a list, `getTokenPairs`, `getTokenPair`, `getTokenPairsLength`, `getTokenPairsSlice`, and their React hooks return list order, leave out revoked pairs, and leave out pairs not in the list.

**Lookups work before and after the registry upgrade.** `getConfidentialToken` and `getUnderlyingToken` read both registry versions. An upgraded registry forgets revoked pairs, so they return `null` instead of `isValid: false`.

**New error:** [`TokenListReadFailedError`](../reference/sdk/errors.md#tokenlistreadfailederror) (`TOKEN_LIST_READ_FAILED`), when the list cannot be read and the registry cannot list its pairs on-chain.

**Deprecated, removed in the next major version:**

- `WrappersRegistry`: `getTokenPairs`, `getTokenPair`, `getTokenPairsLength`, `getTokenPairsSlice`, `getConfidentialTokenAddress`, and `getTokenAddress`. Use `listPairs`, `getConfidentialToken`, and `getUnderlyingToken`.
- Contract builders & viem/ethers read helpers: `getTokenPairs*`, `getTokenPair`, and `getTokenAddress` (and `read*` equivalents).
- Query options (`@zama-fhe/sdk/query`): `tokenPairsQueryOptions`, `tokenPairQueryOptions`, `tokenPairsLengthQueryOptions`, and `tokenPairsSliceQueryOptions`. Use `listPairsQueryOptions`.
- React hooks: `useTokenPairsRegistry`, `useTokenPair`, `useTokenPairsLength`, and `useTokenPairsSlice`. Use `useListPairs`.
- `TokenWrapperPair.isValid`: pairs from a token list are always valid; check a wrapper with `WrappersRegistry.isConfidentialTokenValid` or `useIsConfidentialTokenValid`.

**Note on `getConfidentialTokenAddressContract` / `readConfidentialTokenAddressContract`:** not deprecated, but they only decode pre-upgrade registries and fail on upgraded ones. Use `WrappersRegistry.getConfidentialToken` to support both.

## Signers

**`ViemSigner` signs and sends as the account it reports.** With the `ethereum` option, writes and signatures now go out as the account the wallet switched to, instead of the `WalletClient`'s original one. A `WalletClient` with a local or smart account signs only as itself, so it now throws [`ConfigurationError`](../reference/sdk/errors.md#configurationerror) on signatures and writes once the wallet reports a different account. A `WalletClient` with an `account` but no `chain` no longer signs or writes directly: it throws `WalletNotConnectedError`. See [ViemSigner](../reference/sdk/ViemSigner.md#ethereum).

## React hooks

**`useDelegatedDecryptValues`, `useDecryptBalanceAs` and `useBatchDecryptBalancesAs` now reset when the wallet account changes.** Before, a mounted hook kept the previous account's decrypted `data` after a switch or disconnect.

## Errors

**`ViemProvider` and `WagmiProvider` now throw `TransactionReplacedError` when a transaction is cancelled or replaced.** Before, the receipt wait returned the replacement's receipt as a success, for a call that never ran. The new error has code `TRANSACTION_REPLACED` and carries `txHash` and `reason` (`"cancelled"` or `"replaced"`). A speed-up that keeps the recipient, value and calldata still succeeds. See [`TransactionReplacedError`](../reference/sdk/errors.md#transactionreplacederror).

**A transaction the user rejects in the wallet now throws `SigningRejectedError`.** Before, a rejected write such as `shield`, `unshield` or `confidentialTransfer` threw `TransactionRevertedError`, as if it had failed on chain. Nothing was sent, so you can offer to try again. If you match `TRANSACTION_REVERTED` to detect a rejection, match `SIGNING_REJECTED` instead. See [`SigningRejectedError`](../reference/sdk/errors.md#signingrejectederror).

## Unshield

**A cancelled unwrap no longer leaves a resume prompt that never goes away.** When the unwrap of `unshield` or `unshieldAll` reverts while the SDK waits for it (or, with `ViemProvider` or `WagmiProvider`, is cancelled or replaced), the SDK now clears its saved entry, so `getPendingUnshield()` stops returning a hash that is never mined. See [Handle interrupted unshields](../guides/unshield-tokens.md#4-handle-interrupted-unshields).

## Decryption

**Breaking: `Token.batchDecryptBalancesAs` and `useBatchDecryptBalancesAs` return `{ results, errors }`.** They returned a `Map<Address, bigint>`. Read balances from `results` and per-token failures from `errors`. Before, one failed token rejected the whole call unless you passed `onError`, which is now removed.

**Breaking: a batch in which every token fails no longer rejects.** `Token.batchBalancesOf`, `Token.batchDecryptBalancesAs` and their hooks `useConfidentialBalances` and `useBatchDecryptBalancesAs` now resolve with an empty `results` and one error per token in `errors`. If you use `catch` or `isError` to detect that every token failed, check `errors` instead. Invalid input and failures that affect the whole session, such as a rejected signature, still reject.

**Breaking: `sdk.decryption.decryptPublicValues` returns cached clear values only.** It now returns `Record<EncryptedValue, ClearValue>` instead of `{ clearValues, decryptionProof, abiEncodedClearValues }`, caching each clear value in `storage` so subsequent calls only hit the relayer for uncached values.

- **Need an on-chain proof?** Call the new [`sdk.decryption.decryptPublicValuesWithProof`](../reference/sdk/ZamaSDK.md#decryption-decryptpublicvalueswithproof). It always calls the relayer (a proof only verifies for the exact list it was issued for), writes each clear value to the cache, and throws [`DecryptionFailedError`](../reference/sdk/errors.md#decryptionfailederror) if the relayer's response does not match the requested values.
- **Type rename:** `DecryptPublicValuesResult` is now `DecryptPublicValuesWithProofResult`.
- **Migrating call sites:** callers reading `decryptionProof` or `abiEncodedClearValues` switch to `decryptPublicValuesWithProof`; callers reading `result.clearValues[value]` read `result[value]` directly. See [Decrypt public values](../guides/encrypt-decrypt.md#4-decrypt-public-values-advanced).

**Breaking: `useDecryptPublicValues` returns cached clear values only.** Its `data` is now `Record<EncryptedValue, ClearValue>`. Use the new [`useDecryptPublicValuesWithProof`](../reference/react/useDecryptPublicValuesWithProof.md) when you need the decryption proof. `@zama-fhe/sdk/query` adds `decryptPublicValuesWithProofMutationOptions`, and telemetry reports `decryptPublicValuesWithProof` as `decrypt-public-values-with-proof`.

**A decrypt still running when the decrypt cache is cleared no longer caches its values.** Before, a `decryptValues`, `delegatedDecryptValues` or `delegatedBatchDecryptValues` call in flight during `permits.clear()`, `permits.revokePermits()` or a wallet account change wrote its values to storage after the clear, so the cleared account's values stayed cached. The call still returns its values. See [Persistent caching](../guides/encrypt-decrypt.md#persistent-caching).

## Daemon

**Breaking: `DecryptPublicValues` returns cached clear values only.** Go's `DecryptPublicValues` now returns `map[common.Hash]ClearValue` and Rust's `decrypt_public_values` returns `ClearValues`. Proof and ABI-encoded values moved to `SDKContext.DecryptPublicValuesWithProof` in Go and `decrypt_public_values_with_proof` in Rust. Upgrade the client and daemon image together: an older client calling a newer daemon's `DecryptPublicValues` receives an empty proof.

## Telemetry

**Relayer requests report the adapter in use.** A new `x-zama-sdk-adapter` header (`zama_sdk_adapter` with `telemetry: "query"`) carries `viem`, `ethers`, `wagmi`, or `custom`. `telemetry: "off"` still sends nothing. See [SDK usage telemetry](../guides/telemetry.md#what-is-sent).
