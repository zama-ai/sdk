---
title: useWrapperDiscovery
description: Find the confidential wrapper contract address for an ERC-20 token via the on-chain registry.
---

# useWrapperDiscovery

Find the confidential wrapper contract address for an ERC-20 token via the on-chain registry. It runs the same query as [`useConfidentialTokenAddress`](./useConfidentialTokenAddress.md) and shares its cache entry, so mounting both fetches once.

## Import

```ts
import { useWrapperDiscovery } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="WrapperInfo.tsx" %}

```tsx
import { useWrapperDiscovery } from "@zama-fhe/react-sdk";

function WrapperInfo() {
  const {
    data: wrapperAddress,
    isLoading,
    error,
  } = useWrapperDiscovery({ erc20Address: "0xUSDC" });

  if (isLoading) return <p>Discovering wrapper...</p>;
  if (error) return <p>Error: {error.message}</p>;

  return <p>Wrapper: {wrapperAddress}</p>;
}
```

{% endtab %}
{% endtabs %}

## Parameters

### erc20Address

`Address | undefined`

Address of the ERC-20 token to discover the wrapper for. Pass `undefined` to disable the query.

```ts
useWrapperDiscovery({ erc20Address: "0xUSDC" });
```

## Return Type

The `data` field resolves to `Address | null` -- the wrapper contract address for the given token, or `null` if no wrapper is registered or the registered wrapper has been revoked.

{% include ".gitbook/includes/query-result.md" %}

## Caching

The query's `staleTime` matches the registry cache TTL (`registryTTL`, default 24 hours). Registry pairs can be revoked, so the result is re-fetched once it goes stale.

## Suspense

Use `useWrapperDiscoverySuspense` inside a `<Suspense>` boundary to avoid manual loading state handling:

```tsx
import { useWrapperDiscoverySuspense } from "@zama-fhe/react-sdk";

function WrapperInfo() {
  const { data: wrapperAddress } = useWrapperDiscoverySuspense({ erc20Address: "0xUSDC" });

  return <p>Wrapper: {wrapperAddress}</p>;
}
```

On a chain with no registry address, it throws `ConfigurationError` to the nearest error boundary.

## Related

- [useMetadata](./useMetadata.md) -- read token name, symbol, and decimals
- [Hooks overview](./query-keys.md) -- all available hooks
