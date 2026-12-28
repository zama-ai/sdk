---
title: useHasPermit
description: Query hook that checks whether stored permits cover the requested contract addresses.
---

# useHasPermit

Query hook that checks whether stored permits cover the requested contract addresses.

Returns `true` if decrypt operations can proceed without a wallet prompt, and `false` when no usable permit covers the addresses. The query errors when the stored permits could not be checked.

## Import

```ts
import { useHasPermit } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="AuthGuard.tsx" %}

```tsx
import { useHasPermit, useGrantPermit } from "@zama-fhe/react-sdk";

const CONTRACTS = ["0xTokenA", "0xTokenB"] as const;

function AuthGuard() {
  const { data: hasPermit, isLoading } = useHasPermit({ contractAddresses: [...CONTRACTS] });
  const { mutateAsync: grantPermit } = useGrantPermit();

  if (isLoading) return <span>Checking permits...</span>;

  if (!hasPermit) {
    return <button onClick={() => grantPermit([...CONTRACTS])}>Authorize wallet</button>;
  }

  return <span>Permits active: decrypts will not prompt the wallet</span>;
}
```

{% endtab %}
{% tab title="Gated decrypt" %}

```tsx
import { useHasPermit, useGrantPermit, useDecryptValues } from "@zama-fhe/react-sdk";

function GatedDecrypt({
  encryptedValue,
  contractAddress,
}: {
  encryptedValue: string;
  contractAddress: `0x${string}`;
}) {
  const { data: hasPermit } = useHasPermit({ contractAddresses: [contractAddress] });
  const { mutateAsync: grantPermit } = useGrantPermit();
  const { data, isPending } = useDecryptValues(
    [{ encryptedValue, contractAddress }],
    { enabled: !!hasPermit }, // only decrypt once authorized
  );

  if (!hasPermit) {
    return <button onClick={() => grantPermit([contractAddress])}>Authorize</button>;
  }

  if (isPending) return <span>Decrypting...</span>;
  return <output>{data?.[encryptedValue]?.toString()}</output>;
}
```

{% endtab %}
{% endtabs %}

## Parameters

### contractAddresses

`Address[] | WildcardPermit`: **required**

Contract addresses to check credentials against. Returns `true` only when stored permits cover **all** specified addresses.

```tsx
const { data: hasPermit } = useHasPermit({ contractAddresses: ["0xContractA", "0xContractB"] });
```

Pass `WILDCARD_PERMIT` instead of a list to check whether a usable [wildcard permit](../../concepts/permit-model.md#wildcard-v2-permits) is stored. Contract-scoped permits never satisfy it, however many contracts they cover.

```tsx
import { WILDCARD_PERMIT } from "@zama-fhe/sdk";

const { data: hasWildcard } = useHasPermit({ contractAddresses: WILDCARD_PERMIT });
```

An empty list is a no-op: the query is disabled and `data` stays `undefined`, so you can call the hook unconditionally even when there is nothing to check yet.

## options

`Omit<UseQueryOptions<boolean>, "queryKey" | "queryFn">`: **optional**

Standard React Query options forwarded to the underlying query. Pass `{ enabled: false }` to mount the hook in an idle state (no work, no signature while disabled).

{% hint style="warning" %}
**You must gate decrypt queries yourself.** `useDecryptValues` does not automatically wait for permits: if you call it before `useGrantPermit`, the user sees an unexpected wallet popup. Use `useHasPermit` to conditionally enable the decrypt query via `{ enabled: !!hasPermit }` as the second argument, or conditionally render the decrypt component only when `hasPermit` is `true`.
{% endhint %}

## Return Type

```ts
// Returns UseQueryResult<boolean, Error>
```

`data` is a `boolean`:

- `true` -- stored permits cover all specified addresses; decrypts will not prompt the wallet.
- `false` -- no usable stored permit covers the addresses: none was signed, it expired (`permitTTL`), it failed the signature check, or the transport key pair is invalid. The SDK evicts an invalid key pair. Call [`useGrantPermit`](./useGrantPermit.md) to authorize, which signs a permit for a new key pair when the old one was evicted.

The query errors with [`PermitCheckUnavailableError`](../sdk/errors.md#permitcheckunavailableerror) instead of returning `false` when the FHE backend could not check the stored permits. Nothing was removed, and granting would fail the same way: show the error and `refetch()` later instead of offering to grant.

{% include ".gitbook/includes/query-result.md" %}

## Related

- [Avoid blind-sign wallet popups](../../guides/encrypt-decrypt.md#gating-useconfidentialbalance) -- gating balance queries to avoid blind-sign popups
- [`useGrantPermit`](./useGrantPermit.md) -- pre-authorize contracts with one wallet signature
- [`useHasDelegationPermit`](./useHasDelegationPermit.md) -- the same check for a delegation permit
- [`useRevokePermits`](./useRevokePermits.md) -- revoke permits
- [Permit Model](../../concepts/permit-model.md) -- permit lifecycle and TTL configuration
