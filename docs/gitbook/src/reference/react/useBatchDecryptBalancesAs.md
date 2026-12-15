---
title: useBatchDecryptBalancesAs
description: Mutation hook that decrypts confidential balances across multiple tokens as a delegate.
---

# useBatchDecryptBalancesAs

Mutation hook that decrypts a delegator's confidential balances across multiple tokens in a single call. Uses `Token.batchDecryptBalancesAs` under the hood with caching, concurrency control, and per-token error handling.

## Import

```ts
import { useBatchDecryptBalancesAs } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="component.tsx" %}

```tsx
import { useMemo } from "react";
import { useBatchDecryptBalancesAs, useZamaSDK } from "@zama-fhe/react-sdk";

function PortfolioBalance({
  tokenAddresses,
  delegatorAddress,
}: {
  tokenAddresses: `0x${string}`[];
  delegatorAddress: `0x${string}`;
}) {
  // Build Token instances using the SDK factory (not hooks: hooks cannot be called in a loop)
  const sdk = useZamaSDK();
  const tokens = useMemo(
    () => tokenAddresses.map((addr) => sdk.createToken(addr)),
    [sdk, tokenAddresses],
  );

  const {
    mutateAsync: batchDecryptAs,
    data: balances,
    isPending,
  } = useBatchDecryptBalancesAs(tokens);

  async function handleDecrypt() {
    await batchDecryptAs({ delegatorAddress });
  }

  return (
    <div>
      <button onClick={handleDecrypt} disabled={isPending}>
        {isPending ? "Decrypting..." : "Decrypt all"}
      </button>
      {balances &&
        Array.from(balances).map(([address, balance]) => (
          <div key={address}>
            {address}: {balance.toString()}
          </div>
        ))}
    </div>
  );
}
```

{% endtab %}
{% endtabs %}

## Parameters

### tokens

`Token[]`

Array of `Token` instances to decrypt balances for. Passed as the first argument to `useBatchDecryptBalancesAs`.

```ts
const { mutateAsync: batchDecryptAs } = useBatchDecryptBalancesAs(tokens);
```

---

{% include ".gitbook/includes/mutation-options.md" %}

## Mutation variables

Passed to `mutate` / `mutateAsync` at call time.

```ts
import { type BatchDecryptAsOptions } from "@zama-fhe/sdk";
```

### delegatorAddress

`Address`

The address that delegated decryption rights.

### encryptedValues

`EncryptedValue[] | undefined`

Pre-fetched encrypted values. When omitted, they are fetched from the chain.

### accountAddress

`Address | undefined`

The address whose on-chain balance to read. Defaults to `delegatorAddress`.

### maxConcurrency

`number | undefined`

Maximum number of concurrent decrypt calls. Default: `Infinity`.

### onError

`(error: Error, address: Address) => bigint`

Called when decryption fails for a single token. Return a fallback value. A failure that affects the whole session, such as a rejected signature or a wallet account switch, still rejects the mutation.

```ts
await batchDecryptAs({
  delegatorAddress: "0xDelegator",
  maxConcurrency: 3,
  onError: (err, addr) => {
    console.error(addr, err);
    return 0n;
  },
});
```

## Return Type

`data` resolves to `Map<Address, bigint>`, a map from each token address to its decrypted balance.

{% include ".gitbook/includes/mutation-result.md" %}

## Related

- [`useDecryptBalanceAs`](./useDecryptBalanceAs.md) -- single-token variant
- [`useDelegationStatus`](./useDelegationStatus.md) -- check delegation status before decrypting
- [Delegated Decryption](../sdk/delegation.md) -- SDK reference
