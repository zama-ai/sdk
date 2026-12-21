---
title: WrappersRegistry
description: Query the confidential token wrappers registry and its token list. List pairs, look up tokens, and validate confidential tokens.
---

# WrappersRegistry

High-level read interface for the on-chain `ConfidentialTokenWrappersRegistry` contract and the token list published for each chain. Resolves the correct registry address and token list for the current chain automatically.

Lookups read the registry contract. Listing reads the token list, because upgraded registries can no longer list their pairs on-chain. Every listed pair is checked against the registry, so the list cannot add a pair the registry does not have. `WrappersRegistry` reads registries both before and after their upgrade, so code written against this page keeps working through the upgrade.

## Import

```ts
import { WrappersRegistry } from "@zama-fhe/sdk";
```

## Usage

### From ZamaSDK

The SDK exposes a shared registry instance via `sdk.registry`. This is the recommended way to access the registry. It shares the SDK's provider, the chains' registry addresses and token lists, and `registryTTL`, and keeps a single in-memory cache.

```ts
const pairs = await sdk.registry.listPairs({ page: 1 });
const result = await sdk.registry.getConfidentialToken(erc20Address);
```

You can also create a separate instance via `sdk.createWrappersRegistry()` (inherits `registryTTL` from the SDK):

```ts
const registry = sdk.createWrappersRegistry();
const pairs = await registry.listPairs();
```

### Standalone

```ts
import { WrappersRegistry } from "@zama-fhe/sdk";

const registry = new WrappersRegistry({ provider });
const result = await registry.getConfidentialToken(tokenAddress);
```

### Custom chains

Override registry addresses for Hardhat or custom deployments:

```ts
// Via ZamaSDK
const registry = sdk.createWrappersRegistry({ [31337]: "0xYourHardhatRegistry" });

// Via constructor
const registry = new WrappersRegistry({
  provider,
  registryAddresses: { [31337]: "0xYourHardhatRegistry" },
});
```

## Constructor

### provider

`GenericProvider`

Provider for read-only contract calls. Any `GenericProvider` implementation works (e.g. the one created by `createConfig` or a custom implementation).

### registryAddresses

`Record<number, Address> | undefined`

Per-chain registry address overrides, merged on top of `DefaultRegistryAddresses`. Mainnet, Polygon, Sepolia, Hoodi, and BNB Smart Chain Testnet are configured by default; pass this only for custom or local chains.

### tokenListUrls

`Record<number, string> | undefined`

