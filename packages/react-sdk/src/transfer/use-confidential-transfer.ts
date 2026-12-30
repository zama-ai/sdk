"use client";

import {
  useMutation,
  useQueryClient,
  type UseMutationOptions,
  type UseMutationResult,
} from "@tanstack/react-query";
import type { Address, TransactionResult } from "@zama-fhe/sdk";
import {
  confidentialTransferMutationOptions,
  invalidateAfterTransfer,
  type ConfidentialTransferParams,
} from "@zama-fhe/sdk/query";
import { optimisticBalanceCallbacks } from "../balance/optimistic-balance-update";
import { useToken } from "../token/use-token";

/** Configuration for {@link useConfidentialTransfer}. */
export interface UseConfidentialTransferConfig {
  /** Address of the confidential token contract. */
  address: Address;
  /**
   * When `true`, optimistically subtracts the transfer amount from cached balance
   * before the transaction confirms. Rolls back on error.
   * @defaultValue false
   */
  optimistic?: boolean;
}

/**
 * Encrypt and send a confidential transfer. Invalidates balance caches on success.
 *
 * Errors are {@link ZamaError} subclasses — use `instanceof` to handle specific failures:
 * - {@link SigningRejectedError} — user rejected the wallet prompt
 * - {@link EncryptionFailedError} — FHE encryption failed
 * - {@link TransactionRevertedError} — on-chain transaction reverted
 *
 * @param config - Token address (and optional wrapper) identifying the token.
 *   Set `optimistic: true` to subtract the amount from the cached balance immediately.
 * @param options - React Query mutation options.
 *
 * @example
 * ```tsx
 * const transfer = useConfidentialTransfer({
 *   address: "0xToken",
 *   optimistic: true,
 * });
 * transfer.mutate(
 *   { to: "0xRecipient", amount: 1000n },
 *   {
 *     onError: (error) => {
 *       if (error instanceof SigningRejectedError) {
 *         // user cancelled — no action needed
 *       }
 *     },
 *   },
 * );
 * ```
 */
export function useConfidentialTransfer<TContext = unknown>(
  config: UseConfidentialTransferConfig,
  options?: UseMutationOptions<TransactionResult, Error, ConfidentialTransferParams, TContext>,
): UseMutationResult<TransactionResult, Error, ConfidentialTransferParams, TContext> {
  const token = useToken(config.address);
  const queryClient = useQueryClient();

  return useMutation({
    ...confidentialTransferMutationOptions(token),
    ...options,
    ...optimisticBalanceCallbacks({
      optimistic: config.optimistic,
      mode: "subtract",
      tokenAddress: token.address,
      queryClient,
      invalidate: invalidateAfterTransfer,
      options,
    }),
  });
}
