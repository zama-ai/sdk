---
title: useTokenPairsLength
description: Deprecated. Get the number of token wrapper pairs in the chain's token list.
---

# useTokenPairsLength

{% hint style="warning" %}
**Deprecated.** Use [useListPairs](./useListPairs.md) instead. Upgraded registries no longer have the on-chain function this hook was built on; it now reads the token list, and it will be removed in the next major version.
{% endhint %}

Returns the total number of token wrapper pairs on the current chain, from the chain's token list, or the registry's on-chain enumeration when the chain has no list.

Useful for building pagination controls or displaying registry statistics.

## Import

```ts
import { useTokenPairsLength } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="PairCount.tsx" %}

```tsx
import { useTokenPairsLength } from "@zama-fhe/react-sdk";

function PairCount() {
  const { data: count, isLoading } = useTokenPairsLength();

  if (isLoading) return <p>Loading...</p>;

  return <p>{count?.toString()} token pairs registered</p>;
}
```

{% endtab %}
{% endtabs %}

## Parameters

This hook takes no parameters. The registry address is resolved automatically from the connected chain.

## Return Type

The `data` field resolves to `bigint` -- the total number of registered pairs.

{% include "../../.gitbook/includes/query-result.md" %}

## Related

- [useListPairs](./useListPairs.md) -- paginated pair listing
- [useTokenPairsSlice](./useTokenPairsSlice.md) -- fetch a range of pairs by index
- [WrappersRegistry](../sdk/WrappersRegistry.md) -- SDK-level `getTokenPairsLength()` method
