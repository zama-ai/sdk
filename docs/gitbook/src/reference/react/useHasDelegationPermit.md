---
title: useHasDelegationPermit
description: Query hook that checks whether stored delegation permits from a delegator cover the requested contract addresses.
---

# useHasDelegationPermit

Query hook that checks whether stored delegation permits from a delegator cover the requested contract addresses.

Returns `true` if delegated decrypt operations for `delegatorAddress` can proceed without a wallet prompt, and `false` when no usable delegation permit covers the addresses. The query errors when the stored permits could not be checked.

{% hint style="info" %}
This hook checks only the stored permit, not the on-chain delegation. Use [`useDelegationStatus`](./useDelegationStatus.md) to check that `delegatorAddress` still delegates to the connected wallet.
{% endhint %}

## Import

```ts
import { useHasDelegationPermit } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="DelegateGuard.tsx" %}

```tsx
import { useHasDelegationPermit } from "@zama-fhe/react-sdk";

function DelegateGuard({ delegator, token }: { delegator: `0x${string}`; token: `0x${string}` }) {
  const { data: hasPermit, isLoading } = useHasDelegationPermit({
    contractAddresses: [token],
    delegatorAddress: delegator,
  });

  if (isLoading) return <span>Checking permits...</span>;
  if (!hasPermit) return <span>Sign a delegation permit to decrypt</span>;
  return <span>Delegation permit active</span>;
}
```

{% endtab %}
{% endtabs %}

## Parameters

### contractAddresses

`Address[] | WildcardPermit`: **required**

Contract addresses to check credentials against. Returns `true` only when stored delegation permits for `delegatorAddress` cover **all** specified addresses.

```tsx
const { data: hasPermit } = useHasDelegationPermit({
  contractAddresses: ["0xContractA", "0xContractB"],
  delegatorAddress: "0xDelegator",
});
```

Pass `WILDCARD_PERMIT` instead of a list to check whether a usable [wildcard](../../concepts/permit-model.md#wildcard-v2-permits) delegation permit for `delegatorAddress` is stored. Contract-scoped permits never satisfy it, and neither does a direct (non-delegated) wildcard permit.

```tsx
import { WILDCARD_PERMIT } from "@zama-fhe/sdk";

const { data: hasWildcard } = useHasDelegationPermit({
  contractAddresses: WILDCARD_PERMIT,
  delegatorAddress: "0xDelegator",
});
```

An empty list is a no-op: the query is disabled and `data` stays `undefined`.

### delegatorAddress

`Address | undefined`: **optional**

The address that delegated decryption rights to the connected wallet. The query is disabled while it is `undefined`, so you can call the hook before the delegator is known.

## options

`Omit<UseQueryOptions<boolean>, "queryKey" | "queryFn">`: **optional**

Standard React Query options forwarded to the underlying query. Pass `{ enabled: false }` to mount the hook in an idle state.

## Return Type

```ts
// Returns UseQueryResult<boolean, Error>
```

`data` is a `boolean`:

- `true` -- stored delegation permits for `delegatorAddress` cover all specified addresses.
- `false` -- no usable stored delegation permit covers the addresses: none was signed, it expired (`permitTTL`), it failed the signature check, or the transport key pair is invalid. The SDK evicts an invalid key pair.

The query errors with [`PermitCheckUnavailableError`](../sdk/errors.md#permitcheckunavailableerror) instead of returning `false` when the FHE backend could not check the stored permits. Nothing was removed: show the error and `refetch()` later.

{% include ".gitbook/includes/query-result.md" %}

## Related

- [`useHasPermit`](./useHasPermit.md) -- the same check for a direct permit
- [`useDelegationStatus`](./useDelegationStatus.md) -- check the on-chain delegation
- [`useDelegatedDecryptValues`](./useDelegatedDecryptValues.md) -- decrypt on behalf of a delegator
- [Permit Model](../../concepts/permit-model.md) -- permit lifecycle and TTL configuration
