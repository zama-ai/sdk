---
title: Migrate from v3 to v4
description: Step-by-step guide to upgrade an app from @zama-fhe/sdk 3.x to 4.x, covering Node.js 26, protocol v0.14 chains, V2 permits, wrappers registry, public and batch decryption, errors, Go/Rust clients, and removed deprecated APIs.
---

# Migrate from v3 to v4

This guide upgrades an application using `@zama-fhe/sdk`, `@zama-fhe/react-sdk`, or the Go/Rust daemon clients from **3.x** to **4.x**.

Compared to v2 to v3, v4 has fewer renames and more targeted behavioral changes: the core `Token` flows (`shield`, `confidentialTransfer`, `unshield`), `createConfig`, and `ZamaProvider` keep their signatures. Most apps only need to upgrade Node.js to 26, update any `WrappersRegistry` or `decryptPublicValues` call sites, and verify batch balance error handling.

{% hint style="info" %}
**Before you start.** Upgrade to the latest **3.x** release first (3.10.x), start from a clean git tree so you can review the migration as a diff, and verify that every Node.js environment running the SDK can upgrade to **Node.js 26 or later**. Browser support is unchanged.
{% endhint %}

## Choose your migration path

- **Using an AI coding agent with Zama skills (fastest):** Install the dedicated migration skill (`npx skills add zama-ai/skills --skill migrate-sdk-v3-to-v4`) or update the full Zama plugin (`/plugin marketplace update zama-skills`), then ask your agent: _"Migrate this repository from @zama-fhe/sdk v3 to v4."_
- **Automated codemod (with or without an agent):** Run the deterministic v4 codemod on a clean git tree:

  ```bash
  npx codemod @zama-fhe/sdk-migration-v4
  ```

  It rewrites the mechanical 1-to-1 changes and inserts `// TODO(zama-v4): ...` comments at call sites that need a semantic decision (such as `decryptPublicValues` proof usage or batch balance error handling).

