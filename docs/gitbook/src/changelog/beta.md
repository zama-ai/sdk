---
title: Beta
description: Unreleased changes on the prerelease (beta) line, not yet in a stable release.
---

# Beta

{% hint style="warning" %}
**Unreleased.** The changes on this page are on the prerelease (`beta`) line and are **not yet available in a stable release**. They ship with the next stable release, at which point this page is retitled to that version and folded into the version list above. Treat everything here as a preview: details may still change before release.
{% endhint %}

## Node.js

**Breaking: `@zama-fhe/sdk` and `@zama-fhe/react-sdk` require Node.js 26 or later.** Upgrade Node.js wherever the SDK runs on it: backends, scripts, server-side rendering and build containers. Browser support is unchanged. See [Supported environments](../tutorials/supported-environments.md).

## Wrappers registry

**`listPairs` reads the chain's token list.** The confidential token registry is being upgraded so that it no longer lists its pairs on-chain. The Mainnet, Polygon, Sepolia, and BNB Smart Chain Testnet presets now set `tokenListUrl`, and `WrappersRegistry.listPairs` returns the list's entries that the registry confirms. On a chain without a list it throws `ConfigurationError`, and when the list cannot be read it throws `TokenListReadFailedError`. Pass `tokenListUrls` to `WrappersRegistry`, or set `tokenListUrl` on a custom chain, to point a chain at another list. If your app sets a Content Security Policy, allow `https://raw.githubusercontent.com` in `connect-src`. See [WrappersRegistry](../reference/sdk/WrappersRegistry.md#listpairs).

**`FheChain.tokenListUrl` is required.** Every chain object states its token list, as it does `registryAddress`: a URL, or `undefined` if no list is published. A chain you define without spreading a preset must now set `tokenListUrl`. See [Chain presets](../reference/sdk/network-presets.md).

**Breaking: registry lookups return `Address | null`.** `getConfidentialToken` and `getUnderlyingToken` read both registry versions and return the token's address instead of `{ …, isValid } | null`. `null` also covers a revoked pair, so drop your `isValid` check. `useConfidentialTokenAddress`, `useTokenAddress` and their query options (`confidentialTokenAddressQueryOptions`, `tokenAddressQueryOptions`) resolve to `Address | null` instead of `[isValid, address]`.

**New error:** [`TokenListReadFailedError`](../reference/sdk/errors.md#tokenlistreadfailederror) (`TOKEN_LIST_READ_FAILED`), when the chain's token list cannot be fetched or parsed.

**Breaking: removed.**

- `WrappersRegistry`: `getTokenPairs`, `getTokenPair`, `getTokenPairsLength`, `getTokenPairsSlice`, `getConfidentialTokenAddress`, and `getTokenAddress`. Use `listPairs`, `getConfidentialToken`, and `getUnderlyingToken`.
- Contract builders: `getTokenPairsContract`, `getTokenPairsLengthContract`, `getTokenPairsSliceContract`, `getTokenPairContract`, and `getTokenAddressContract`, with their viem and ethers `read*` helpers. Use `WrappersRegistry.listPairs` and `getUnderlyingToken`.
- Query options (`@zama-fhe/sdk/query`): `tokenPairsQueryOptions`, `tokenPairQueryOptions`, `tokenPairsLengthQueryOptions`, and `tokenPairsSliceQueryOptions`, with their `zamaQueryKeys.wrappersRegistry` keys. Use `listPairsQueryOptions`.
- React hooks: `useTokenPairsRegistry`, `useTokenPair`, `useTokenPairsLength`, and `useTokenPairsSlice`. Use `useListPairs`.
- `DefaultRegistryAddresses`. Read `registryAddress` from the chain presets.
- `zamaQueryKeys.wrapperDiscovery`, and the `tokenAddress` option of `useWrapperDiscovery` and `wrapperDiscoveryQueryOptions`. Call `useWrapperDiscovery({ erc20Address })`, and invalidate with `zamaQueryKeys.wrappersRegistry.all` or `.confidentialTokenAddress(registry, erc20)`.
- `TokenWrapperPair.isValid`: pairs from a token list are always valid. Check a wrapper with `WrappersRegistry.isConfidentialTokenValid` or `useIsConfidentialTokenValid`.

**Breaking: `wrapperDiscoveryQueryOptions` takes the `ZamaSDK`.** It used to take a `WrappersRegistry`. It now returns the same query as `confidentialTokenAddressQueryOptions`, under the `confidentialTokenAddress` key, so `useWrapperDiscovery` and `useConfidentialTokenAddress` share one cache entry.

**`listPairs` keeps a page when one pair's metadata fails.** With `metadata: true`, a pair whose metadata cannot be read gets placeholder values and `metadataFailed: true`, a new optional field on `TokenWrapperPairWithMetadata`.

**Breaking: `getConfidentialTokenAddressContract` decodes the upgraded registry.** The viem and ethers `readConfidentialTokenAddressContract` return an `Address`, the zero address when none is registered or it was revoked, and throw `ConfigurationError` when a registry that is not upgraded yet lists the token. Use `WrappersRegistry.getConfidentialToken` to read both versions.

## Signers

**`ViemSigner` signs and sends as the account it reports.** With the `ethereum` option, writes and signatures now go out as the account the wallet switched to, instead of the `WalletClient`'s original one. A `WalletClient` with a local or smart account signs only as itself, so it now throws [`ConfigurationError`](../reference/sdk/errors.md#configurationerror) on signatures and writes once the wallet reports a different account. A `WalletClient` with an `account` but no `chain` no longer signs or writes directly: it throws `WalletNotConnectedError`. See [ViemSigner](../reference/sdk/ViemSigner.md#ethereum).

## React hooks

**`useDelegatedDecryptValues`, `useDecryptBalanceAs` and `useBatchDecryptBalancesAs` now reset when the wallet account changes.** Before, a mounted hook kept the previous account's decrypted `data` after a switch or disconnect.

## Errors

**Breaking: `NoCiphertextError`, its `NO_CIPHERTEXT` code and `ZamaErrorCode.NoCiphertext` are removed.** The relayer answers HTTP 400 when it rejects a request, never for a missing ciphertext. A 400 now throws [`RelayerRequestFailedError`](../reference/sdk/errors.md#relayerrequestfailederror) with `statusCode: 400`, still not retryable, and the daemon reports it as `RELAYER_REQUEST_FAILED`. If you match `NO_CIPHERTEXT`, match `RELAYER_REQUEST_FAILED` instead. In TypeScript, `statusCode` tells a 400 apart; daemon clients get no HTTP status, only `retryable: false`.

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

**The daemon image runs Node.js 26.** The runtime ships inside the image, so Go and Rust apps need no change.

**Breaking: `DecryptPublicValues` returns cached clear values only.** Go's `DecryptPublicValues` now returns `map[common.Hash]ClearValue` and Rust's `decrypt_public_values` returns `ClearValues`. Proof and ABI-encoded values moved to `SDKContext.DecryptPublicValuesWithProof` in Go and `decrypt_public_values_with_proof` in Rust. Upgrade the client and daemon image together: an older client calling a newer daemon's `DecryptPublicValues` receives an empty proof.

## Telemetry

**Relayer requests report the adapter in use.** A new `x-zama-sdk-adapter` header (`zama_sdk_adapter` with `telemetry: "query"`) carries `viem`, `ethers`, `wagmi`, or `custom`. `telemetry: "off"` still sends nothing. See [SDK usage telemetry](../guides/telemetry.md#what-is-sent).