Per-chain token list URL overrides, merged on top of the `tokenListUrl` of the [network presets](./network-presets.md). The list must use the [Token Lists](https://tokenlists.org) format; the registry reads each entry's `chainId`, `address` and `extensions.underlying`. Pass this to point a chain at your own list, for example on a local chain:

```ts
const registry = new WrappersRegistry({
  provider,
  registryAddresses: { [31337]: "0xYourHardhatRegistry" },
  tokenListUrls: { [31337]: "https://example.com/local.tokenlist.json" },
});
```

### registryTTL

`number | undefined`

How long cached registry results remain valid, in seconds. Default: `86400` (24 hours).

```ts
const registry = new WrappersRegistry({
  provider,
  registryTTL: 3600, // 1 hour
});
```

## Methods

### getRegistryAddress

`() => Promise<Address>`

Resolves the registry contract address for the current chain. Throws `ConfigurationError` if no address is configured.

```ts
const registryAddr = await registry.getRegistryAddress();
```

### listPairs

`(options?: ListPairsOptions) => Promise<PaginatedResult<TokenWrapperPair | TokenWrapperPairWithMetadata>>`

List token wrapper pairs with page-based pagination. Pass `metadata: true` to enrich each pair with on-chain name, symbol, decimals, and totalSupply.

How pairs are sourced:

- **Chain with a token list:** returns the list's entries that the registry confirms, in list order, and `total` counts them.
- **Custom registry on a preset chain:** a preset's list is used only with the preset's registry, so a custom `registryAddresses` entry falls back to on-chain enumeration unless you also set `tokenListUrls` to that registry's own list.
- **Fallback and timeout:** on a chain without a list, or when the list cannot be read (a read times out after 10 seconds), `listPairs` reads the registry's on-chain enumeration.
- **Errors:** if the list could not be read and the enumeration fails too (which happens on an upgraded registry), `listPairs` throws `TokenListReadFailedError`. On a chain without a list, it throws the enumeration's own error.

{% hint style="info" %}
The default token lists are served from `https://raw.githubusercontent.com`. If your app sets a Content Security Policy, allow `https://raw.githubusercontent.com` in `connect-src`.
{% endhint %}

```ts
// Basic pagination
const page1 = await registry.listPairs({ page: 1, pageSize: 20 });
console.log(`${page1.total} pairs, showing page ${page1.page}`);

// With on-chain metadata
const enriched = await registry.listPairs({ metadata: true, pageSize: 10 });
for (const pair of enriched.items) {
  console.log(pair.underlying.symbol, "→", pair.confidential.symbol);
}
```

#### ListPairsOptions

| Option     | Type      | Default | Description                                          |
| ---------- | --------- | ------- | ---------------------------------------------------- |
| `page`     | `number`  | `1`     | Page number (1-indexed)                              |
| `pageSize` | `number`  | `100`   | Items per page                                       |
| `metadata` | `boolean` | `false` | Fetch on-chain metadata for both tokens in each pair |

### getConfidentialToken

`(tokenAddress: Address) => Promise<{ confidentialTokenAddress: Address; isValid: boolean } | null>`

Look up the confidential token for a given plain ERC-20. Returns `null` if no pair is registered. Negative lookups are cached for 5 minutes.

A registry that is not upgraded yet keeps revoked pairs, and returns them with `isValid: false`. An upgraded registry forgets them, so they return `null`. Check `result?.isValid` to handle both.

```ts
const result = await registry.getConfidentialToken(usdcAddress);
if (result?.isValid) {
  console.log(result.confidentialTokenAddress);
}
```

### getUnderlyingToken

`(confidentialTokenAddress: Address) => Promise<{ tokenAddress: Address; isValid: boolean } | null>`

Reverse lookup: find the plain ERC-20 for a confidential token. Reads the token's `underlying()` and checks the pair against the registry. Returns `null` if no pair is registered or the contract is not a wrapper.

As with `getConfidentialToken`, a pre-upgrade registry returns revoked pairs with `isValid: false`, while an upgraded registry returns `null`. Check `result?.isValid` to handle both.

```ts
const result = await registry.getUnderlyingToken(cUsdcAddress);
if (result?.isValid) {
  console.log(result.tokenAddress);
}
```

### refresh

`() => void`

Force-invalidate the in-memory cache. The next call to any read method will fetch fresh data from the chain and the token list.

```ts
registry.refresh();
```

### getTokenPairs

{% hint style="warning" %}
**Deprecated.** Use `listPairs` instead. It will be removed in the next major version.
{% endhint %}

`() => Promise<readonly TokenWrapperPair[]>`

Fetch all token wrapper pairs. Reads the same source as `listPairs`.

```ts
const pairs = await registry.getTokenPairs();
for (const pair of pairs) {
  console.log(pair.tokenAddress, "→", pair.confidentialTokenAddress);
}
```

### getTokenPairsLength

{% hint style="warning" %}
**Deprecated.** Use `total` from `listPairs` instead. It will be removed in the next major version.
{% endhint %}

`() => Promise<bigint>`

Get the number of token wrapper pairs. Reads the same source as `listPairs`.

```ts
const count = await registry.getTokenPairsLength();
```

### getTokenPairsSlice

{% hint style="warning" %}
**Deprecated.** Use `listPairs` instead. It will be removed in the next major version.
{% endhint %}

`(fromIndex: bigint, toIndex: bigint) => Promise<readonly TokenWrapperPair[]>`

Fetch a range of pairs for pagination. `fromIndex` is inclusive, `toIndex` is exclusive. Reads the same source as `listPairs`.

```ts
const page = await registry.getTokenPairsSlice(0n, 10n);
```

### getTokenPair

{% hint style="warning" %}
**Deprecated.** Use `listPairs` instead. It will be removed in the next major version.
{% endhint %}

`(index: bigint) => Promise<TokenWrapperPair>`

Fetch a single pair by index. Reads the same source as `listPairs`.

```ts
const pair = await registry.getTokenPair(0n);
```

### getConfidentialTokenAddress

{% hint style="warning" %}
**Deprecated.** Use `getConfidentialToken` instead. It will be removed in the next major version.
{% endhint %}

`(tokenAddress: Address) => Promise<readonly [boolean, Address]>`

Look up the confidential token for a given plain ERC-20. Returns `[isValid, confidentialTokenAddress]`.

The three possible states:

- `[true, nonZeroAddress]` -- registered and valid
- `[false, nonZeroAddress]` -- registered but revoked (address is the former confidential token). Only registries that are not upgraded yet return this.
- `[false, zeroAddress]` -- not registered

```ts
const [isValid, cToken] = await registry.getConfidentialTokenAddress("0xUSDC");
if (isValid) {
  const token = sdk.createToken(cToken);
}
```

### getTokenAddress

{% hint style="warning" %}
**Deprecated.** Use `getUnderlyingToken` instead. It will be removed in the next major version.
{% endhint %}

`(confidentialTokenAddress: Address) => Promise<readonly [boolean, Address]>`

Reverse lookup: find the plain ERC-20 for a confidential token. Returns `[isValid, tokenAddress]`.

The three possible states mirror `getConfidentialTokenAddress`:

- `[true, nonZeroAddress]` -- registered and valid
- `[false, nonZeroAddress]` -- registered but revoked. Only registries that are not upgraded yet return this.
- `[false, zeroAddress]` -- not registered, or not a wrapper

```ts
const [isValid, plainToken] = await registry.getTokenAddress("0xcUSDC");
```

### isConfidentialTokenValid

`(confidentialTokenAddress: Address) => Promise<boolean>`

Check whether a confidential token is registered and valid.

```ts
if (await registry.isConfidentialTokenValid("0xcUSDC")) {
  // Token is a known valid wrapper
}
```

## DefaultRegistryAddresses

`Record<number, Address>`

{% hint style="warning" %}
**Deprecated.** Read `registryAddress` from the chain presets instead (e.g. `sepolia.registryAddress` from `@zama-fhe/sdk/chains`). This export will be removed in the next major version.
{% endhint %}

Exported map of built-in registry addresses for every built-in chain with a deployed registry. Includes Mainnet (`1`), Polygon (`137`), Sepolia (`11155111`), Hoodi (`560048`), and BNB Smart Chain Testnet (`97`). Addresses are EIP-55 checksummed.

```ts
import { sepolia } from "@zama-fhe/sdk/chains";

console.log(sepolia.registryAddress); // "0x2f0750Bb..."
```

## Related

- [ZamaSDK](./ZamaSDK.md) — `sdk.registry` shared instance and `createWrappersRegistry()` factory
- [useListPairs](../react/useListPairs.md) — React hook for paginated pair listing
- [useConfidentialTokenAddress](../react/useConfidentialTokenAddress.md) — React hook for forward lookup
- [useTokenAddress](../react/useTokenAddress.md) — React hook for reverse lookup
- [useIsConfidentialTokenValid](../react/useIsConfidentialTokenValid.md) — React hook for validity check
- [Contract Builders](./contract-builders.md) — low-level registry builders
- [Network Presets](./network-presets.md) — built-in chain configurations