- **Manual migration (or offline agent reference):** Once `@zama-fhe/sdk@^4` is installed, this guide is also bundled locally at `node_modules/@zama-fhe/sdk/MIGRATION.md`. Use the [triage table](#what-affects-you) below to jump straight to the steps that apply to your app, or follow Steps 0 through 8 in order.

<details>
<summary>Using a coding agent without Zama skills? Copy this prompt</summary>

```text
Upgrade this repository from @zama-fhe/sdk and @zama-fhe/react-sdk v3.x to v4.x.

SOURCE OF TRUTH (read it first and follow it exactly):
https://docs.zama.org/protocol/sdk/beta/migration/migrate-v3-to-v4.md
(Once @zama-fhe/sdk@^4 is installed, an offline copy is also at
node_modules/@zama-fhe/sdk/MIGRATION.md.)

Rules:
1. Read the migration guide BEFORE editing anything. Do NOT rely on prior
   knowledge of the Zama SDK (this is @zama-fhe/sdk, not @zama-fhe/relayer-sdk).
2. Print a short PLAN listing every affected file (TypeScript, React, Go, Rust,
   Dockerfiles, CI workflows, .nvmrc) and which Steps apply to each.
3. Keep the migration strictly behavior-preserving: do NOT refactor unrelated
   code or adopt new optional v4 features (such as WILDCARD_PERMIT or typed
   decryption) during the upgrade pass.
4. If the repo has TypeScript/TSX files, run `npx codemod @zama-fhe/sdk-migration-v4`
   first to apply mechanical rewrites and place `TODO(zama-v4)` markers.
5. Bump @zama-fhe/* dependencies to ^4 (and Go module paths to /v4 or Rust
   zama_sdk to 4 if present) and install packages immediately so v4 type
   declarations are in node_modules. Run `tsc --noEmit` (or `go test ./...` /
   `cargo check`) to list all remaining compile errors, and check exact
   TypeScript signatures directly in the installed v4 `.d.ts` declarations.
6. Resolve every `TODO(zama-v4)` marker, compiler error, and remaining Step in
   order. Explicitly audit the "Silent runtime changes" section (batch
   decryption no longer rejecting when tokens fail, decryptPublicValues vs
   decryptPublicValuesWithProof, listPairs token-list requirement, V2 permits
   on pre-v0.14 chains).
7. VALIDATE: run the type checker, tests, and the guide's leftover-symbol `rg`
   sweep (confirming zero `TODO(zama-v4)` markers remain). Fix until clean.
8. Summarize the diff and flag any runtime/infra items (Node 26 deploy images,
   v0.14 Hoodi contracts, offline EIP-712 signers) for human review.
```

</details>

## What affects you?

Skim this table to skip sections your app does not use:

| Area                     | Applies if you...                                                                                                                      | Step         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Node.js 26               | Run the SDK in Node.js (backends, SSR, scripts, CI, build containers)                                                                  | [Step 0][s0] |
| Chains & v0.14 presets   | Define custom `FheChain` objects without spreading a preset, or use `hoodi` / `hardhat`                                                | [Step 1][s1] |
| V2 unified permits       | Run a custom or local chain not yet on protocol v0.14, or run an offline EIP-712 signing service                                       | [Step 2][s2] |
| Wrappers registry        | Use `WrappersRegistry`, `useWrapperDiscovery`, `useConfidentialTokenAddress`, `useTokenAddress`, or registry contract builders         | [Step 3][s3] |
| Public decryption        | Call `decryptPublicValues` or `useDecryptPublicValues`                                                                                 | [Step 4][s4] |
| Batch balance decryption | Call `batchBalancesOf`, `batchDecryptBalancesAs`, `useConfidentialBalances`, or `useBatchDecryptBalancesAs`                            | [Step 5][s5] |
| Errors                   | Catch or match `NoCiphertextError` / `NO_CIPHERTEXT`                                                                                   | [Step 6][s6] |
| Go / Rust / Daemon       | Use the Go or Rust SDK clients or run `sdk-daemon`                                                                                     | [Step 7][s7] |
| Deprecated APIs          | Import `@zama-fhe/sdk/cleartext`, pass `accountAddress` to delegated decryption, or configure a vault batcher as `{ retired, latest }` | [Step 8][s8] |

{% hint style="warning" %}
**Silent runtime changes (TypeScript will not catch these).** Review these four items even if `tsc --noEmit` passes cleanly:

1. **Batch decryption no longer rejects when tokens fail.** `Token.batchBalancesOf` and `useConfidentialBalances` rejected when every token failed. `Token.batchDecryptBalancesAs` and `useBatchDecryptBalancesAs` rejected when any token failed, unless you passed `onError`. All four now resolve with the failed tokens in `errors`. Any `try/catch` or React Query `isError` check that relied on the rejection must now check `errors`.
2. **`WrappersRegistry.listPairs` reads only the chain's token list.** It no longer falls back to on-chain enumeration. Built-in presets for `mainnet`, `sepolia`, and `bscTestnet` are already wired to `registry.zama.org`. If your app sets a Content Security Policy, allow `https://registry.zama.org` in `connect-src`. On chains without a published list (`polygon`, `hoodi`, `hardhat`, `polygonAmoy`, or custom chains with `tokenListUrl: undefined`), `listPairs` throws `ConfigurationError`, and on fetch failure it throws `TokenListReadFailedError`.
3. **`hoodi` and `hardhat` presets target protocol v0.14 contracts.** `hoodi` points to new host contracts and a new wrappers registry, so tokens from the old registry will not work. `hardhat` requires a local stack matching the v0.14 Hardhat plugin.
4. **Every new permit is a V2 (unified) permit.** All built-in hosted presets are already on protocol v0.14. If you target a custom or outdated local chain not yet on v0.14, permit creation and decryption calls needing a new permit throw `UnifiedPermitNotSupportedError` (`UNIFIED_PERMIT_NOT_SUPPORTED`) before any wallet prompt.
{% endhint %}

## Step 0: Upgrade runtime and packages

1. **Upgrade Node.js to 26 or later** in every environment that runs the SDK: backend services, scripts, SSR servers, CI workflows, `.nvmrc` / `.node-version`, and Docker build/runtime images. See [Supported environments](../tutorials/supported-environments.md).
2. **Bump the SDK packages:**

```bash
pnpm add @zama-fhe/sdk@^4 @zama-fhe/react-sdk@^4
# @zama-fhe/react-sdk peer-depends on @zama-fhe/sdk@^4
```

3. **Go/Rust daemon users:** upgrade the daemon image and client library together (see [Step 7][s7]). The daemon image bundles Node.js 26 internally.

## Symbol mapping (quick reference)

### `@zama-fhe/sdk` (core)

| 3.x                                                                                                       | 4.x                                                                                                                                  | Step                     |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ |
| `FheChain` (without `protocolConfigContractAddress` / `tokenListUrl`)                                     | Both `protocolConfigContractAddress` and `tokenListUrl` are required                                                                 | [1 · Chains][s1]         |
| `PreparedPermit` / `Permission` (V1-only shape)                                                           | Discriminated union of V1 and V2 (`version` field)                                                                                   | [2 · Permits][s2]        |
| `registry.getTokenPairs*` / `getTokenPair` / `getTokenPairsLength` / `getTokenPairsSlice`                 | **Removed**: use `registry.listPairs`                                                                                                | [3 · Registry][s3]       |
| `registry.getConfidentialTokenAddress` / `getTokenAddress`                                                | **Removed**: use `registry.getConfidentialToken` / `getUnderlyingToken`                                                              | [3 · Registry][s3]       |
| `registry.getConfidentialToken` / `getUnderlyingToken` -> `{ ..., isValid } \| null`                      | Returns `Address \| null` directly (revoked pairs return `null`)                                                                     | [3 · Registry][s3]       |
| `DefaultRegistryAddresses`                                                                                | **Removed**: read `registryAddress` from chain presets                                                                               | [3 · Registry][s3]       |
| `TokenWrapperPair.isValid`                                                                                | **Removed**: use `registry.isConfidentialTokenValid` or `useIsConfidentialTokenValid`                                                | [3 · Registry][s3]       |
| `getTokenPairs*Contract`, `getTokenPairContract`, `getTokenAddressContract` (+ viem/ethers `read*`)       | **Removed**: use `WrappersRegistry.listPairs` and `getUnderlyingToken`                                                               | [3 · Registry][s3]       |
| `readConfidentialTokenAddressContract` (viem/ethers)                                                      | Returns `Address` (or zero address) for upgraded registry; throws `ConfigurationError` on pre-upgrade match                          | [3 · Registry][s3]       |
| `sdk.decryption.decryptPublicValues(values)` -> `{ clearValues, decryptionProof, abiEncodedClearValues }` | Returns `Record<EncryptedValue, ClearValue>` (cached); use `decryptPublicValuesWithProof` when you need a proof                      | [4 · Public decrypt][s4] |
| `decryptPublicValues(values, { proof: false })`                                                           | Drop `{ proof: false }` (now the only behavior)                                                                                      | [4 · Public decrypt][s4] |
| `DecryptPublicValuesResult`                                                                               | Renamed to `DecryptPublicValuesWithProofResult`                                                                                      | [4 · Public decrypt][s4] |
| `Token.batchDecryptBalancesAs` -> `Map<Address, bigint>` (with `onError`)                                 | Returns `{ results, errors }` (`onError` removed; failed tokens no longer reject)                                                    | [5 · Batch decrypt][s5]  |
| `Token.batchBalancesOf` (rejected if all failed)                                                          | Resolves with empty `results` and per-token `errors`                                                                                 | [5 · Batch decrypt][s5]  |
| `NoCiphertextError` / `ZamaErrorCode.NoCiphertext` / `"NO_CIPHERTEXT"`                                    | **Removed**: use `RelayerRequestFailedError` (`statusCode: 400`) / `ZamaErrorCode.RelayerRequestFailed` / `"RELAYER_REQUEST_FAILED"` | [6 · Errors][s6]         |
| `import { cleartext } from "@zama-fhe/sdk/cleartext"`                                                     | **Removed**: import `cleartext` from `@zama-fhe/sdk`                                                                                 | [8 · Deprecated][s8]     |
| `sdk.decryption.delegatedDecryptValues(inputs, delegator, accountAddress, options)`                       | **Removed**: `delegatedDecryptValues(inputs, delegator, options)`                                                                    | [8 · Deprecated][s8]     |
| `sdk.decryption.delegatedBatchDecryptValues({ ..., accountAddress })`                                     | **Removed**: drop `accountAddress`                                                                                                   | [8 · Deprecated][s8]     |
| `BatcherHistory` (`{ retired, latest }`) / `RetiredBatcher` (`@zama-fhe/sdk/vaults`)                      | **Removed**: list the batchers as `Batchers`, `[...retired, latest]`; a retired one is a `BatcherEntry` with `lastBatchId`           | [8 · Deprecated][s8]     |

### `@zama-fhe/sdk/query` and `@zama-fhe/react-sdk`

| 3.x                                                                                                | 4.x                                                                                                              | Step                     |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------ |
| `useTokenPairsRegistry`, `useTokenPair`, `useTokenPairsLength`, `useTokenPairsSlice`               | **Removed**: use `useListPairs`                                                                                  | [3 · Registry][s3]       |
| `tokenPairs*QueryOptions`, `tokenPairQueryOptions` (+ their `zamaQueryKeys.wrappersRegistry` keys) | **Removed**: use `listPairsQueryOptions`                                                                         | [3 · Registry][s3]       |
| `useConfidentialTokenAddress` / `useTokenAddress` (and query options) -> `[isValid, Address]`      | Resolves to `Address \| null`                                                                                    | [3 · Registry][s3]       |
| `useWrapperDiscovery({ tokenAddress, erc20Address })`                                              | `useWrapperDiscovery({ erc20Address })` (`tokenAddress` removed)                                                 | [3 · Registry][s3]       |
| `wrapperDiscoveryQueryOptions(registry, { tokenAddress, erc20Address, registryAddress })`          | `wrapperDiscoveryQueryOptions(sdk, { erc20Address, registryAddress })` (takes `ZamaSDK`; `tokenAddress` removed) | [3 · Registry][s3]       |
| `zamaQueryKeys.wrapperDiscovery`                                                                   | **Removed**: use `zamaQueryKeys.wrappersRegistry.all` or `.confidentialTokenAddress(registry, erc20)`            | [3 · Registry][s3]       |
| `useDecryptPublicValues` -> `{ clearValues, decryptionProof, abiEncodedClearValues }`              | Returns `Record<EncryptedValue, ClearValue>`; use `useDecryptPublicValuesWithProof` for proofs                   | [4 · Public decrypt][s4] |
| `useBatchDecryptBalancesAs` -> `Map<Address, bigint>` (with `onError`)                             | Returns `{ results, errors }` (`onError` removed; failed tokens no longer reject)                                | [5 · Batch decrypt][s5]  |
| `useConfidentialBalances` (rejected if all failed)                                                 | Resolves with empty `results` and per-token `errors`                                                             | [5 · Batch decrypt][s5]  |

### Go and Rust daemon clients

| 3.x                                                                                       | 4.x                                                                                                                  | Step             |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `github.com/zama-ai/sdk/clients/go/v3`                                                    | `github.com/zama-ai/sdk/clients/go/v4`                                                                               | [7 · Native][s7] |
| Custom chain without `ProtocolConfigContractAddress` / `protocol_config_contract_address` | Required (daemon rejects custom chains that omit it)                                                                 | [1 · Chains][s1] |
| `DecryptPublicValues` returning clear values + proof                                      | Returns cached clear values only; use `DecryptPublicValuesWithProof` / `decrypt_public_values_with_proof` for proofs | [7 · Native][s7] |
| Go `ClearValue` fields `Kind`, `Integer`, `Number`, `Boolean`, `Text`                     | `Kind()` and typed accessors such as `Uint64()`, `Bool()` and `Address()`                                            | [7 · Native][s7] |
| Go kinds `ClearBigInt`, `ClearNumber`, `ClearString`, `ClearUndefined`                    | `ClearUint8` to `ClearUint256`, `ClearAddress`, `ClearUntypedZero`                                                   | [7 · Native][s7] |
| Rust `ClearValue::{BigInt, Number, String, Undefined}`                                    | `ClearValue::{Uint8, …, Uint256, Address, UntypedZero}`, read with `TryFrom`                                         | [7 · Native][s7] |
| Encrypt inputs from `*big.Int` (Go) or `BigInt` (Rust)                                    | Native integers; `EboolBigInt`, `BoolBigInt` and `zama_sdk::BigInt` are removed                                      | [7 · Native][s7] |
| `AccountAddress` (Go) / `account_address` (Rust) in the delegated decryption options      | **Removed**: drop it (it was ignored)                                                                                | [7 · Native][s7] |
| Error code `NO_CIPHERTEXT`                                                                | `RELAYER_REQUEST_FAILED` (with `retryable: false`)                                                                   | [6 · Errors][s6] |

## Step 1: Chains and protocol presets

### Custom `FheChain` definitions

Every chain object defined without spreading a built-in preset (including chains used with `cleartext()`) must now declare both `protocolConfigContractAddress` and `tokenListUrl` (either a URL or `undefined` if no token list is published). Built-in presets already include both.

```ts
// Before (3.x)
const myChain: FheChain = {
  id: 31337,
  // ...other addresses
  registryAddress: "0xRegistry",
};

// After (4.x)
const myChain: FheChain = {
  id: 31337,
  // ...other addresses
  protocolConfigContractAddress: "0xProtocolConfig",
  registryAddress: "0xRegistry",
  tokenListUrl: undefined, // or "https://example.com/tokenlist.json"
};
```

In Go, set `ProtocolConfigContractAddress`; in Rust, set `protocol_config_contract_address`. The daemon rejects custom chains that omit it. See [Chain presets](../reference/sdk/network-presets.md).

### `hoodi` and `hardhat` presets

- **`hoodi`** now points to the protocol v0.14 host contracts and wrappers registry. Tokens registered on the previous Hoodi registry will not work with the v4 preset.
- **`hardhat`** now has v0.14 gateway values and expects a local stack matching the v0.14 Hardhat plugin. If your local stack uses older addresses, [pass a custom chain](./local-development.md#5-optional-create-a-custom-config-for-your-own-chain).

## Step 2: Permits (V2 unified permits)

### Custom or local chains not yet on protocol v0.14

Every new permit created by `grantPermit`, `grantDelegationPermit`, `preparePermit`, and `batchPreparePermits` is now a V2 (unified) permit. All built-in hosted presets are already on protocol v0.14. On a custom or outdated local chain not yet upgraded to v0.14, those calls (and any decryption call that needs a new permit, such as `decryptValues` or `Token.balanceOf`) throw [`UnifiedPermitNotSupportedError`](../reference/sdk/errors.md#unifiedpermitnotsupportederror) (`UNIFIED_PERMIT_NOT_SUPPORTED`) before any wallet prompt.

Stored V1 permits still decrypt until they expire, and `registerPermit` still accepts V1 permits prepared by an earlier SDK version.

### Offline signing services and `PreparedPermit` / `Permission`

`PreparedPermit` and `Permission` are now discriminated unions of V1 and V2 shapes. Narrow on `version` before reading version-specific fields.

```ts
// Before (3.x)
const seconds = permission.durationDays * 86_400;

// After (4.x)
const seconds =
  permission.version === 2 ? permission.durationSeconds : permission.durationDays * 86_400;
```

`PreparePermitRequest.contracts` can now also be `"wildcard"`. If your code reads it back as a list, check `contracts === WILDCARD_PERMIT` first. On a V2 `Permission`, an empty `contractAddresses` means every contract, not none.

If you run an offline signing service that inspects or validates the EIP-712 typed data before signing, update it for V2:

| EIP-712 field          | V1 (3.x)                                  | V2 (4.x)                                                                        |
| ---------------------- | ----------------------------------------- | ------------------------------------------------------------------------------- |
| Duration               | `message.durationDays`                    | `message.durationSeconds`                                                       |
| Contracts              | `message.contractAddresses`               | `message.allowedContracts`                                                      |
| Signer                 | (implicit)                                | `message.userAddress`                                                           |
| Delegated primary type | `DelegatedUserDecryptRequestVerification` | `UserDecryptRequestVerification` (same as non-delegated)                        |
| Delegator address      | inside signed `message`                   | `prepared.delegatorAddress` alongside `prepared.eip712` (not in signed message) |

See [Offline permits](./offline.md#offline-wildcard-v2-permits).

## Step 3: Wrappers registry

### `listPairs` reads `registry.zama.org` token lists

`WrappersRegistry.listPairs` no longer falls back to on-chain enumeration. The built-in presets for `mainnet`, `sepolia`, and `bscTestnet` already point `tokenListUrl` at `https://registry.zama.org/tokenlist/...`, so `listPairs` works on those chains without SDK configuration changes.

If your app sets a Content Security Policy, allow `https://registry.zama.org` in `connect-src` in place of `https://raw.githubusercontent.com`, which 3.10 used. Otherwise the browser blocks the request and `listPairs` throws `TokenListReadFailedError`. See [Browser security headers](../concepts/security-model.md#browser-security-headers).

On chains without a published list (`polygon`, `hoodi`, `hardhat`, `polygonAmoy`, or custom chains with `tokenListUrl: undefined`), `listPairs` throws `ConfigurationError` (single-token lookups via `getConfidentialToken` / `getUnderlyingToken` still work on `polygon` and `hoodi`). When a list cannot be fetched, `listPairs` throws [`TokenListReadFailedError`](../reference/sdk/errors.md#tokenlistreadfailederror).

If you use a custom chain or override `registryAddresses` on a preset chain, pass `tokenListUrls` to `WrappersRegistry` (or set `tokenListUrl` on your custom chain). See [WrappersRegistry](../reference/sdk/WrappersRegistry.md#listpairs).

### Lookup return shapes (`Address | null`)

`getConfidentialToken` and `getUnderlyingToken` now return `Address | null` directly instead of `{ ..., isValid } | null`. Revoked pairs return `null`, so remove any `isValid` checks.

```ts
// Before (3.x)
const result = await sdk.registry.getConfidentialToken(erc20Address);
if (!result || !result.isValid) {
  return null;
}
const wrapper = result.confidentialTokenAddress;

// After (4.x)
const wrapper = await sdk.registry.getConfidentialToken(erc20Address);
if (!wrapper) {
  return null;
}
```

The React hooks `useConfidentialTokenAddress` and `useTokenAddress` (and their query options `confidentialTokenAddressQueryOptions` and `tokenAddressQueryOptions`) also resolve to `Address | null` instead of `[isValid, Address]`:

```tsx
// Before (3.x)
const { data } = useConfidentialTokenAddress({ tokenAddress });
const [isValid, wrapper] = data ?? [false, undefined];
if (!isValid || !wrapper) return null;

// After (4.x)
const { data: wrapper } = useConfidentialTokenAddress({ tokenAddress });
if (!wrapper) return null;
```

### `useWrapperDiscovery` and `wrapperDiscoveryQueryOptions`

- Remove the `tokenAddress` option from `useWrapperDiscovery`, `useWrapperDiscoverySuspense`, and `wrapperDiscoveryQueryOptions`. Do not rename it to `erc20Address`: it was the confidential token and only scoped the cache key.
- `wrapperDiscoveryQueryOptions` still needs `registryAddress`. Without it the query stays disabled.
- `wrapperDiscoveryQueryOptions` now takes a `ZamaSDK` instance instead of a `WrappersRegistry` instance.
- `zamaQueryKeys.wrapperDiscovery` is removed because `useWrapperDiscovery` now shares the `confidentialTokenAddress` cache entry.

```ts
// Before (3.x)
const { data } = useWrapperDiscovery({ tokenAddress: confidentialToken, erc20Address: erc20 });
const opts = wrapperDiscoveryQueryOptions(registry, {
  tokenAddress: confidentialToken,
  erc20Address: erc20,
  registryAddress,
});
queryClient.invalidateQueries({ queryKey: zamaQueryKeys.wrapperDiscovery.all });

// After (4.x)
const { data } = useWrapperDiscovery({ erc20Address: erc20 });
const opts = wrapperDiscoveryQueryOptions(sdk, { erc20Address: erc20, registryAddress });
queryClient.invalidateQueries({ queryKey: zamaQueryKeys.wrappersRegistry.all });
// or for a single token:
queryClient.invalidateQueries({
  queryKey: zamaQueryKeys.wrappersRegistry.confidentialTokenAddress(registryAddress, erc20),
});
```

### Removed registry APIs

Replace removed enumeration and lookup APIs as follows:

- `WrappersRegistry`: `getTokenPairs`, `getTokenPair`, `getTokenPairsLength`, `getTokenPairsSlice` -> `listPairs`; `getConfidentialTokenAddress` -> `getConfidentialToken`; `getTokenAddress` -> `getUnderlyingToken`. The two removed lookups returned `[isValid, Address]`, so also drop the tuple destructuring.
- Contract builders (and viem/ethers `read*` helpers): `getTokenPairsContract`, `getTokenPairsLengthContract`, `getTokenPairsSliceContract`, `getTokenPairContract`, `getTokenAddressContract` -> `WrappersRegistry.listPairs` and `WrappersRegistry.getUnderlyingToken`.
- Query options (`@zama-fhe/sdk/query`): `tokenPairsQueryOptions`, `tokenPairQueryOptions`, `tokenPairsLengthQueryOptions`, `tokenPairsSliceQueryOptions` (and their `zamaQueryKeys.wrappersRegistry` keys) -> `listPairsQueryOptions`.
- React hooks: `useTokenPairsRegistry`, `useTokenPair`, `useTokenPairsLength`, `useTokenPairsSlice` -> `useListPairs`.
- `DefaultRegistryAddresses` -> read `registryAddress` from chain presets (`sepolia.registryAddress`, `mainnet.registryAddress`, etc.).
- `TokenWrapperPair.isValid` -> pairs returned by `listPairs` are always valid; check an arbitrary wrapper with `sdk.registry.isConfidentialTokenValid(address)` or `useIsConfidentialTokenValid`.
- `getConfidentialTokenAddressContract` / `readConfidentialTokenAddressContract`: now decode the upgraded registry only, as an `Address` (the zero address when the token is not registered). On a registry that is not upgraded yet, `readConfidentialTokenAddressContract` throws `ConfigurationError` for a valid pair, but a raw `getConfidentialTokenAddressContract` call returns `0x0000000000000000000000000000000000000001`, which is not a token address. Use `WrappersRegistry.getConfidentialToken` to support both registry versions.

## Step 4: Public decryption

`sdk.decryption.decryptPublicValues` and `useDecryptPublicValues` now return cached clear values directly (`Record<EncryptedValue, ClearValue>`), instead of `{ clearValues, decryptionProof, abiEncodedClearValues }`.

Decide per call site:

- **Display / off-chain read (no proof needed):** stay on `decryptPublicValues` / `useDecryptPublicValues`, drop `{ proof: false }` if present, and read `result[value]` directly instead of `result.clearValues[value]`.
- **On-chain verification (need `decryptionProof` or `abiEncodedClearValues`):** switch to `sdk.decryption.decryptPublicValuesWithProof` / `useDecryptPublicValuesWithProof` (or `decryptPublicValuesWithProofMutationOptions` in `@zama-fhe/sdk/query`).

```ts
// Before (3.x) - display only
const { clearValues } = await sdk.decryption.decryptPublicValues([handle]);
const amount = clearValues[handle];

// Or if you already opted into 3.10.0's { proof: false }:
// const clearValues = await sdk.decryption.decryptPublicValues([handle], { proof: false });

// After (4.x) - display only (cached)
const clearValues = await sdk.decryption.decryptPublicValues([handle]);
const amount = clearValues[handle];
```

```ts
// Before (3.x) - on-chain verification
const { clearValues, decryptionProof, abiEncodedClearValues } =
  await sdk.decryption.decryptPublicValues([handle]);

// After (4.x) - on-chain verification (always calls relayer)
const { clearValues, decryptionProof, abiEncodedClearValues } =
  await sdk.decryption.decryptPublicValuesWithProof([handle]);
```

Also update:

- Type rename: `DecryptPublicValuesResult` -> `DecryptPublicValuesWithProofResult`.
- Relayer proxies or logs that read the `x-zama-sdk-operation` header: `decryptPublicValuesWithProof` sends `decrypt-public-values-with-proof`.

See [Decrypt public values](./encrypt-decrypt.md#4-decrypt-public-values-advanced).

## Step 5: Batch balance decryption

### Return shape of `batchDecryptBalancesAs` and `useBatchDecryptBalancesAs`

Both now return `{ results, errors }` instead of `Map<Address, bigint>`, and the `onError` callback option is removed:

```ts
// Before (3.x)
const balances = await Token.batchDecryptBalancesAs(tokens, {
  delegatorAddress,
  onError: (err, addr) => {
    console.error(addr, err);
    return 0n;
  },
});
const usdcBalance = balances.get(usdcAddress);

// After (4.x)
const { results, errors } = await Token.batchDecryptBalancesAs(tokens, { delegatorAddress });
const usdcBalance = results.get(usdcAddress);
for (const [token, err] of errors) {
  console.error(token, err);
}
```

A failed token has no entry in `results`. If your `onError` returned a fallback such as `0n`, apply it yourself for the tokens in `errors`.

### Failed tokens no longer reject

In 3.x, `Token.batchBalancesOf` and `useConfidentialBalances` rejected when every token failed, and `Token.batchDecryptBalancesAs` and `useBatchDecryptBalancesAs` rejected when any token failed, unless you passed `onError`. In 4.x all four resolve, with one entry per failed token in `errors`. For the two delegated calls, check `errors.size > 0`, not only the all-failed case. Invalid inputs and session-wide failures (such as a rejected wallet signature) still reject.

```tsx
// Before (3.x)
const { data, isError } = useConfidentialBalances({ addresses, account });
if (isError) return <ErrorBanner />;

// After (4.x)
const { data, isError } = useConfidentialBalances({ addresses, account });
const allFailed = data && data.results.size === 0 && data.errors.size > 0;
if (isError || allFailed) return <ErrorBanner />;
```

## Step 6: Errors

`NoCiphertextError`, `ZamaErrorCode.NoCiphertext`, and `"NO_CIPHERTEXT"` are removed. HTTP 400 responses from the relayer now throw [`RelayerRequestFailedError`](../reference/sdk/errors.md#relayerrequestfailederror) with `statusCode: 400` (still non-retryable).

```ts
// Before (3.x)
if (err instanceof NoCiphertextError || err.code === ZamaErrorCode.NoCiphertext) {
  // handle rejected relayer request
}

// After (4.x)
if (err instanceof RelayerRequestFailedError && err.statusCode === 400) {
  // handle rejected relayer request
}
```

Daemon clients (Go/Rust) receive error code `RELAYER_REQUEST_FAILED` with `retryable: false` (no HTTP status code is exposed over the daemon wire protocol).

## Step 7: Go, Rust, and daemon clients

1. **Upgrade the daemon image and client library together.** The wire format changed: a 3.x client can't read most values from a v4 daemon.
2. **Go module path:** replace `github.com/zama-ai/sdk/clients/go/v3` with `github.com/zama-ai/sdk/clients/go/v4` in `go.mod` and every `.go` import.
3. **Custom chains:** set `ProtocolConfigContractAddress` (Go) or `protocol_config_contract_address` (Rust) on every custom chain config.
4. **Public decryption:**
   - Go: `DecryptPublicValues` now returns `map[common.Hash]ClearValue`. Switch callers that need a proof to `SDKContext.DecryptPublicValuesWithProof`.
   - Rust: `decrypt_public_values` now returns `ClearValues`. Switch callers that need a proof to `decrypt_public_values_with_proof`.
5. **Decrypted values:** `ClearValue` keeps the FHE type. Read each value as its exact type: a `euint64` with `value.Uint64()` in Go or `u64::try_from(value)` in Rust. Any other type returns an error, including a wider integer type.
   - A balance that was never written is an untyped zero, which reads as the zero of any type. Call the accessor or `try_from` instead of checking only for `ClearUint64` or `ClearValue::Uint64`. See [Read decrypted values in Go and Rust](encrypt-decrypt.md#read-decrypted-values-in-go-and-rust).
6. **Encrypt inputs:** pass native integers, such as `zama.Euint64(1000)` in Go or `EncryptInput::Uint64(1000)` in Rust. Only `Euint128` and `Euint256` still take `*big.Int` in Go; Rust takes `u128` and `U256`. Replace `EboolBigInt` and `BoolBigInt` with a `bool`.
7. **Delegated decryption:** remove `AccountAddress` from `DelegatedDecryptOptions` and `DelegatedBatchOptions` (Go), and `account_address` from `DelegatedOptions` and `DelegatedBatchOptions` (Rust). The SDK ignored them.
8. **Errors:** replace any `NO_CIPHERTEXT` match with `RELAYER_REQUEST_FAILED`.

## Step 8: Removed deprecated APIs

v4 removes these APIs, deprecated in 3.x.

### `@zama-fhe/sdk/cleartext`

The subpath is removed. Import `cleartext` (and the `CleartextRelayerConfig` type) from the package root:

```ts
// Before (3.x)
import { cleartext } from "@zama-fhe/sdk/cleartext";

// After (4.x)
import { cleartext } from "@zama-fhe/sdk";
```

### `accountAddress` in delegated decryption

The SDK ignored the `accountAddress` argument of `sdk.decryption.delegatedDecryptValues` and the `accountAddress` option of `delegatedBatchDecryptValues`. Both are removed:

```ts
// Before (3.x)
await sdk.decryption.delegatedDecryptValues(inputs, delegator, accountAddress, options);
await sdk.decryption.delegatedBatchDecryptValues({
  encryptedInputs: inputs,
  delegatorAddress: delegator,
  accountAddress,
});

// After (4.x)
await sdk.decryption.delegatedDecryptValues(inputs, delegator, options);
await sdk.decryption.delegatedBatchDecryptValues({
  encryptedInputs: inputs,
  delegatorAddress: delegator,
});
```

`Token.decryptBalanceAs`, `Token.batchDecryptBalancesAs` and their hooks `useDecryptBalanceAs` and `useBatchDecryptBalancesAs` keep their `accountAddress`: it names the account whose balance is read.

### `BatcherHistory` and `RetiredBatcher`

A vault's `batchers` takes only `Batchers`: an address, or a list of addresses and `BatcherEntry` objects. 3.x read a `BatcherHistory` as the list `[...retired, latest]`, so write that list. A join or read of a vault with any other shape throws `ConfigurationError`.

```ts
// Before (3.x)
import type { RetiredBatcher } from "@zama-fhe/sdk/vaults";

const retired: RetiredBatcher[] = [{ address: oldBatcher, lastBatchId: 41n }];
defineVault({
  id: "usdc",
  chainId: sepolia.id,
  batchers: { deposit: { retired, latest: newBatcher }, redeem: redeemBatcher },
});

// After (4.x)
import type { BatcherEntry } from "@zama-fhe/sdk/vaults";

const retired: BatcherEntry[] = [{ address: oldBatcher, lastBatchId: 41n }];
defineVault({
  id: "usdc",
  chainId: sepolia.id,
  batchers: { deposit: [...retired, newBatcher], redeem: redeemBatcher },
});
```

## Validation checklist

After applying the steps:

1. Run your type checker (`pnpm typecheck`, `tsc --noEmit`, `go test ./...`, `cargo check`) and test suite.
2. Check that no `TODO(zama-v4)` markers remain (if you ran the codemod) and sweep for removed 3.x symbols:

   ```bash
   rg -n 'TODO\(zama-v4\)|NoCiphertextError|ZamaErrorCode\.NoCiphertext|NO_CIPHERTEXT|DefaultRegistryAddresses|getTokenPairs|getTokenPair\b|getTokenPairsLength|getTokenPairsSlice|getConfidentialTokenAddress(Contract)?\b|read(TokenPair|TokenAddress|ConfidentialTokenAddress)|getTokenAddress\b|getTokenPairsContract|getTokenPairsLengthContract|getTokenPairsSliceContract|getTokenPairContract|getTokenAddressContract|tokenPairsQueryOptions|tokenPairQueryOptions|tokenPairsLengthQueryOptions|tokenPairsSliceQueryOptions|useTokenPairsRegistry|useTokenPair\b|useTokenPairsLength|useTokenPairsSlice|zamaQueryKeys\.wrapperDiscovery|wrappersRegistry\.tokenPair|\.isValid\b|DecryptPublicValuesResult\b|proof:\s*(true|false)|clients/go/v3|EboolBigInt|BoolBigInt|Clear(BigInt|Number|String|Undefined)\b|ClearValue::(BigInt|Number|String|Undefined)\b|zama_sdk::BigInt|@zama-fhe/sdk/cleartext|BatcherHistory|RetiredBatcher|accountAddress|AccountAddress|account_address'
   ```

   Inspect any hit on `getConfidentialTokenAddressContract` or `readConfidentialTokenAddressContract` (they still exist, but only decode upgraded registries), `.isValid` (only remove `.isValid` on `WrappersRegistry` results / `TokenWrapperPair`), and `accountAddress` (only remove it from `delegatedDecryptValues` and `delegatedBatchDecryptValues` calls; `decryptBalanceAs` and `batchDecryptBalancesAs` keep it). For `AccountAddress` (Go) and `account_address` (Rust), only remove the field from the delegated decryption options in [Step 7][s7].

3. Audit every `batchBalancesOf`, `batchDecryptBalancesAs`, `useConfidentialBalances`, and `useBatchDecryptBalancesAs` caller to ensure failed tokens are handled via `errors` rather than `catch` / `isError`.
4. Audit every Node.js runtime config (`.nvmrc`, `engines.node`, Dockerfiles, CI workflows) for Node.js 26+.
5. Run a smoke test (permit creation, balance read, public decryption, and wrapper lookup) against a v0.14 local or testnet stack.

## What's new in v4 (optional adoption)

Once your migration is green, v4 adds several opt-in capabilities:

- **Wildcard V2 permits:** pass `WILDCARD_PERMIT` to `grantPermit`, `grantDelegationPermit`, `preparePermit`, or `useGrantPermit` to cover every contract with one signature (use an explicit contract list whenever you know the contracts up front). See [Wildcard permits](../concepts/permit-model.md#wildcard-v2-permits).
- **On-chain permit invalidation:** call `sdk.permits.invalidateDecryptionSignatures()` or `useInvalidateDecryptionSignatures()` after a suspected key compromise or multisig rotation.
- **Smart-contract wallet signers:** V2 permits accept ERC-1271 signatures of any length (such as from a Safe). See [Smart-contract-wallet signers](../concepts/permit-model.md#smart-contract-wallet-erc-1271-signers).
- **Typed decryption:** pass `type` (for example `"euint64"` or `"ebool"`) to decryption calls and hooks for narrowed return types and early `EncryptedValueTypeMismatchError` validation. See [Expected FHE type](../reference/sdk/ZamaSDK.md#expected-fhe-type).
- **Relayer protocol cache TTLs:** configure `cache` on `node()` (or `CacheOptions` in Go/Rust) to tune how long FHE keys, KMS context, and coprocessor signers stay cached.

<!-- Step anchors -->

[s0]: #step-0-upgrade-runtime-and-packages
[s1]: #step-1-chains-and-protocol-presets
[s2]: #step-2-permits-v2-unified-permits
[s3]: #step-3-wrappers-registry
[s4]: #step-4-public-decryption
[s5]: #step-5-batch-balance-decryption
[s6]: #step-6-errors
[s7]: #step-7-go-rust-and-daemon-clients
[s8]: #step-8-removed-deprecated-apis
