---
title: useTokenPairsRegistry
description: Deprecated. Fetch all token wrapper pairs from the chain's token list.
---

# useTokenPairsRegistry

{% hint style="warning" %}
**Deprecated.** Use [useListPairs](./useListPairs.md) instead. It will be removed in the next major version.
{% endhint %}

Fetches all token wrapper pairs on the current chain in a single call, from the chain's token list, or the registry's on-chain enumeration when the chain has no list.

## Import

```ts
import { useTokenPairsRegistry } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="AllPairs.tsx" %}

```tsx
import { useTokenPairsRegistry } from "@zama-fhe/react-sdk";

function AllPairs() {
  const { data: pairs, isLoading, error } = useTokenPairsRegistry();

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

This hook takes no parameters. The registry address is resolved automatically from the connected chain.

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

- [useListPairs](./useListPairs.md) -- paginated listing with optional metadata
- [useTokenPairsLength](./useTokenPairsLength.md) -- get total count without fetching pairs
- [WrappersRegistry](../sdk/WrappersRegistry.md) -- SDK-level `getTokenPairs()` method
