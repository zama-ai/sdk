"use client";

import type { UseMutationOptions } from "@tanstack/react-query";
import { useMutation } from "@tanstack/react-query";
import { UnshieldAlreadyFinalizedError, type Address, type TransactionResult } from "@zama-fhe/sdk";
import {
  finalizeUnwrapMutationOptions,
  invalidateAfterUnshield,
  type FinalizeUnwrapParams,
} from "@zama-fhe/sdk/query";
import { useWrappedToken } from "../token/use-wrapped-token";

/**
 * Complete an unwrap by providing the public decryption proof.
 * Call this after an unwrap request has been processed on-chain.
 *
 * Errors are {@link ZamaError} subclasses — use `instanceof` to handle specific failures:
 * - {@link SigningRejectedError} — user rejected the wallet prompt
 * - {@link DecryptionFailedError} — public decryption of the unwrap amount failed
 * - {@link TransactionRevertedError} — on-chain finalize transaction reverted
 * - {@link UnshieldAlreadyFinalizedError}: the request was already finalized, for
 *   example by another tab or account. The funds arrived and this hook refreshed
 *   balances, so treat it as completion
 *
 * @param address - Address of the confidential wrapper contract.
 * @param options - React Query mutation options.
 *
 * @example
 * ```tsx
 * const unwrap = useUnwrap("0xWrapper");
 * const finalize = useFinalizeUnwrap("0xWrapper");
 *
 * async function unshield() {
 *  const result = await unwrap.mutateAsync({ amount: 500n });
 *  await finalize.mutateAsync(result);
 * }
 * ```
 */
export function useFinalizeUnwrap(
  address: Address,
  options?: UseMutationOptions<TransactionResult, Error, FinalizeUnwrapParams, Address>,
) {
  const token = useWrappedToken(address);

  return useMutation<TransactionResult, Error, FinalizeUnwrapParams, Address>({
    ...finalizeUnwrapMutationOptions(token),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      options?.onSuccess?.(data, variables, onMutateResult, context);
      invalidateAfterUnshield(context.client, token.address);
    },
    onError: (error, variables, onMutateResult, context) => {
      options?.onError?.(error, variables, onMutateResult, context);
      if (error instanceof UnshieldAlreadyFinalizedError) {
        invalidateAfterUnshield(context.client, token.address);
      }
    },
  });
}
