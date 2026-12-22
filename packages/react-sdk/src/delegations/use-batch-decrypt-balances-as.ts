"use client";

import { useMutation, type UseMutationOptions } from "@tanstack/react-query";
import type { BatchBalancesResult, Token } from "@zama-fhe/sdk";
import {
  batchDecryptBalancesAsMutationOptions,
  type BatchDecryptBalancesAsParams,
} from "@zama-fhe/sdk/query";
import { useResetOnWalletAccountChange } from "../utils/wallet-account";

/**
 * Batch decrypt confidential balances as a delegate across multiple tokens.
 *
 * @param tokens - {@link Token} instances to decrypt balances for.
 * @param options - React Query mutation options.
 * @returns Mutation result with `data` as `{ results, errors }`: decrypted
 *   balances and per-token errors, keyed by token address.
 *
 * @example
 * ```tsx
 * const batchDecryptAs = useBatchDecryptBalancesAs(tokens);
 * batchDecryptAs.mutate({
 *   delegatorAddress: "0xDelegator",
 * });
 * // batchDecryptAs.data?.results => Map { "0xTokenA" => 100n }
 * // batchDecryptAs.data?.errors => Map { "0xTokenB" => DelegationNotFoundError }
 * ```
 */
export function useBatchDecryptBalancesAs(
  tokens: Token[],
  options?: UseMutationOptions<BatchBalancesResult, Error, BatchDecryptBalancesAsParams>,
) {
  const mutation = useMutation<BatchBalancesResult, Error, BatchDecryptBalancesAsParams>({
    ...batchDecryptBalancesAsMutationOptions(tokens),
    ...options,
  });
  useResetOnWalletAccountChange(mutation.reset);
  return mutation;
}
