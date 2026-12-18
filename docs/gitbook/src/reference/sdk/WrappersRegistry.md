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

Per-chain registry address overrides, merged on top of the `registryAddress` of the [network presets](./network-presets.md). Every preset with a deployed registry is configured by default, so pass this only for custom or local chains.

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

On a chain with a token list, `listPairs` returns the list's entries that the registry confirms, in list order, and `total` counts them. A preset's list is used only with the preset's registry, so a custom `registryAddresses` entry on a preset chain needs its own list in `tokenListUrls`. On a chain without a list, `listPairs` throws `ConfigurationError`. When the list cannot be read (a read times out after 10 seconds), it throws `TokenListReadFailedError`.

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

`(tokenAddress: Address) => Promise<Address | null>`

Look up the confidential token for a given plain ERC-20. Returns `null` if no pair is registered or the pair was revoked. Negative lookups are cached for 5 minutes.

```ts
const confidentialToken = await registry.getConfidentialToken(usdcAddress);
if (confidentialToken) {
  const token = sdk.createToken(confidentialToken);
}
```

### getUnderlyingToken

`(confidentialTokenAddress: Address) => Promise<Address | null>`

Reverse lookup: find the plain ERC-20 for a confidential token. Reads the token's `underlying()` and checks the pair against the registry. Returns `null` if no pair is registered or the contract is not a wrapper.

As with `getConfidentialToken`, a pre-upgrade registry returns revoked pairs with `isValid: false`, while an upgraded registry returns `null`. Check `result?.isValid` to handle both.

```ts
const tokenAddress = await registry.getUnderlyingToken(cUsdcAddress);
if (tokenAddress) {
  console.log(tokenAddress);
}
```

### refresh

`() => void`

Force-invalidate the in-memory cache. The next call to any read method will fetch fresh data from the chain and the token list.

```ts
registry.refresh();
```

### isConfidentialTokenValid

`(confidentialTokenAddress: Address) => Promise<boolean>`

Check whether a confidential token is registered.

```ts
if (await registry.isConfidentialTokenValid("0xcUSDC")) {
  // Token is a known valid wrapper
}
```

## Related

- [ZamaSDK](./ZamaSDK.md) — `sdk.registry` shared instance and `createWrappersRegistry()` factory
- [useListPairs](../react/useListPairs.md) — React hook for paginated pair listing
- [useConfidentialTokenAddress](../react/useConfidentialTokenAddress.md) — React hook for forward lookup
- [useTokenAddress](../react/useTokenAddress.md) — React hook for reverse lookup
- [useIsConfidentialTokenValid](../react/useIsConfidentialTokenValid.md) — React hook for validity check
- [Contract Builders](./contract-builders.md) — low-level registry builders
- [Network Presets](./network-presets.md) — built-in chain configurations
