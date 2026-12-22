---
title: Alpha
description: Unreleased changes on the alpha channel that are not on the beta channel yet, including breaking changes for the next major version.
---

# Alpha

> [!WARNING]
> **Unreleased.** These changes are on the `alpha` branch only and may still change. This file is not published on GitBook.

## Node.js

**Breaking: `@zama-fhe/sdk` and `@zama-fhe/react-sdk` require Node.js 26 or later.** Upgrade Node.js wherever the SDK runs on it: backends, scripts, server-side rendering and build containers. Browser support is unchanged. See [Supported environments](../gitbook/src/tutorials/supported-environments.md).

## Chains

**Breaking: `FheChain.protocolConfigContractAddress` is required.** Set it to the `ProtocolConfig` contract address on every chain you define without spreading a preset, including chains used with `cleartext()`. The presets set it. In Go and Rust, set `ProtocolConfigContractAddress` and `protocol_config_contract_address` on a custom chain; the daemon rejects one without it. See [Chain presets](../gitbook/src/reference/sdk/network-presets.md).

**Breaking: the `hoodi` and `hardhat` presets target the protocol v0.14 contracts.** `hoodi` points at new host contracts and a new wrappers registry, so tokens from the old registry don't work with it. `hardhat` has new gateway values and needs a local stack that matches the Hardhat plugin 0.14. If yours differs, [pass a custom chain](../gitbook/src/guides/local-development.md#5-optional-create-a-custom-config-for-your-own-chain).

## Permits

**Breaking: every new permit is a V2 (unified) permit.** On a chain that isn't on protocol v0.14 yet, `grantPermit`, `grantDelegationPermit`, `preparePermit` and `batchPreparePermits` throw the new [`UnifiedPermitNotSupportedError`](../gitbook/src/reference/sdk/errors.md#unifiedpermitnotsupportederror) (`UNIFIED_PERMIT_NOT_SUPPORTED`) before any wallet prompt. Decrypts that need a new permit, such as `decryptValues` and `Token.balanceOf`, fail with the same error. Stored V1 permits still decrypt until they expire, and `registerPermit` still accepts V1 permits prepared by an earlier version.

