"use client";

import { useMutation, type UseMutationOptions } from "@tanstack/react-query";
import type { Address } from "@zama-fhe/sdk";
import { decryptBalanceAsMutationOptions, type DecryptBalanceAsParams } from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";
import { useToken } from "../token/use-token";
import { useResetOnWalletAccountChange } from "../utils/wallet-account";

/**
 * Decrypt another user's confidential balance as a delegate.
 *
 * @param address - Address of the confidential token contract.
 * @param options - React Query mutation options.
 *
 * @example
 * ```tsx
 * const decryptAs = useDecryptBalanceAs("0xToken");
 * decryptAs.mutate({ delegatorAddress: "0xDelegator" });
 * // decryptAs.data => 1000n
 * ```
 */
export function useDecryptBalanceAs(
  address: Address,
  options?: UseMutationOptions<bigint, Error, DecryptBalanceAsParams>,
) {
  const sdk = useZamaSDK();
  const token = useToken(address);

  const mutation = useMutation<bigint, Error, DecryptBalanceAsParams>({
    ...decryptBalanceAsMutationOptions(token),
    ...options,
  });
  useResetOnWalletAccountChange(sdk, mutation.reset);
  return mutation;
}
