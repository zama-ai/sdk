import type {
  MutationFunctionContext,
  QueryClient,
  QueryKey,
  UseMutationOptions,
} from "@tanstack/react-query";
import type { Address, TransactionResult } from "@zama-fhe/sdk";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";

type BalanceDeltaMode = "add" | "subtract";
export type OptimisticBalanceSnapshot = [QueryKey, bigint | undefined][];

export async function applyOptimisticBalanceDelta({
  queryClient,
  tokenAddress,
  amount,
  mode,
}: {
  queryClient: QueryClient;
  tokenAddress: Address;
  amount: bigint;
  mode: BalanceDeltaMode;
}): Promise<OptimisticBalanceSnapshot> {
  const balanceKey = zamaQueryKeys.confidentialBalance.token(tokenAddress);
  await queryClient.cancelQueries({ queryKey: balanceKey });
  const previous = queryClient.getQueriesData<bigint>({ queryKey: balanceKey });
  for (const [key, value] of previous) {
    if (value === undefined) {
      continue;
    }
    // Temporary optimistic underflow (`amount > value`) is acceptable because
    // settlement invalidates and rewrites this cache entry.
    queryClient.setQueryData(key, mode === "add" ? value + amount : value - amount);
  }
  return previous;
}

export function rollbackOptimisticBalanceDelta(
  queryClient: QueryClient,
  snapshot: OptimisticBalanceSnapshot,
) {
  for (const [key, value] of snapshot) {
    queryClient.setQueryData(key, value);
  }
}

// Keyed by the context object TanStack creates once per mutation run and passes to every callback.
// Module-level because a rerender mid-mutation replaces the callbacks.
const snapshots = new WeakMap<MutationFunctionContext, OptimisticBalanceSnapshot>();

/**
 * Build the mutation callbacks of a hook that changes a confidential balance.
 * Wraps the caller's callbacks with the optimistic update, its rollback, and cache invalidation,
 * and returns overrides ready to spread into `useMutation`.
 */
export function optimisticBalanceCallbacks<TParams extends { amount: bigint }, TContext>({
  optimistic,
  mode,
  tokenAddress,
  queryClient,
  invalidate,
  options,
}: {
  optimistic: boolean | undefined;
  mode: BalanceDeltaMode;
  tokenAddress: Address;
  queryClient: QueryClient;
  invalidate: (queryClient: QueryClient, tokenAddress: Address) => void;
  options: UseMutationOptions<TransactionResult, Error, TParams, TContext> | undefined;
}): Pick<
  UseMutationOptions<TransactionResult, Error, TParams, TContext>,
  "onMutate" | "onError" | "onSuccess" | "onSettled"
> {
  return {
    onMutate: optimistic
      ? async (variables, context) => {
          const snapshot = await applyOptimisticBalanceDelta({
            queryClient,
            tokenAddress,
            amount: variables.amount,
            mode,
          });
          snapshots.set(context, snapshot);
          // Without a caller `onMutate` the context is undefined, as in TanStack itself.
          return (await options?.onMutate?.(variables, context)) as TContext;
        }
      : options?.onMutate,
    onError: (error, variables, callerContext, context) => {
      const snapshot = snapshots.get(context);
      try {
        if (snapshot) {
          rollbackOptimisticBalanceDelta(queryClient, snapshot);
        }
      } finally {
        options?.onError?.(error, variables, callerContext, context);
      }
    },
    onSuccess: (data, variables, callerContext, context) => {
      options?.onSuccess?.(data, variables, callerContext, context);
      invalidate(context.client, tokenAddress);
    },
    onSettled: (data, error, variables, callerContext, context) => {
      options?.onSettled?.(data, error, variables, callerContext, context);
    },
  };
}
