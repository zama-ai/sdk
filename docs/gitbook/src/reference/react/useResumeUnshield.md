---
title: useResumeUnshield
description: Mutation hook that resumes an unshield interrupted between unwrap and finalize steps.
---

# useResumeUnshield

Mutation hook that resumes an unshield interrupted between the unwrap and finalize steps (e.g. the user closed the page mid-flow).

## Import

```ts
import { useResumeUnshield, useWrappedToken } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="component.tsx" %}

```tsx
import { usePendingUnshield, useResumeUnshield } from "@zama-fhe/react-sdk";
import type { Address } from "@zama-fhe/sdk";

function ResumeUnshieldGuard({
  wrapperAddress,
  children,
}: {
  wrapperAddress: Address;
  children: React.ReactNode;
}) {
  // After a resume the query refetches and shows the next pending unshield, if any.
  const { data: unwrapTxHash } = usePendingUnshield(wrapperAddress);
  const { mutate: resumeUnshield } = useResumeUnshield(wrapperAddress);

  if (unwrapTxHash) {
    // Finalize on user action, not on load — never trigger a wallet tx unprompted.
    return <button onClick={() => resumeUnshield({ unwrapTxHash })}>Resume unshield</button>;
  }

  return children;
}
```

{% endtab %}
{% tab title="config.ts" %}

```ts
// config.ts
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { web } from "@zama-fhe/sdk/web";
import { sepolia } from "@zama-fhe/sdk/chains";
import type { FheChain } from "@zama-fhe/sdk/chains";
import { config as wagmiConfig } from "./wagmi";

const mySepolia = {
  ...sepolia,
  relayerUrl: "https://your-app.com/api/relayer/11155111",
} as const satisfies FheChain;

export const zamaConfig = createZamaConfig({
  chains: [mySepolia],
  wagmiConfig,
  relayers: { [mySepolia.id]: web() },
});

// In your app layout:
// <ZamaProvider config={zamaConfig}>
//   <App />
// </ZamaProvider>
```

{% endtab %}
{% endtabs %}

## Parameters

### address

`Address`

Address of the confidential wrapper contract. Passed positionally as the first argument.

```ts
const { mutateAsync: resumeUnshield } = useResumeUnshield("0xWrapper");
```

---

{% include ".gitbook/includes/mutation-options.md" %}

## Mutation variables

Passed to `mutate` / `mutateAsync` at call time.

### unwrapTxHash

`Hex`

Transaction hash of the original unwrap transaction. Retrieved via `WrappedToken.getPendingUnshield()` (see [useWrappedToken](./useWrappedToken.md)).

```ts
await resumeUnshield({ unwrapTxHash: "0xabc..." });
```

## Recovery pattern

The SDK saves the unwrap tx hash for you (see [Handle interrupted unshields](../../guides/unshield-tokens.md#4-handle-interrupted-unshields)), so recovery is two steps:

1. **[`usePendingUnshield(tokenAddress)`](./usePendingUnshield.md)**: returns the oldest stored unwrap tx hash (or `null` if none is pending); after a resume it refetches and returns the next one.
2. **`resumeUnshield({ unwrapTxHash })`** — picks up from the finalize step using the unwrap receipt, then clears the persisted state on success (the query invalidates automatically).

Run this check on mount to handle any session that was interrupted. Resuming is intentionally caller-driven — prompt the user rather than finalizing on load, so you never trigger a wallet transaction they did not initiate.

{% hint style="warning" %}
**An already-finalized resume is not a failure.** If the unwrap request was already finalized (another tab, a double click, a third party), the mutation fails with [`UnshieldAlreadyFinalizedError`](../sdk/errors.md#unshieldalreadyfinalizederror). The funds already arrived. The SDK clears the persisted state and the hook invalidates the pending-unshield and balance queries, so the resume prompt disappears on its own. Treat the error as completion; do not retry.

If the unwrap reverted, or was mined without opening an unwrap request from this wrapper, the mutation fails with [`TransactionRevertedError`](../sdk/errors.md#transactionrevertederror). The SDK clears that entry and the hook invalidates the pending-unshield query, so the prompt moves on to the next pending unshield, if any.

If the unwrap has no receipt (still pending, or dropped or replaced so this hash is never mined), the mutation fails at once with [`UnwrapNotMinedError`](../sdk/errors.md#unwrapnotminederror). The SDK keeps the entry. Retry later.

If the unwrap receipt could not be read (for example an RPC error), the mutation fails with [`TransactionOutcomeUnknownError`](../sdk/errors.md#transactionoutcomeunknownerror). The SDK keeps the entry. Retry later.
{% endhint %}

{% hint style="info" %}
The SDK persists and clears the pending-unshield state for you. If you bypass `resumeUnshield` and orchestrate `unwrap` + `finalizeUnwrap` (via the `useUnwrap` / `useFinalizeUnwrap` hooks) yourself, manage your own persistence between the two phases.
{% endhint %}

## Return Type

`data` resolves to `{ txHash: Hex, receipt: TransactionReceipt }`.

On success and on `UnshieldAlreadyFinalizedError`, the hook invalidates the confidential balance, underlying allowance, pending-unshield and wagmi balance queries.

{% include ".gitbook/includes/mutation-result.md" %}

## Related

- [usePendingUnshield](./usePendingUnshield.md) — detect an interrupted unshield to resume
- [useUnshield](./useUnshield.md) — standard unshield (handles both steps automatically)
- [useUnshieldAll](./useUnshieldAll.md) — unshield the entire balance
- [WrappedToken.resumeUnshield](../sdk/WrappedToken.md#resumeunshield) — imperative equivalent on the `WrappedToken` class
