---
title: useListPairs
description: Fetch paginated token wrapper pairs from the chain's token list, with optional metadata enrichment.
---

# useListPairs

Fetches paginated token wrapper pairs from the chain's token list, or the registry's on-chain enumeration when the chain has no list. Supports optional metadata enrichment (name, symbol, decimals, totalSupply) for both the underlying ERC-20 and the confidential token.

## Import

```ts
import { useListPairs } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="TokenPairList.tsx" %}

```tsx
import { useListPairs } from "@zama-fhe/react-sdk";

function TokenPairList() {
  const { data, isLoading, error } = useListPairs({ page: 1, pageSize: 20, metadata: true });

  if (isLoading) return <p>Loading pairs...</p>;
  if (error) return <p>Error: {error.message}</p>;
  if (!data) return null;

  return (
    <div>
      <p>
        {data.total} pairs total (page {data.page})
      </p>
      <ul>
        {data.items.map((pair) => (
          <li key={pair.tokenAddress}>
            {"underlying" in pair
              ? `${pair.underlying.symbol} -> ${pair.confidential.symbol}`
              : `${pair.tokenAddress} -> ${pair.confidentialTokenAddress}`}
          </li>
        ))}
      </ul>
    </div>
  );
}
```

{% endtab %}
{% endtabs %}

## Parameters

### page

`number | undefined`

Page number (1-indexed). Default: `1`.

```ts
useListPairs({ page: 2 });
```

### pageSize

`number | undefined`

Number of items per page. Default: `100`.

```ts
useListPairs({ pageSize: 20 });
```

### metadata

`boolean | undefined`

When `true`, fetches on-chain metadata (name, symbol, decimals) for both tokens, plus `totalSupply` for the underlying ERC-20. Default: `false`.

```ts
useListPairs({ metadata: true });
```

## Return Type

The `data` field resolves to `PaginatedResult<TokenWrapperPair | TokenWrapperPairWithMetadata>`:

```ts
interface PaginatedResult<T> {
  readonly items: readonly T[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}
```

When `metadata: false` (default), items are `TokenWrapperPair`:

```ts
interface TokenWrapperPair {
  readonly tokenAddress: Address;
  readonly confidentialTokenAddress: Address;
  /** @deprecated Always `true` for pairs from a token list. */
  readonly isValid: boolean;
}
```

`isValid` is deprecated and will be removed in the next major version. To check a single wrapper's validity, use [`useIsConfidentialTokenValid`](./useIsConfidentialTokenValid.md).

When `metadata: true`, items are `TokenWrapperPairWithMetadata`:

```ts
interface TokenWrapperPairWithMetadata extends TokenWrapperPair {
  readonly underlying: {
    readonly name: string;
    readonly symbol: string;
    readonly decimals: number;
    readonly totalSupply: bigint;
  };
  readonly confidential: {
    readonly name: string;
    readonly symbol: string;
    readonly decimals: number;
  };
}
```

{% include "../../.gitbook/includes/query-result.md" %}

## Data source

On a chain with a token list, pairs come from that list and are checked against the registry. If your app sets a Content Security Policy, allow `https://raw.githubusercontent.com` in `connect-src`. When the list cannot be read and the registry cannot enumerate on-chain, the query fails with [`TokenListReadFailedError`](../sdk/errors.md#tokenlistreadfailederror). See [WrappersRegistry.listPairs](../sdk/WrappersRegistry.md#listpairs).

## Caching

Results are cached with a TTL matching the SDK's `registryTTL` (default: 24 hours). The registry uses an in-memory cache shared across all registry queries.

## Related

- [WrappersRegistry](../sdk/WrappersRegistry.md) -- SDK-level registry class with `listPairs()` method
- [useConfidentialTokenAddress](./useConfidentialTokenAddress.md) -- look up a single token's wrapper
- [Query Keys](./query-keys.md) -- manual cache control via `zamaQueryKeys.wrappersRegistry`
