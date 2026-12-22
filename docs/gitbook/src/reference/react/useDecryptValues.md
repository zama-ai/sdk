---
title: useDecryptValues
description: Query hook for FHE user decryption. Disabled by default. Enable it to fire, and gate on a cached permit to avoid an unexpected wallet prompt.
---

# useDecryptValues

Query hook for user decryption. **Disabled by default**: pass `enabled` to run it, and gate on a cached permit (via [`useHasPermit`](./useHasPermit.md)) to avoid an unexpected wallet prompt. Checks the persistent decrypt cache first and only hits the relayer for uncached entries.

{% hint style="info" %}
Renamed from `useUserDecrypt` to align with the Zama glossary (prerelease rename). If you were on the old name, update imports to `useDecryptValues`.
{% endhint %}

{% hint style="info" %}
**This is the recommended way to decrypt.** For token balances, prefer [`useConfidentialBalance`](./useConfidentialBalance.md) which handles decryption and caching automatically. Use `useDecryptValues` when your smart contract uses FHE types directly (e.g. a confidential voting contract, a sealed-bid auction, or any non-token contract).
{% endhint %}

## Import

```ts
import { useDecryptValues } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="component.tsx" %}

```tsx
import { useGrantPermit, useHasPermit, useDecryptValues } from "@zama-fhe/react-sdk";

const CONTRACT = "0xYourContract" as const;

function DecryptValue({ encryptedValue }: { encryptedValue: string }) {
  const { mutate: grantPermit, isPending: isGranting } = useGrantPermit();
  const { data: hasPermit } = useHasPermit({ contractAddresses: [CONTRACT] });
  const { data, isPending } = useDecryptValues(
    [{ encryptedValue, contractAddress: CONTRACT }],
    { enabled: !!hasPermit }, // gate: only decrypt once authorized
  );

  if (!hasPermit) {
    return (
      <button onClick={() => grantPermit([CONTRACT])} disabled={isGranting}>
        {isGranting ? "Signing..." : "Authorize"}
      </button>
    );
  }

  if (isPending) return <p>Decrypting...</p>;
  return <output>Value: {data?.[encryptedValue]?.toString()}</output>;
}
```

{% endtab %}
{% endtabs %}

## Parameters

### inputs (first argument)

`DecryptInput[]`

Array of encrypted values to decrypt. Each entry pairs an encrypted value with the address of the contract that owns it. Only entries not yet in the SDK's persistent decrypt cache are sent for decryption. Cached ones are returned immediately, even after a page reload.

```ts
import { type DecryptInput } from "@zama-fhe/sdk";
```

| Field             | Type             | Description                                            |
| ----------------- | ---------------- | ------------------------------------------------------ |
| `encryptedValue`  | `EncryptedValue` | The encrypted value (hex string) to decrypt.           |
| `contractAddress` | `Address`        | Address of the contract that owns the encrypted value. |

Inputs from different contracts can be mixed in a single call: `useDecryptValues` automatically groups them by contract address, splitting each group into one or more decryption requests to stay under the relayer's per-request cleartext-bit budget:

```tsx
const { data } = useDecryptValues(
  [
    { encryptedValue: "0xvalue1...", contractAddress: "0xContractA" },
    { encryptedValue: "0xvalue2...", contractAddress: "0xContractA" },
    { encryptedValue: "0xvalue3...", contractAddress: "0xContractB" },
  ],
  { enabled: true },
);

