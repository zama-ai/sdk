---
title: useFinalize
description: Mutation hook that settles a dispatched vault batch.
---

# useFinalize

Mutation hook that settles a dispatched batch with the SDK's signer. Wraps [`VaultClient.finalize`](../sdk/VaultClient.md#finalize).

Any account can send it. You cannot know the result in advance, so give the button a neutral label, and read the batch again once the transaction is mined:

| New `state`  | What happened                                                              | What the user can do                                      |
| ------------ | -------------------------------------------------------------------------- | --------------------------------------------------------- |
| `finalized`  | The batch settled.                                                         | [Claim](./useClaim.md) the payout                         |
| `canceled`   | The batch did not go through, for example because it was settled too late. | [Quit](./useQuit.md) to get the deposit back              |
| `dispatched` | The vault needs more time, for example for a cooldown.                     | Wait until `actions` lists `finalize`, then send it again |

## Import

```ts
import { useFinalize } from "@zama-fhe/react-sdk/vaults";
```

## Usage

{% tabs %}
{% tab title="FinishButton.tsx" %}

```tsx
import { useBatch, useFinalize } from "@zama-fhe/react-sdk/vaults";
import type { BatchRef } from "@zama-fhe/sdk/vaults";

function FinishButton({ batchRef }: { batchRef: BatchRef }) {
  const { data: batch } = useBatch(batchRef);
  const finalize = useFinalize();

  if (batch?.state !== "dispatched" || !batch.actions.includes("finalize")) return null;

  return (
    <button disabled={finalize.isPending} onClick={() => finalize.mutate(batchRef)}>
      Finish this batch
    </button>
  );
}
```

{% endtab %}
{% endtabs %}

## Parameters

```ts
import { type UseVaultMutationOptions } from "@zama-fhe/react-sdk/vaults";
```

{% include ".gitbook/includes/mutation-options.md" %}

## Mutation variables

A [`BatchRef`](../sdk/VaultClient.md#batchref), passed to `mutate` / `mutateAsync`.

### chainId

`number`

The chain of the batch to finalize.

### batcher

`Address`

The batcher of the batch to finalize.

### batchId

`bigint`

The batch to finalize.

```tsx
finalize.mutate({ chainId: 1, batcher: "0xAlphaDeposit", batchId: 7n });
```

**Throws:**

- [`VaultBatchNotDispatchedError`](../sdk/errors.md#vaultbatchnotdispatchederror): the batch is not dispatched, for example because a keeper already finalized it. The error's `state` says which state it is in.
- [`ChainMismatchError`](../sdk/errors.md#chainmismatcherror): the wallet is not on the batch's chain.

## Return Type

The `data` property (after a successful mutation) is a `TransactionResult`: `{ txHash, receipt }`.

When the mutation settles, successful or not, the hook invalidates every vault read and every confidential balance.

{% include ".gitbook/includes/mutation-result.md" %}

## Related

- [Building a vault UI](../../guides/vaults/building-a-ui.md#dispatched): when to offer it
- [useClaim](./useClaim.md): claim once the batch is finalized
