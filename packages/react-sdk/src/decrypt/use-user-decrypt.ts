"use client";

import type { UseQueryOptions } from "@tanstack/react-query";
import type { DecryptTypeOptions, FheTypeName } from "@zama-fhe/sdk";
import type { DecryptInput, DecryptResult } from "@zama-fhe/sdk/query";
import { decryptValuesQueryOptions } from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";
import { useQuery } from "../utils/query";
import { useWalletAccount } from "../utils/wallet-account";

/**
 * React hook for FHE user decryption. Thin wrapper around
 * `decryptValuesQueryOptions` with `useQuery` semantics.
 *
 * Pass `type` to check every value's FHE type before decrypting and to type `data`
 * accordingly; a value of another type fails the query with `EncryptedValueTypeMismatchError`.
 *
 * @returns Query result with `data` mapping each encrypted value to its clear value.
 *
 * @example
 * ```tsx
 * const { data } = useDecryptValues([{ encryptedValue, contractAddress }], {
 *   type: "euint64",
 *   enabled: true,
 * });
 * // data?.[encryptedValue] is a bigint
 * ```
 */
export function useDecryptValues<T extends FheTypeName | undefined = undefined>(
  inputs: DecryptInput[],
  options?: Omit<UseQueryOptions<DecryptResult<T>>, "queryKey" | "queryFn"> & DecryptTypeOptions<T>,
) {
  const sdk = useZamaSDK();
  const walletAccount = useWalletAccount(sdk);
  const { type, ...queryOptions } = options ?? {};
  const queryOpts = decryptValuesQueryOptions(sdk, inputs, { walletAccount }, { type });
  return useQuery<DecryptResult<T>>({
    ...queryOpts,
    ...queryOptions,
    enabled: queryOpts.enabled && (queryOptions.enabled ?? false),
  });
}

/** Return type of {@link useDecryptValues}. */
export type UseDecryptValuesResult<T extends FheTypeName | undefined = undefined> = ReturnType<
  typeof useDecryptValues<T>
>;
