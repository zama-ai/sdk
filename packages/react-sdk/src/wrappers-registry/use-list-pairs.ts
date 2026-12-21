"use client";

import { useQueryClient } from "@tanstack/react-query";
import type {
  TokenWrapperPair,
  TokenWrapperPairWithMetadata,
  PaginatedResult,
} from "@zama-fhe/sdk";
import { listPairsQueryOptions } from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";
import { useQuery } from "../utils/query";
import { useWrappersRegistryAddress } from "./use-wrappers-registry-address";

/**
 * Fetches paginated token wrapper pairs from the chain's token list, keeping the ones the registry confirms.
 * Listing follows the app's `QueryClient` retry defaults, including per-key ones set with `setQueryDefaults`,
 * or retries up to 3 times when the app sets none, and never retries a {@link ConfigurationError} such as a
 * chain with no token list.
 *
 * @param options - Query options: `page` (1-indexed, default `1`), `pageSize` (default `100`), `metadata` (fetch on-chain metadata for both tokens, default `false`).
 * @returns Query result with `data` as a `PaginatedResult` of pairs.
 * @throws if no token list URL is configured for the chain. {@link ConfigurationError}
 * @throws if the token list cannot be read. {@link TokenListReadFailedError}
 *
 * @example
 * ```tsx
 * const { data, isLoading } = useListPairs({ page: 1, pageSize: 20 });
 * if (data) {
 *   console.log(`${data.total} pairs, showing page ${data.page}`);
 * }
 * ```
 */
export function useListPairs({
  page = 1,
  pageSize = 100,
  metadata = false,
}: { page?: number; pageSize?: number; metadata?: boolean } = {}) {
  const sdk = useZamaSDK();
  const queryClient = useQueryClient();
  const config = { registryAddress: useWrappersRegistryAddress(), page, pageSize, metadata };

  // The factory sets `retry`, which hides the app's defaults from useQuery, so pass them in.
  // Per-key defaults match on the query key, which the factory builds.
  const { queryKey } = listPairsQueryOptions(sdk.registry, config);
  const retry =
    queryClient.getQueryDefaults(queryKey).retry ?? queryClient.getDefaultOptions().queries?.retry;

  // Pass sdk.registry (a lazy singleton) so the class-level TTL cache is shared
  // across all queryFn executions — rather than constructing a new instance each time.
  return useQuery<PaginatedResult<TokenWrapperPair | TokenWrapperPairWithMetadata>>(
    listPairsQueryOptions(sdk.registry, { ...config, retry }),
  );
}
