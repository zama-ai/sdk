---
title: useTokenPair
description: Deprecated. Fetch a single token wrapper pair by index from the chain's token list.
---

# useTokenPair

{% hint style="warning" %}
**Deprecated.** Use [useListPairs](./useListPairs.md) instead. It will be removed in the next major version.
{% endhint %}

Fetches a single token wrapper pair by its zero-based index, from the chain's token list, or the registry's on-chain enumeration when the chain has no list.

## Import

```ts
import { useTokenPair } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="SinglePair.tsx" %}

```tsx
import { useTokenPair } from "@zama-fhe/react-sdk";

function SinglePair({ index }: { index: bigint }) {
  const { data: pair, isLoading, error } = useTokenPair({ index });

  if (isLoading) return <p>Loading...</p>;
  if (error) return <p>Error: {error.message}</p>;
  if (!pair) return null;

  return (
    <div>
      <p>ERC-20: {pair.tokenAddress}</p>
      <p>Confidential: {pair.confidentialTokenAddress}</p>
    </div>
  );
}
```

{% endtab %}
{% endtabs %}

## Parameters

### index

`bigint | undefined`

Zero-based pair index. Pass `undefined` to disable the query.

```ts
useTokenPair({ index: 0n });
```

## Return Type

The `data` field resolves to `TokenWrapperPair`:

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

- [useTokenPairsLength](./useTokenPairsLength.md) -- get total count to know valid indices
- [useTokenPairsSlice](./useTokenPairsSlice.md) -- fetch a range of pairs
- [WrappersRegistry](../sdk/WrappersRegistry.md) -- SDK-level `getTokenPair()` method
