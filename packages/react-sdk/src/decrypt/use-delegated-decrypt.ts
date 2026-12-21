"use client";

import type { ClearValueOf, DecryptTypeOptions, EncryptedValue, FheTypeName } from "@zama-fhe/sdk";
import { useMutation } from "@tanstack/react-query";
import {
  delegatedDecryptValuesMutationOptions,
  type DelegatedDecryptValuesMutationParams,
} from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";
import { useResetOnWalletAccountChange } from "../utils/wallet-account";

/**
 * Decrypt FHE encrypted values using delegated user credentials.
 * Pass `type` to check every value's FHE type before decrypting and to type `data` accordingly.
 *
 * @returns A mutation whose `mutate` accepts {@link DelegatedDecryptValuesMutationParams} and whose
 *   `data` maps each encrypted value to its clear value.
 *
 * @example
 * ```tsx
 * const decrypt = useDelegatedDecryptValues({ type: "euint64" });
 * decrypt.mutate({ encryptedInputs: [{ encryptedValue: "0xEncryptedValue1", contractAddress: "0x..." }], delegatorAddress: "0x..." });
 * // decrypt.data => { "0xEncryptedValue1": 1000n }
 * ```
 */
export function useDelegatedDecryptValues<T extends FheTypeName | undefined = undefined>(
  options: DecryptTypeOptions<T> = {},
) {
  const sdk = useZamaSDK();
  const mutation = useMutation<
    Record<EncryptedValue, ClearValueOf<T>>,
    Error,
    DelegatedDecryptValuesMutationParams
  >(delegatedDecryptValuesMutationOptions(sdk, options));
  useResetOnWalletAccountChange(mutation.reset);
  return mutation;
}
