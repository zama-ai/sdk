"use client";

import { useMutation, type UseMutationOptions } from "@tanstack/react-query";
import type { Address, Token } from "@zama-fhe/sdk";
import {
  batchDecryptBalancesAsMutationOptions,
  type BatchDecryptBalancesAsParams,
} from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";
import { useResetOnWalletAccountChange } from "../utils/wallet-account";

/**
 * Batch decrypt confidential balances as a delegate across multiple tokens.
 *
 * @param tokens - {@link Token} instances to decrypt balances for.
 * @param options - React Query mutation options.
 *
 * @example
 * ```tsx
 * const batchDecryptAs = useBatchDecryptBalancesAs(tokens);
 * batchDecryptAs.mutate({
 *   delegatorAddress: "0xDelegator",
 * });
 * // batchDecryptAs.data => Map { "0xTokenA" => 100n, "0xTokenB" => 200n }
 * ```
 */
export function useBatchDecryptBalancesAs(
  tokens: Token[],
  options?: UseMutationOptions<Map<Address, bigint>, Error, BatchDecryptBalancesAsParams>,
) {
  const sdk = useZamaSDK();
  const mutation = useMutation<Map<Address, bigint>, Error, BatchDecryptBalancesAsParams>({
    ...batchDecryptBalancesAsMutationOptions(tokens),
    ...options,
  });
  useResetOnWalletAccountChange(sdk, mutation.reset);
  return mutation;
}
