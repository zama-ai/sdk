---
title: useTokenPairsSlice
description: Deprecated. Fetch a range of token wrapper pairs by index from the chain's token list.
---

# useTokenPairsSlice

{% hint style="warning" %}
**Deprecated.** Use [useListPairs](./useListPairs.md) instead. It will be removed in the next major version.
{% endhint %}

Fetches a range of token wrapper pairs using start and end indices, from the chain's token list, or the registry's on-chain enumeration when the chain has no list.

## Import

```ts
import { useTokenPairsSlice } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="PairSlice.tsx" %}

```tsx
import { useTokenPairsSlice } from "@zama-fhe/react-sdk";

function PairSlice() {
  const { data: pairs, isLoading, error } = useTokenPairsSlice({ fromIndex: 0n, toIndex: 10n });

  if (isLoading) return <p>Loading...</p>;
  if (error) return <p>Error: {error.message}</p>;

  return (
    <ul>
      {pairs?.map((pair) => (
        <li key={pair.tokenAddress}>
          {pair.tokenAddress} &rarr; {pair.confidentialTokenAddress}
        </li>
      ))}
    </ul>
  );
}
```

{% endtab %}
{% endtabs %}

## Parameters

### fromIndex

`bigint | undefined`

Start index (inclusive). Pass `undefined` to disable the query.

```ts
useTokenPairsSlice({ fromIndex: 0n, toIndex: 10n });
```

### toIndex

`bigint | undefined`

End index (exclusive). Pass `undefined` to disable the query.

```ts
useTokenPairsSlice({ fromIndex: 10n, toIndex: 20n });
```

## Return Type

The `data` field resolves to `readonly TokenWrapperPair[]`:

```ts
interface TokenWrapperPair {
  readonly tokenAddress: Address;
  readonly confidentialTokenAddress: Address;
  /** @deprecated Always `true` for pairs from a token list. */
  readonly isValid: boolean;
}
```

`isValid` is deprecated and will be removed in the next major version. To check a single wrapper's validity, use [`useIsConfidentialTokenValid`](./useIsConfidentialTokenValid.md).

{% include "../../.gitbook/includes/query-result.md" %}

## Related

- [useListPairs](./useListPairs.md) -- page-based pagination with metadata support
- [useTokenPairsLength](./useTokenPairsLength.md) -- get total count for pagination bounds
- [useTokenPair](./useTokenPair.md) -- fetch a single pair by index
- [WrappersRegistry](../sdk/WrappersRegistry.md) -- SDK-level `getTokenPairsSlice()` method
