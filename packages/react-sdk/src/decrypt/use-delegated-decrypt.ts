"use client";

import type { ClearValue, EncryptedValue } from "@zama-fhe/sdk";
import { useMutation } from "@tanstack/react-query";
import {
  delegatedDecryptValuesMutationOptions,
  type DelegatedDecryptValuesMutationParams,
} from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";
import { useResetOnWalletAccountChange } from "../utils/wallet-account";

/**
 * Decrypt FHE encrypted values using delegated user credentials.
 * Returns a map of encrypted value → plaintext bigint.
 *
 * @returns A mutation whose `mutate` accepts {@link DelegatedDecryptValuesMutationParams}.
 *
 * @example
 * ```tsx
 * const decrypt = useDelegatedDecryptValues();
 * decrypt.mutate({ encryptedInputs: [{ encryptedValue: "0xEncryptedValue1", contractAddress: "0x..." }], delegatorAddress: "0x..." });
 * // decrypt.data => { "0xEncryptedValue1": 1000n }
 * ```
 */
export function useDelegatedDecryptValues() {
  const sdk = useZamaSDK();
  const mutation = useMutation<
    Record<EncryptedValue, ClearValue>,
    Error,
    DelegatedDecryptValuesMutationParams
  >(delegatedDecryptValuesMutationOptions(sdk));
  useResetOnWalletAccountChange(sdk, mutation.reset);
  return mutation;
}
