"use client";

import { useMutation } from "@tanstack/react-query";
import type { ClearValue, DecryptPublicValuesWithProofResult, EncryptedValue } from "@zama-fhe/sdk";
import {
  decryptPublicValuesMutationOptions,
  decryptPublicValuesWithProofMutationOptions,
} from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";

/**
 * Decrypt FHE encrypted values using the network public key (no credential needed).
 * The SDK caches each clear value in `storage`, so a later call asks the relayer
 * only for the values it has not seen.
 *
 * @returns A mutation whose `mutate` accepts an array of encrypted values and whose `data` maps each encrypted value to its clear value.
 *
 * @example
 * ```tsx
 * const decryptPublicValues = useDecryptPublicValues();
 * decryptPublicValues.mutate(["0xEncryptedValue1", "0xEncryptedValue2"]);
 * // decryptPublicValues.data => { "0xEncryptedValue1": 500n, ... }
 * ```
 */
export function useDecryptPublicValues() {
  const sdk = useZamaSDK();
  return useMutation<Record<EncryptedValue, ClearValue>, Error, EncryptedValue[]>(
    decryptPublicValuesMutationOptions(sdk),
  );
}

/**
 * Decrypt FHE encrypted values using the network public key, with the decryption
 * proof to send to a contract. Always calls the relayer without reading cached values;
 * the clear values are still cached for {@link useDecryptPublicValues}.
 *
 * @returns A mutation whose `mutate` accepts an array of encrypted values and whose `data` holds `clearValues`, `decryptionProof` and `abiEncodedClearValues`.
 *
 * @example
 * ```tsx
 * const decrypt = useDecryptPublicValuesWithProof();
 * decrypt.mutate(["0xEncryptedValue1"]);
 * // decrypt.data => { clearValues, decryptionProof, abiEncodedClearValues }
 * ```
 */
export function useDecryptPublicValuesWithProof() {
  const sdk = useZamaSDK();
  return useMutation<DecryptPublicValuesWithProofResult, Error, EncryptedValue[]>(
    decryptPublicValuesWithProofMutationOptions(sdk),
  );
}
