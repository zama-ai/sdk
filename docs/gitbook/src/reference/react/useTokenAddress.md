---
title: useTokenAddress
description: Reverse lookup -- find the plain ERC-20 address for a given confidential token.
---

# useTokenAddress

Reverse lookup -- finds the plain ERC-20 token address for a given confidential token address by reading the token's `underlying()` and checking the pair against the on-chain wrappers registry.

## Import

```ts
import { useTokenAddress } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="ReverseLookup.tsx" %}

```tsx
import { useTokenAddress } from "@zama-fhe/react-sdk";

function ReverseLookup({ confidentialTokenAddress }: { confidentialTokenAddress: `0x${string}` }) {
  const { data, isLoading, error } = useTokenAddress({ confidentialTokenAddress });

  if (isLoading) return <p>Looking up...</p>;
  if (error) return <p>Error: {error.message}</p>;
  if (!data) return null;

  const [found, plainAddress] = data;

  if (!found) return <p>No underlying ERC-20 found</p>;

  return <p>Underlying ERC-20: {plainAddress}</p>;
}
```

{% endtab %}
{% endtabs %}

## Parameters

### confidentialTokenAddress

`Address | undefined`

The confidential token address to look up. Pass `undefined` to disable the query.

```ts
useTokenAddress({ confidentialTokenAddress: "0xcUSDC" });
```

## Return Type

The `data` field resolves to `readonly [boolean, Address]`:

- `[true, address]` -- registered and valid; `address` is the underlying ERC-20
- `[false, nonZeroAddress]` -- registered but revoked; `address` is the former underlying token. Only registries that are not upgraded yet return this.
- `[false, zeroAddress]` -- no registered pair, or the contract is not a wrapper

{% include "../../.gitbook/includes/query-result.md" %}

## Related

- [useConfidentialTokenAddress](./useConfidentialTokenAddress.md) -- forward lookup (plain &rarr; confidential)
- [useIsConfidentialTokenValid](./useIsConfidentialTokenValid.md) -- check if a confidential token is valid
- [WrappersRegistry](../sdk/WrappersRegistry.md) -- SDK-level `getUnderlyingToken()` method
