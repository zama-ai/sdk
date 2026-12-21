---
title: useConfidentialTokenAddress
description: Look up the confidential token address for a given plain ERC-20 token.
---

# useConfidentialTokenAddress

Looks up the confidential token address for a given plain ERC-20 token address via the on-chain wrappers registry.

## Import

```ts
import { useConfidentialTokenAddress } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="LookupWrapper.tsx" %}

```tsx
import { useConfidentialTokenAddress } from "@zama-fhe/react-sdk";

function LookupWrapper({ tokenAddress }: { tokenAddress: `0x${string}` }) {
  const { data, isLoading, error } = useConfidentialTokenAddress({ tokenAddress });

  if (isLoading) return <p>Looking up...</p>;
  if (error) return <p>Error: {error.message}</p>;
  if (data === undefined) return null;
  if (data === null) return <p>No confidential token registered for this ERC-20</p>;

  return <p>Confidential token: {data}</p>;
}
```

{% endtab %}
{% endtabs %}

## Parameters

### tokenAddress

`Address | undefined`

The plain ERC-20 token address to look up. Pass `undefined` to disable the query.

```ts
useConfidentialTokenAddress({ tokenAddress: "0xUSDC" });
```

## Return Type

The `data` field resolves to `Address | null`: the confidential token, or `null` when no pair is registered or the pair was revoked.

{% include "../../.gitbook/includes/query-result.md" %}

## Related

- [useTokenAddress](./useTokenAddress.md) -- reverse lookup (confidential &rarr; plain)
- [useIsConfidentialTokenValid](./useIsConfidentialTokenValid.md) -- check if a confidential token is valid
- [useWrapperDiscovery](./useWrapperDiscovery.md) -- same query under another name; shares this hook's cache
- [WrappersRegistry](../sdk/WrappersRegistry.md) -- SDK-level `getConfidentialToken()` method