**Breaking: `PreparedPermit` and `Permission` are unions of a V1 and a V2 type.** Check `version` to tell them apart. If your signing service reads the typed data, update it for V2: the message has `durationSeconds` instead of `durationDays`, `allowedContracts` instead of `contractAddresses`, and a new `userAddress`. A delegated permit now has the primary type `UserDecryptRequestVerification`, like any other permit, and carries `delegatorAddress` next to `eip712`, not in the signed message. See [Offline permits](../gitbook/src/guides/offline.md#offline-wildcard-v2-permits).

**One permit can cover every contract.** Pass `WILDCARD_PERMIT` instead of a contract list to `grantPermit`, `grantDelegationPermit`, `preparePermit` or `useGrantPermit`. A stolen wildcard permit decrypts everything the signer can decrypt until it expires, so prefer a contract list when you know the contracts. Go and Rust don't support it yet. See [Wildcard permits](../gitbook/src/concepts/permit-model.md#wildcard-v2-permits).

```ts
import { WILDCARD_PERMIT } from "@zama-fhe/sdk";

await sdk.permits.grantPermit(WILDCARD_PERMIT);
```

**`sdk.permits.invalidateDecryptionSignatures()` stops leaked permits from working.** It sends a transaction that makes the protocol reject every permit the account signed for the current chain before now, or before the `timestamp` you pass. Call it on each chain you use. `revokePermits` and `clear` only remove local copies. Use it when a signing key may be compromised or the owners of a multisig change. React apps use [`useInvalidateDecryptionSignatures`](../gitbook/src/reference/react/useInvalidateDecryptionSignatures.md). A timestamp that is not later than the account's current cutoff throws `InvalidationTimestampTooLowError`, and one in the future throws `InvalidationTimestampInFutureError`. The transaction emits `ZamaSDKEvents.InvalidateDecryptionSignaturesSubmitted`. Go and Rust can't call it yet. See [`permits.invalidateDecryptionSignatures`](../gitbook/src/reference/sdk/ZamaSDK.md#permits-invalidatedecryptionsignatures).

**Smart-contract wallets can sign permits.** V2 permits accept ERC-1271 signatures of any length, for example from a Safe. See [Smart-contract-wallet signers](../gitbook/src/concepts/permit-model.md#smart-contract-wallet-erc-1271-signers).

## Wrappers registry

**Breaking: `listPairs` only reads the chain's token list.** It no longer falls back to the on-chain enumeration. On a chain without a list it throws `ConfigurationError`, and when the list cannot be read it throws [`TokenListReadFailedError`](../gitbook/src/reference/sdk/errors.md#tokenlistreadfailederror). Pass `tokenListUrls` to `WrappersRegistry`, or set `tokenListUrl` on a custom chain, to point a chain at another list. See [WrappersRegistry](../gitbook/src/reference/sdk/WrappersRegistry.md#listpairs).

**Breaking: `FheChain.tokenListUrl` is required.** Every chain object states its token list, as it does `registryAddress`: a URL, or `undefined` if no list is published. A chain you define without spreading a preset must now set `tokenListUrl`. See [Chain presets](../gitbook/src/reference/sdk/network-presets.md).

**Breaking: registry lookups return `Address | null`.** `getConfidentialToken` and `getUnderlyingToken` read both registry versions and return the token's address instead of `{ …, isValid } | null`. `null` also covers a revoked pair, so drop your `isValid` check. `useConfidentialTokenAddress`, `useTokenAddress` and their query options (`confidentialTokenAddressQueryOptions`, `tokenAddressQueryOptions`) resolve to `Address | null` instead of `[isValid, address]`.

**Breaking: removed.**

- `WrappersRegistry`: `getTokenPairs`, `getTokenPair`, `getTokenPairsLength`, `getTokenPairsSlice`, `getConfidentialTokenAddress`, and `getTokenAddress`. Use `listPairs`, `getConfidentialToken`, and `getUnderlyingToken`.
- Contract builders: `getTokenPairsContract`, `getTokenPairsLengthContract`, `getTokenPairsSliceContract`, `getTokenPairContract`, and `getTokenAddressContract`, with their viem and ethers `read*` helpers. Use `WrappersRegistry.listPairs` and `getUnderlyingToken`.
- Query options (`@zama-fhe/sdk/query`): `tokenPairsQueryOptions`, `tokenPairQueryOptions`, `tokenPairsLengthQueryOptions`, and `tokenPairsSliceQueryOptions`, with their `zamaQueryKeys.wrappersRegistry` keys. Use `listPairsQueryOptions`.
- React hooks: `useTokenPairsRegistry`, `useTokenPair`, `useTokenPairsLength`, and `useTokenPairsSlice`. Use `useListPairs`.
- `DefaultRegistryAddresses`. Read `registryAddress` from the chain presets.
- `zamaQueryKeys.wrapperDiscovery`, and the `tokenAddress` option of `useWrapperDiscovery` and `wrapperDiscoveryQueryOptions`. Call `useWrapperDiscovery({ erc20Address })`, and invalidate with `zamaQueryKeys.wrappersRegistry.all` or `.confidentialTokenAddress(registry, erc20)`.
- `TokenWrapperPair.isValid`: pairs from a token list are always valid. Check a wrapper with `WrappersRegistry.isConfidentialTokenValid` or `useIsConfidentialTokenValid`.

**Breaking: `wrapperDiscoveryQueryOptions` takes the `ZamaSDK`.** It used to take a `WrappersRegistry`. It now returns the same query as `confidentialTokenAddressQueryOptions`, under the `confidentialTokenAddress` key, so `useWrapperDiscovery` and `useConfidentialTokenAddress` share one cache entry.

**`TokenWrapperPairWithMetadata` declares `metadataFailed`.** `listPairs({ metadata: true })` already set it to `true` on a pair whose metadata could not be read. It is now an optional field on the type, so you can check it in TypeScript.

**Breaking: `getConfidentialTokenAddressContract` decodes the upgraded registry.** The viem and ethers `readConfidentialTokenAddressContract` return an `Address`, the zero address when none is registered or it was revoked, and throw `ConfigurationError` when a registry that is not upgraded yet lists the token. Use `WrappersRegistry.getConfidentialToken` to read both versions.

## Errors

**Breaking: `NoCiphertextError`, its `NO_CIPHERTEXT` code and `ZamaErrorCode.NoCiphertext` are removed.** The relayer answers HTTP 400 when it rejects a request, never for a missing ciphertext. A 400 now throws [`RelayerRequestFailedError`](../gitbook/src/reference/sdk/errors.md#relayerrequestfailederror) with `statusCode: 400`, still not retryable, and the daemon reports it as `RELAYER_REQUEST_FAILED`. If you match `NO_CIPHERTEXT`, match `RELAYER_REQUEST_FAILED` instead. In TypeScript, `statusCode` tells a 400 apart; daemon clients get no HTTP status, only `retryable: false`.

## Decryption

**Breaking: `Token.batchDecryptBalancesAs` and `useBatchDecryptBalancesAs` return `{ results, errors }`.** They returned a `Map<Address, bigint>`. Read balances from `results` and per-token failures from `errors`. Before, one failed token rejected the whole call unless you passed `onError`, which is now removed.

**Breaking: a batch in which every token fails no longer rejects.** `Token.batchBalancesOf`, `Token.batchDecryptBalancesAs` and their hooks `useConfidentialBalances` and `useBatchDecryptBalancesAs` now resolve with an empty `results` and one error per token in `errors`. If you use `catch` or `isError` to detect that every token failed, check `errors` instead. Invalid input and failures that affect the whole session, such as a rejected signature, still reject.

**Breaking: `sdk.decryption.decryptPublicValues` returns cached clear values only.** It now returns `Record<EncryptedValue, ClearValue>` instead of `{ clearValues, decryptionProof, abiEncodedClearValues }`, caching each clear value in `storage` so subsequent calls only hit the relayer for uncached values.

- **Need an on-chain proof?** Call the new [`sdk.decryption.decryptPublicValuesWithProof`](../gitbook/src/reference/sdk/ZamaSDK.md#decryption-decryptpublicvalueswithproof). It always calls the relayer (a proof only verifies for the exact list it was issued for), writes each clear value to the cache, and throws [`DecryptionFailedError`](../gitbook/src/reference/sdk/errors.md#decryptionfailederror) if the relayer's response does not match the requested values.
- **Removed option:** drop `{ proof: false }`, added in 3.10.0. The call now always behaves that way.
- **Type rename:** `DecryptPublicValuesResult` is now `DecryptPublicValuesWithProofResult`.
- **Migrating call sites:** callers reading `decryptionProof` or `abiEncodedClearValues` switch to `decryptPublicValuesWithProof`; callers reading `result.clearValues[value]` read `result[value]` directly. See [Decrypt public values](../gitbook/src/guides/encrypt-decrypt.md#4-decrypt-public-values-advanced).

**Breaking: `useDecryptPublicValues` returns cached clear values only.** Its `data` is now `Record<EncryptedValue, ClearValue>`. Use the new [`useDecryptPublicValuesWithProof`](../gitbook/src/reference/react/useDecryptPublicValuesWithProof.md) when you need the decryption proof. `@zama-fhe/sdk/query` adds `decryptPublicValuesWithProofMutationOptions`, and telemetry reports `decryptPublicValuesWithProof` as `decrypt-public-values-with-proof`.

**Decrypt calls accept the FHE type you expect.** Pass `type`, for example `"euint64"`, to `decryptValues`, `delegatedDecryptValues`, `delegatedBatchDecryptValues`, `decryptPublicValues`, or to `useDecryptValues`, `useDelegatedDecryptValues` or `useDecryptPublicValues`. The result is then typed: `boolean` for `ebool`, `number` for `euint8` to `euint32`, `bigint` for `euint64` to `euint256`, and `Address` for `eaddress`. An encrypted value of another type throws the new [`EncryptedValueTypeMismatchError`](../gitbook/src/reference/sdk/errors.md#encryptedvaluetypemismatcherror) (`ENCRYPTED_VALUE_TYPE_MISMATCH`) before any relayer call; a batch reports it on that item. Calls without `type` return the same types as before. Go and Rust don't support it yet. See [Expected FHE type](../gitbook/src/reference/sdk/ZamaSDK.md#expected-fhe-type).

## Relayer

**A new `cache` option sets how long the relayer client keeps protocol data.** Set a `ttl` in milliseconds for the FHE key and CRS (`keyMaterial`), the KMS context (`kmsContext`) and the coprocessor signers (`coprocessorSigners`). Each defaults to 24 hours, its maximum, and `0` turns that cache off. `refreshRetryDelay` sets the wait before the retry that follows a refresh. Go and Rust set the same values with `CacheOptions`. See [`node()` parameters](../gitbook/src/reference/sdk/RelayerNode.md#parameters).

**`moduleVersions` accepts KMS `0.14.3`.** In Rust, use `KmsVersion::V0_14_3`.

## Daemon

**The daemon image runs Node.js 26.** The runtime ships inside the image, so Go and Rust apps need no change.

**Breaking: `DecryptPublicValues` returns cached clear values only.** Go's `DecryptPublicValues` now returns `map[common.Hash]ClearValue` and Rust's `decrypt_public_values` returns `ClearValues`. Proof and ABI-encoded values moved to `SDKContext.DecryptPublicValuesWithProof` in Go and `decrypt_public_values_with_proof` in Rust. Upgrade the client and daemon image together: an older client calling a newer daemon's `DecryptPublicValues` receives an empty proof.

**Breaking: the Go module path ends in `/v4`.** Replace `github.com/zama-ai/sdk/clients/go/v3` with `github.com/zama-ai/sdk/clients/go/v4` in your imports and `go.mod`.
