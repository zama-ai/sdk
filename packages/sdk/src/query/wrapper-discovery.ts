import type { Address } from "viem";
import type { ZamaSDK } from "../zama-sdk";
import { confidentialTokenAddressQueryOptions } from "./wrappers-registry";

/** Configuration for {@link wrapperDiscoveryQueryOptions}. */
export interface WrapperDiscoveryQueryConfig {
  /** The ERC-20 token address to discover the confidential wrapper for. `undefined` disables the query. */
  erc20Address?: Address;
  /**
   * The registry contract address for the current chain, part of the query key so a chain
   * switch never serves another chain's answer. `undefined` disables the query.
   */
  registryAddress?: Address;
  /** Additional TanStack Query options merged into the generated query (e.g. `staleTime`, `enabled`). */
  query?: Record<string, unknown>;
}

/**
 * Builds TanStack Query options for discovering the confidential wrapper of an ERC-20 token
 * (`null` when none is registered or it was revoked). Shares its cache entry with
 * {@link confidentialTokenAddressQueryOptions}.
 */
export function wrapperDiscoveryQueryOptions(
  sdk: ZamaSDK,
  config: WrapperDiscoveryQueryConfig,
): ReturnType<typeof confidentialTokenAddressQueryOptions> {
  return confidentialTokenAddressQueryOptions(sdk, {
    registryAddress: config.registryAddress,
    tokenAddress: config.erc20Address,
    query: config.query,
  });
}
