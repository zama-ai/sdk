---
title: useDecryptPublicValues
description: Mutation hook that publicly decrypts FHE values and caches each clear value in storage, with no credential required.
---

# useDecryptPublicValues

Mutation hook that decrypts FHE encrypted values marked publicly decryptable on-chain. Unlike [`useDecryptValues`](./useDecryptValues.md), this requires no permit or wallet signature. Each clear value is cached in `storage`, so subsequent calls only hit the relayer for uncached values.

If you need a KMS decryption proof for on-chain verification, use [`useDecryptPublicValuesWithProof`](./useDecryptPublicValuesWithProof.md) instead.

## Import

```ts
import { useDecryptPublicValues } from "@zama-fhe/react-sdk";
```

## Usage

{% tabs %}
{% tab title="component.tsx" %}

```tsx
import { type EncryptedValue } from "@zama-fhe/sdk";
import { useDecryptPublicValues } from "@zama-fhe/react-sdk";

function RevealResult({ encryptedValues }: { encryptedValues: EncryptedValue[] }) {
  const { mutate: decryptPublicValues, data, isPending } = useDecryptPublicValues();

  return (
    <div>
      <button onClick={() => decryptPublicValues(encryptedValues)} disabled={isPending}>
        {isPending ? "Decrypting..." : "Reveal"}
      </button>
      {data && <output>{Object.values(data).map(String).join(", ")}</output>}
    </div>
  );
}
```

{% endtab %}
{% endtabs %}

## Parameters

### options

`{ type?: FheTypeName } | undefined`

Pass `type` to state the FHE type every value must have. `data` is then typed for it, and a value of another type fails the mutation with [`EncryptedValueTypeMismatchError`](../sdk/errors.md#encryptedvaluetypemismatcherror) without decrypting anything. See [Expected FHE type](../sdk/ZamaSDK.md#expected-fhe-type).

```tsx
const { mutate: decryptPublicValues, data } = useDecryptPublicValues({ type: "ebool" });
// data?.[encryptedValue] is a boolean
```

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
decryptPublicValues(["0xEncryptedValue1", "0xEncryptedValue2"]);
```

## Return Type

The `data` property (after a successful mutation) is a `Record<EncryptedValue, ClearValue>`: the decrypted clear-text values keyed by their encrypted value. With `type`, each value has that type's clear value type.

```ts
// data => { "0xEncryptedValue1": 500n, ... }
```

{% include ".gitbook/includes/mutation-result.md" %}

## Related

- [useDecryptPublicValuesWithProof](./useDecryptPublicValuesWithProof.md) -- public decryption with the proof for on-chain verification
- [useDecryptValues](./useDecryptValues.md) -- user decryption (requires a permit / wallet signature)
- [useDelegatedDecryptValues](./useDelegatedDecryptValues.md) -- decrypt using delegated user credentials
- [Encrypt & Decrypt guide](../../guides/encrypt-decrypt.md) -- full walkthrough with end-to-end examples
