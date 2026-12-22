"use client";

import { useMutation } from "@tanstack/react-query";
import type {
  ClearValueOf,
  DecryptPublicValuesWithProofResult,
  DecryptTypeOptions,
  EncryptedValue,
  FheTypeName,
} from "@zama-fhe/sdk";
import {
  decryptPublicValuesMutationOptions,
  decryptPublicValuesWithProofMutationOptions,
} from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";

/**
 * Decrypt publicly-decryptable FHE encrypted values with no permit or wallet
 * signature required. Each clear value is cached in `storage`, so subsequent
 * calls only hit the relayer for uncached values. Pass `type` to check every value's FHE type
 * before decrypting and to type `data` accordingly.
 *
 * @returns A mutation whose `mutate` accepts an array of encrypted values and whose `data` maps each encrypted value to its clear value.
 *
 * @example
 * ```tsx
 * const decryptPublicValues = useDecryptPublicValues({ type: "euint64" });
 * decryptPublicValues.mutate(["0xEncryptedValue1", "0xEncryptedValue2"]);
 * // decryptPublicValues.data => { "0xEncryptedValue1": 500n, ... }
 * ```
 */
export function useDecryptPublicValues<T extends FheTypeName | undefined = undefined>(
  options: DecryptTypeOptions<T> = {},
) {
  const sdk = useZamaSDK();
  return useMutation<Record<EncryptedValue, ClearValueOf<T>>, Error, EncryptedValue[]>(
    decryptPublicValuesMutationOptions(sdk, options),
  );
}

/**
 * Decrypt publicly-decryptable FHE encrypted values and return the KMS
 * decryption proof for on-chain verification. Always calls the relayer (proofs
 * are not cached), while still caching each clear value for
 * {@link useDecryptPublicValues}.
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
