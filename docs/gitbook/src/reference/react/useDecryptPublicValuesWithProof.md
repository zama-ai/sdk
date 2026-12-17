---
title: useDecryptPublicValuesWithProof
description: Mutation hook that publicly decrypts FHE values and returns the KMS decryption proof for on-chain verification.
---

# useDecryptPublicValuesWithProof

Mutation hook that decrypts FHE encrypted values using the network public key and returns the decryption proof. Use it when you send the result to a contract that verifies the decryption, such as `finalizeUnwrap`. A proof only verifies for the exact list it was issued for, so every call asks the relayer. The SDK still caches each clear value for later [`useDecryptPublicValues`](./useDecryptPublicValues.md) calls.

To display values only, use [`useDecryptPublicValues`](./useDecryptPublicValues.md).

## Import

```ts
import { useDecryptPublicValuesWithProof } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="component.tsx" %}

```tsx
import { useDecryptPublicValuesWithProof } from "@zama-fhe/react-sdk";

function ProveResult({ encryptedValues }: { encryptedValues: string[] }) {
  const {
    mutate: decryptPublicValuesWithProof,
    data,
    isPending,
  } = useDecryptPublicValuesWithProof();

  return (
    <div>
      <button onClick={() => decryptPublicValuesWithProof(encryptedValues)} disabled={isPending}>
        {isPending ? "Decrypting..." : "Get proof"}
      </button>
      {data && <output>{data.decryptionProof}</output>}
    </div>
  );
}
```

{% endtab %}
{% endtabs %}

## Parameters

This hook takes no arguments.

---

{% include ".gitbook/includes/mutation-options.md" %}

## Mutation variables

The function passed to `mutate` / `mutateAsync` accepts:

### encryptedValues (first argument)

`EncryptedValue[]`

Array of encrypted values (hex strings) to decrypt with the network public key.

```ts
import { type EncryptedValue } from "@zama-fhe/sdk";
```

```ts
decryptPublicValuesWithProof(["0xEncryptedValue1", "0xEncryptedValue2"]);
```

## Return Type

```ts
import { type DecryptPublicValuesWithProofResult } from "@zama-fhe/sdk";
```

The `data` property (after a successful mutation) is a `DecryptPublicValuesWithProofResult`:

| Field                   | Type                                 | Description                                                       |
| ----------------------- | ------------------------------------ | ----------------------------------------------------------------- |
| `clearValues`           | `Record<EncryptedValue, ClearValue>` | Decrypted clear-text values keyed by their encrypted value.       |
| `abiEncodedClearValues` | `Hex`                                | The clear values ABI-encoded, as passed to on-chain verification. |
| `decryptionProof`       | `Hex`                                | KMS signature proving the decryption is authentic.                |

```ts
// data.clearValues => { "0xEncryptedValue1": 500n, ... }
```

{% include ".gitbook/includes/mutation-result.md" %}

## Related

- [useDecryptPublicValues](./useDecryptPublicValues.md) -- cached public decryption without the proof
- [useDecryptValues](./useDecryptValues.md) -- user decryption (requires a permit / wallet signature)
- [Encrypt & Decrypt guide](../../guides/encrypt-decrypt.md) -- full walkthrough with end-to-end examples
