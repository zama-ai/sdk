---
title: Alpha
description: Unreleased changes on the alpha channel not yet on the beta channel, including breaking changes for the next major version.
---

# Alpha

> [!WARNING]
> **Unreleased.** These changes are on the `alpha` branch only and may still change. This file is not published on GitBook.

## Migration guide

To move an app from `3.x`, follow [Migrate from v3 to v4](../gitbook/src/guides/migrate-v3-to-v4.md).

## Node.js

**Breaking: `@zama-fhe/sdk` and `@zama-fhe/react-sdk` require Node.js 26 or later.** Upgrade every Node.js environment that runs the SDK: backends, scripts, server-side rendering, and build containers. Browser support is unchanged. See [Supported environments](../gitbook/src/tutorials/supported-environments.md).

## Chains

**Breaking: `FheChain.protocolConfigContractAddress` is required.** Set it to the `ProtocolConfig` contract address on every chain you define without spreading a preset, including chains used with `cleartext()`. Built-in presets already include it. In Go, set `ProtocolConfigContractAddress`; in Rust, set `protocol_config_contract_address`. The daemon rejects custom chains that omit it. See [Chain presets](../gitbook/src/reference/sdk/network-presets.md).

**Breaking: the `hoodi` and `hardhat` presets target the protocol v0.14 contracts.** `hoodi` points to new host contracts and a new wrappers registry, so tokens from the old registry will not work with the new preset. `hardhat` has new gateway values and needs a local stack that matches the v0.14 Hardhat plugin. If your local stack differs, [pass a custom chain](../gitbook/src/guides/local-development.md#5-optional-create-a-custom-config-for-your-own-chain).

## Permits

**Breaking: every new permit is a V2 (unified) permit.** On chains not yet on protocol v0.14, `grantPermit`, `grantDelegationPermit`, `preparePermit`, and `batchPreparePermits` throw the new [`UnifiedPermitNotSupportedError`](../gitbook/src/reference/sdk/errors.md#unifiedpermitnotsupportederror) (`UNIFIED_PERMIT_NOT_SUPPORTED`) before any wallet prompt. Decryption calls that need a new permit, such as `decryptValues` and `Token.balanceOf`, fail with the same error. Stored V1 permits still decrypt until they expire, and `registerPermit` still accepts V1 permits prepared by an earlier SDK version.

**Breaking: `PreparedPermit` and `Permission` are unions of V1 and V2 types.** Check `version` to tell them apart. If your signing service reads the typed data, update it for V2: the message has `durationSeconds` instead of `durationDays`, `allowedContracts` instead of `contractAddresses`, and a new `userAddress`. A delegated permit now has the primary type `UserDecryptRequestVerification`, like any other permit, and carries `delegatorAddress` alongside `eip712`, not in the signed message. See [Offline permits](../gitbook/src/guides/offline.md#offline-wildcard-v2-permits).

**One permit can cover every contract.** Pass `WILDCARD_PERMIT` instead of a contract list to `grantPermit`, `grantDelegationPermit`, `preparePermit`, or `useGrantPermit`. A leaked wildcard permit can decrypt anything the signer has access to until it expires, so pass an explicit contract list whenever you know the contracts up front. Not yet supported in Go or Rust. See [Wildcard permits](../gitbook/src/concepts/permit-model.md#wildcard-v2-permits).

```ts
import { WILDCARD_PERMIT } from "@zama-fhe/sdk";

await sdk.permits.grantPermit(WILDCARD_PERMIT);
```

**Check for a stored wildcard permit.** `sdk.permits.hasPermit`, `sdk.permits.hasDelegationPermit`, and `useHasPermit` accept `WILDCARD_PERMIT` instead of a contract list, and return `true` only when a usable wildcard permit is stored. Contract-scoped permits never satisfy it. The new [`useHasDelegationPermit`](../gitbook/src/reference/react/useHasDelegationPermit.md) hook, built on `hasDelegationPermitQueryOptions` from `@zama-fhe/sdk/query`, checks stored delegation permits from React. It does not check the on-chain delegation.

**`sdk.permits.invalidateDecryptionSignatures()` invalidates leaked permits on-chain.** It sends a transaction that makes the protocol reject every permit the account signed for the current chain before the current time (or before an optional `timestamp`). Call it on each chain you use. Unlike `revokePermits` and `clear`, which only remove local copies, this takes effect on-chain. Use it after a suspected key compromise or a multisig owner rotation.

- **React:** use [`useInvalidateDecryptionSignatures`](../gitbook/src/reference/react/useInvalidateDecryptionSignatures.md).
- **Errors & events:** passing a timestamp at or before the account's current cutoff throws `InvalidationTimestampTooLowError`, and one in the future throws `InvalidationTimestampInFutureError`. The transaction emits `ZamaSDKEvents.InvalidateDecryptionSignaturesSubmitted`.
- **Native clients:** not yet available in Go or Rust. See [`permits.invalidateDecryptionSignatures`](../gitbook/src/reference/sdk/ZamaSDK.md#permits-invalidatedecryptionsignatures).

**Smart-contract wallets can sign permits.** V2 permits accept ERC-1271 signatures of any length (for example, from a Safe). See [Smart-contract-wallet signers](../gitbook/src/concepts/permit-model.md#smart-contract-wallet-erc-1271-signers).

## Wrappers registry

**Breaking: `listPairs` reads only the chain's token list.** It no longer falls back to on-chain enumeration. On a chain without a list it throws `ConfigurationError`, and when the list cannot be read it throws [`TokenListReadFailedError`](../gitbook/src/reference/sdk/errors.md#tokenlistreadfailederror). Pass `tokenListUrls` to `WrappersRegistry`, or set `tokenListUrl` on a custom chain, to override the list for a chain. See [WrappersRegistry](../gitbook/src/reference/sdk/WrappersRegistry.md#listpairs).

**Breaking: `FheChain.tokenListUrl` is required.** Every chain object explicitly sets `tokenListUrl` (just like `registryAddress`): either a URL, or `undefined` if no list is published. A chain you define without spreading a preset must now set `tokenListUrl`. See [Chain presets](../gitbook/src/reference/sdk/network-presets.md).

**Breaking: registry lookups return `Address | null`.** `getConfidentialToken` and `getUnderlyingToken` read both registry versions and return the token's address directly instead of `{ …, isValid } | null`. Revoked pairs also return `null`, so remove any `isValid` checks. `useConfidentialTokenAddress`, `useTokenAddress`, and their query options (`confidentialTokenAddressQueryOptions`, `tokenAddressQueryOptions`) resolve to `Address | null` instead of `[isValid, address]`.

**Breaking: removed registry APIs.**

- `WrappersRegistry`: `getTokenPairs`, `getTokenPair`, `getTokenPairsLength`, `getTokenPairsSlice`, `getConfidentialTokenAddress`, and `getTokenAddress`. Use `listPairs`, `getConfidentialToken`, and `getUnderlyingToken`.
- Contract builders: `getTokenPairsContract`, `getTokenPairsLengthContract`, `getTokenPairsSliceContract`, `getTokenPairContract`, and `getTokenAddressContract`, with their viem and ethers `read*` helpers. Use `WrappersRegistry.listPairs` and `getUnderlyingToken`.
- Query options (`@zama-fhe/sdk/query`): `tokenPairsQueryOptions`, `tokenPairQueryOptions`, `tokenPairsLengthQueryOptions`, and `tokenPairsSliceQueryOptions`, with their `zamaQueryKeys.wrappersRegistry` keys and the `TokenPairQueryConfig` and `TokenPairsSliceQueryConfig` types. Use `listPairsQueryOptions`.
- React hooks: `useTokenPairsRegistry`, `useTokenPair`, `useTokenPairsLength`, and `useTokenPairsSlice`. Use `useListPairs`.
- `DefaultRegistryAddresses`. Read `registryAddress` from the chain presets.
- `zamaQueryKeys.wrapperDiscovery`, and the `tokenAddress` option of `useWrapperDiscovery` and `wrapperDiscoveryQueryOptions`. Call `useWrapperDiscovery({ erc20Address })`, and invalidate with `zamaQueryKeys.wrappersRegistry.all` or `.confidentialTokenAddress(registry, erc20)`.
- `TokenWrapperPair.isValid`: pairs from a token list are always valid. Check a wrapper with `WrappersRegistry.isConfidentialTokenValid` or `useIsConfidentialTokenValid`.

**Breaking: `wrapperDiscoveryQueryOptions` now takes a `ZamaSDK` instance.** It used to take a `WrappersRegistry`. It now returns the same query as `confidentialTokenAddressQueryOptions`, under the `confidentialTokenAddress` key, so `useWrapperDiscovery` and `useConfidentialTokenAddress` share one cache entry.

**`TokenWrapperPairWithMetadata` declares `metadataFailed`.** `listPairs({ metadata: true })` already sets it to `true` on pairs whose metadata could not be read. It is now an optional field on the type, so you can check it in TypeScript.

**Breaking: `getConfidentialTokenAddressContract` decodes the upgraded registry.** The viem and ethers `readConfidentialTokenAddressContract` helpers now return an `Address` (or the zero address when the token is unregistered or revoked), and throw `ConfigurationError` if a pre-upgrade registry returns a match. Use `WrappersRegistry.getConfidentialToken` to support both registry versions.

## Errors

**Breaking: `NoCiphertextError`, its `NO_CIPHERTEXT` code, and `ZamaErrorCode.NoCiphertext` are removed.** The relayer returns HTTP 400 when it rejects a request, never for a missing ciphertext. A 400 now throws [`RelayerRequestFailedError`](../gitbook/src/reference/sdk/errors.md#relayerrequestfailederror) with `statusCode: 400` (still non-retryable), and the daemon reports it as `RELAYER_REQUEST_FAILED`. If you match `NO_CIPHERTEXT`, match `RELAYER_REQUEST_FAILED` instead. In TypeScript, check `statusCode` to distinguish a 400; daemon clients do not receive an HTTP status, only `retryable: false`.

## Decryption

**Breaking: `Token.batchDecryptBalancesAs` and `useBatchDecryptBalancesAs` return `{ results, errors }`.** Previously, they returned a `Map<Address, bigint>`. Read balances from `results` and per-token failures from `errors`. Before, one failed token rejected the whole call unless you passed `onError`, which is now removed.

**Breaking: batch decryption calls no longer reject when every token fails.** `Token.batchBalancesOf`, `Token.batchDecryptBalancesAs`, and their hooks `useConfidentialBalances` and `useBatchDecryptBalancesAs` now resolve with empty `results` and one error per token in `errors`. If you use `catch` or `isError` to detect that every token failed, check `errors` instead. Invalid input and failures that affect the whole session, such as a rejected signature, still reject.

**Breaking: `sdk.decryption.decryptPublicValues` returns cached clear values only.** It now returns `Record<EncryptedValue, ClearValue>` instead of `{ clearValues, decryptionProof, abiEncodedClearValues }`, caching each clear value in `storage` so subsequent calls only hit the relayer for uncached values.

- **Need an on-chain proof?** Call the new [`sdk.decryption.decryptPublicValuesWithProof`](../gitbook/src/reference/sdk/ZamaSDK.md#decryption-decryptpublicvalueswithproof). It always calls the relayer (a proof only verifies for the exact list it was issued for), writes each clear value to the cache, and throws [`DecryptionFailedError`](../gitbook/src/reference/sdk/errors.md#decryptionfailederror) if the relayer's response does not match the requested values.
- **Removed option:** drop `{ proof: false }`, added in 3.10.0. This is now the only behavior.
- **Type rename:** `DecryptPublicValuesResult` is now `DecryptPublicValuesWithProofResult`.
- **Migrating call sites:** callers reading `decryptionProof` or `abiEncodedClearValues` switch to `decryptPublicValuesWithProof`; callers reading `result.clearValues[value]` read `result[value]` directly. See [Decrypt public values](../gitbook/src/guides/encrypt-decrypt.md#4-decrypt-public-values-advanced).

**Breaking: `useDecryptPublicValues` returns cached clear values only.** Its `data` is now `Record<EncryptedValue, ClearValue>`. Use the new [`useDecryptPublicValuesWithProof`](../gitbook/src/reference/react/useDecryptPublicValuesWithProof.md) when you need the decryption proof. `@zama-fhe/sdk/query` adds `decryptPublicValuesWithProofMutationOptions`, and telemetry reports `decryptPublicValuesWithProof` as `decrypt-public-values-with-proof`.

**Decryption calls accept the FHE type you expect.** Pass a `type` option (for example, `"euint64"`) to `decryptValues`, `delegatedDecryptValues`, `delegatedBatchDecryptValues`, `decryptPublicValues`, or to `useDecryptValues`, `useDelegatedDecryptValues`, or `useDecryptPublicValues`. The result is then typed: `boolean` for `ebool`, `number` for `euint8` to `euint32`, `bigint` for `euint64` to `euint256`, and `Address` for `eaddress`. If an encrypted value has a different type, the call throws the new [`EncryptedValueTypeMismatchError`](../gitbook/src/reference/sdk/errors.md#encryptedvaluetypemismatcherror) (`ENCRYPTED_VALUE_TYPE_MISMATCH`) before any relayer call; batch calls report the error on that item. Calls without `type` return the same types as before. Not yet supported in Go or Rust. See [Expected FHE type](../gitbook/src/reference/sdk/ZamaSDK.md#expected-fhe-type).

## Removed deprecated APIs

**Breaking: the `@zama-fhe/sdk/cleartext` subpath is removed.** Import `cleartext` and `CleartextRelayerConfig` from `@zama-fhe/sdk`.

**Breaking: `accountAddress` is removed from delegated decryption.** `sdk.decryption.delegatedDecryptValues` no longer accepts the 4-argument `(encryptedInputs, delegatorAddress, accountAddress, options)` form, and `delegatedBatchDecryptValues` no longer accepts `accountAddress`. Both were ignored. `Token.decryptBalanceAs` and `Token.batchDecryptBalancesAs` keep theirs.

**Breaking: `BatcherHistory` and `RetiredBatcher` are removed from `@zama-fhe/sdk/vaults`.** Write `{ retired, latest }` as the list `[...retired, latest]`, and a retired batcher as a `BatcherEntry` with `lastBatchId`. A join or read of a vault with any other shape throws `ConfigurationError`. See [Migrate from v3 to v4](../gitbook/src/guides/migrate-v3-to-v4.md#step-8-removed-deprecated-apis).

## Relayer

**A new `cache` option sets how long the relayer client keeps protocol data.** Set a `ttl` in milliseconds for the FHE key and CRS (`keyMaterial`), the KMS context (`kmsContext`), and the coprocessor signers (`coprocessorSigners`). Each defaults to 24 hours (also the maximum); `0` disables that cache. `refreshRetryDelay` sets the delay before retrying after a cache refresh. In Go and Rust, configure the same settings with `CacheOptions`. See [`node()` parameters](../gitbook/src/reference/sdk/RelayerNode.md#parameters).

**`moduleVersions` accepts KMS `0.14.3`.** In Rust, use `KmsVersion::V0_14_3`.

## Daemon

**The daemon image runs Node.js 26.** The runtime ships inside the image, so Go and Rust apps need no change.

**Breaking: `DecryptPublicValues` returns cached clear values only.** Go's `DecryptPublicValues` now returns `map[common.Hash]ClearValue` and Rust's `decrypt_public_values` returns `ClearValues`. Proof and ABI-encoded values moved to `SDKContext.DecryptPublicValuesWithProof` in Go and `decrypt_public_values_with_proof` in Rust.

**Breaking: Go and Rust `ClearValue` keeps the FHE type.** The `Integer`, `Number`, `Boolean` and `Text` fields in Go and the `BigInt`, `Number`, `String` and `Undefined` variants in Rust are gone. In Go, `Kind` is now a method, and `ClearUint8` to `ClearUint256`, `ClearAddress` and `ClearUntypedZero` replace `ClearBigInt`, `ClearNumber`, `ClearString` and `ClearUndefined`. Rust adds `Uint8` to `Uint256`, `Address` and `UntypedZero`. A balance that was never written is an untyped zero, so convert values instead of matching on `Uint64`. Read a value with its exact type: `value.Uint64()` in Go, `u64::try_from(value)` in Rust. A clear value that does not match its encrypted value's type now fails with `INTERNAL` instead of being returned. In a delegated batch, only that item fails. See [Read decrypted values in Go and Rust](../gitbook/src/guides/encrypt-decrypt.md#read-decrypted-values-in-go-and-rust).

**Breaking: encrypt inputs take native integers.** `Euint8` to `Euint64` take `uint8` to `uint64` in Go, and the matching Rust variants take `u8` to `u64`. `Euint128` and `Euint256` still take `*big.Int` in Go. Rust takes `u128` for `Uint128` and `U256` for `Uint256`. `EboolBigInt` and `BoolBigInt` are removed, so pass a `bool`. Rust no longer re-exports `BigInt`.

**Breaking: the ignored account address is removed from delegated decryption.** Remove `AccountAddress` from `DelegatedDecryptOptions` and `DelegatedBatchOptions` in Go, and `account_address` from `DelegatedOptions` and `DelegatedBatchOptions` in Rust. It had no effect, so results do not change.

Upgrade the client and daemon image together: the wire format of decrypted values, encrypt inputs, and transaction amounts and gas has changed.

**Breaking: the Go module path ends in `/v4`.** Replace `github.com/zama-ai/sdk/clients/go/v3` with `github.com/zama-ai/sdk/clients/go/v4` in your imports and `go.mod`.
