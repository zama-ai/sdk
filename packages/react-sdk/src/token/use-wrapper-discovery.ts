"use client";

import type { UseQueryOptions } from "@tanstack/react-query";
import type { Address } from "@zama-fhe/sdk";
import { wrapperDiscoveryQueryOptions } from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";
import { useQuery, useSuspenseQuery } from "../utils/query";
import {
  useWrappersRegistryAddress,
  useWrappersRegistryAddressSuspense,
} from "../wrappers-registry/use-wrappers-registry-address";

export { wrapperDiscoveryQueryOptions };

/** Configuration for {@link useWrapperDiscovery}. */
export interface UseWrapperDiscoveryConfig {
  /** ERC-20 address to discover the wrapper for. Pass `undefined` to disable the query. */
  erc20Address: Address | undefined;
}

/** Configuration for {@link useWrapperDiscoverySuspense}. */
export interface UseWrapperDiscoverySuspenseConfig {
  /** ERC-20 address to discover the wrapper for. */
  erc20Address: Address;
}

/**
 * Discover the confidential wrapper for an ERC-20 token via the on-chain registry.
 * Returns the wrapper address if a valid one is registered, or `null` if none is
 * registered or the registered wrapper has been revoked.
 * Cached for the registry TTL (`registryTTL`, default 24 hours), since pairs can be revoked,
 * in the same cache entry as {@link useConfidentialTokenAddress}.
 *
 * @param config - The ERC-20 address.
 * @param options - React Query options (forwarded to `useQuery`).
 * @returns Query result with `data: Address | null`.
 *
 * @example
 * ```tsx
 * const { data: wrapperAddress } = useWrapperDiscovery({ erc20Address: "0xUSDC" });
 * ```
 */
export function useWrapperDiscovery(
  config: UseWrapperDiscoveryConfig,
  options?: Omit<UseQueryOptions<Address | null>, "queryKey" | "queryFn">,
) {
  const sdk = useZamaSDK();
  const registryAddress = useWrappersRegistryAddress();

  const baseOpts = wrapperDiscoveryQueryOptions(sdk, {
    erc20Address: config.erc20Address,
    registryAddress,
  });

  return useQuery<Address | null>({
    ...baseOpts,
    ...options,
    enabled: (baseOpts.enabled ?? true) && (options?.enabled ?? true),
  });
}

/**
 * Suspense variant of {@link useWrapperDiscovery}.
 * Suspends rendering until the wrapper address is resolved.
 *
 * @param config - The ERC-20 address.
 * @returns Suspense query result with `data: Address | null`.
 *
 * @example
 * ```tsx
 * const { data: wrapperAddress } = useWrapperDiscoverySuspense({ erc20Address: "0xUSDC" });
 * ```
 */
export function useWrapperDiscoverySuspense(config: UseWrapperDiscoverySuspenseConfig) {
  const sdk = useZamaSDK();
  // A suspense query cannot wait on `enabled`, so the registry address must be known first.
  const registryAddress = useWrappersRegistryAddressSuspense();

  return useSuspenseQuery<Address | null>(
    wrapperDiscoveryQueryOptions(sdk, { erc20Address: config.erc20Address, registryAddress }),
  );
}