// data: { "0xvalue1...": 500n, "0xvalue2...": 200n, "0xvalue3...": 1000n }
```

{% hint style="warning" %}
**All contract addresses must be authorized first.** Call `useGrantPermit` with every contract address present in `inputs` before enabling the query. Use `useHasPermit({ contractAddresses })` to check coverage and pass `{ enabled: !!hasPermit }` as the second argument to prevent unexpected wallet prompts.
{% endhint %}

### options (second argument)

`{ enabled?: boolean; type?: FheTypeName } | undefined`, plus the other `useQuery` options except `queryKey` and `queryFn`.

Pass `{ enabled: false }` as the second argument to disable the query.

Pass `type` to state the FHE type every input must have. `data` is then typed for it (`bigint` for `"euint64"`), and a value of another type fails the query with [`EncryptedValueTypeMismatchError`](../sdk/errors.md#encryptedvaluetypemismatcherror) without decrypting anything. `type` is part of the query key. See [Expected FHE type](../sdk/ZamaSDK.md#expected-fhe-type) for each type's clear value and zero value.

```tsx
const { data } = useDecryptValues([{ encryptedValue, contractAddress: CONTRACT }], {
  type: "euint64",
  enabled: !!hasPermit,
});
const amount: bigint | undefined = data?.[encryptedValue];
```

## Return Type

Returns a standard `useQuery` result. `data` resolves to `Record<EncryptedValue, ClearValue>`, a map from each encrypted value to its decrypted plaintext value (`bigint`, `number`, `boolean`, or an address string). With `type`, each value has that type's clear value type.

When all requested inputs are already cached, `data` contains the cached values immediately (no relayer call). Freshly decrypted results are written through the SDK's internal CachingService, scoped by `(signer, contract, encryptedValue)`, so that subsequent renders return instantly, even after a page reload. The cache is cleared on `permits.revokePermits()`, `permits.clear()`, and, by default, on wallet account changes and disconnects. Set `clearCredentialsOnWalletChange: false` on `createConfig` to keep it across account changes: entries are keyed per signer, so switching back to an account serves its cached values again.

{% include ".gitbook/includes/query-result.md" %}

## How It Works

`useDecryptValues` chains two internal queries:

1. **Signer address**: resolves the connected wallet address.
2. **Decrypt**: decrypts for the wallet address in the query key, checking the persistent cache first and calling the relayer for any uncached entries. If the wallet is on another account, the query errors with [`WalletAccountChangedError`](../sdk/errors.md#walletaccountchangederror) instead of decrypting for the new account.

{% hint style="warning" %}
**`useDecryptValues` does not automatically gate on permits.** If permits are not cached when the query fires, the SDK will prompt the user's wallet for a signature. To avoid unexpected popups, gate the query yourself using [`useHasPermit`](./useHasPermit.md):

```tsx
const { data: hasPermit } = useHasPermit({ contractAddresses: ["0xContract"] });
const { data } = useDecryptValues([{ encryptedValue, contractAddress: "0xContract" }], {
  enabled: !!hasPermit,
});
```

This ensures the decrypt query only fires after `useGrantPermit` has been called.
{% endhint %}

## Permit caching

`useDecryptValues` relies on permits acquired via [`useGrantPermit`](./useGrantPermit.md):

- **First `grantPermit()` call**: generates a new transport key pair, creates EIP-712 typed data, and requests a wallet signature. The permits are then cached.
- **Subsequent queries**: reuse the cached permits if they are still valid (not expired).
- **Expiry**: the transport key pair expires after `transportKeyPairTTL` seconds (default: 2592000 = 30 days, configurable via SDK config). Permits expire after `permitTTL` days (default: 30). Once expired, call `grantPermit()` again to generate fresh permits.

This means users only see a wallet signature prompt once per TTL window, even if they decrypt multiple times.

## Related

- [`useGrantPermit`](./useGrantPermit.md): pre-authorize contracts with one wallet signature (required before `useDecryptValues` fires)
- [`useHasPermit`](./useHasPermit.md): check whether permits are cached and cover specific contracts
- [`useConfidentialBalance`](./useConfidentialBalance.md): high-level hook that decrypts token balances with automatic caching
- [`useEncrypt`](./useEncrypt.md): the reverse operation, encrypting a plaintext value for on-chain submission
- [Encrypt & Decrypt guide](../../guides/encrypt-decrypt.md): full walkthrough with end-to-end examples
