import type { QueryOptions } from "@tanstack/query-core";
import { type Address, getAddress, zeroAddress } from "viem";
import { isConfidentialTokenValidContract } from "../contracts";
import type {
  TokenWrapperPair,
  TokenWrapperPairWithMetadata,
  PaginatedResult,
} from "../contracts/wrappers-registry";
import { ConfigurationError } from "../errors";
import type { WrappersRegistry } from "../wrappers-registry";
import type { ZamaSDK } from "../zama-sdk";
import type { QueryFactoryOptions } from "./factory-types";
import { zamaQueryKeys } from "./query-keys";
import { filterQueryOptions } from "./utils";

/**
 * The registry that answers for `registryAddress` on the current chain: `sdk.registry`
 * when it is that registry, so its cache is shared, and a new instance otherwise.
 */
async function registryFor(sdk: ZamaSDK, registryAddress: Address): Promise<WrappersRegistry> {
  const chainId = await sdk.provider.getChainId();
  const current = sdk.registry.getAddress(chainId);
  return current !== undefined && getAddress(current) === getAddress(registryAddress)
    ? sdk.registry
    : sdk.createWrappersRegistry({ [chainId]: registryAddress });
}

/** Base configuration shared by the wrappers-registry query option factories. */
export interface WrappersRegistryQueryConfig {
  /** Registry contract address for the current chain; used as a query key discriminator. */
  registryAddress: Address | undefined;
  /** Additional TanStack Query options merged into the generated query (e.g. `staleTime`, `enabled`). */
  query?: Record<string, unknown>;
}

/** Configuration for {@link confidentialTokenAddressQueryOptions}. */
export interface ConfidentialTokenAddressQueryConfig extends WrappersRegistryQueryConfig {
  /** Underlying ERC-20 token address whose confidential counterpart to look up. */
  tokenAddress?: Address;
}

/** Builds TanStack Query options for reading the confidential token registered for an underlying ERC-20 token (`null` when none is registered or it was revoked). */
export function confidentialTokenAddressQueryOptions(
  sdk: ZamaSDK,
  config: ConfidentialTokenAddressQueryConfig,
): QueryFactoryOptions<
  Address | null,
  Error,
  Address | null,
  ReturnType<typeof zamaQueryKeys.wrappersRegistry.confidentialTokenAddress>
> {
  const enabled =
    Boolean(config.registryAddress) &&
    Boolean(config.tokenAddress) &&
    config.query?.enabled !== false;
  const queryKey = zamaQueryKeys.wrappersRegistry.confidentialTokenAddress(
    config.registryAddress ?? zeroAddress,
    config.tokenAddress ?? zeroAddress,
  );
  return {
    ...filterQueryOptions(config.query ?? {}),
    queryKey,
    queryFn: async (context) => {
      const [, { registryAddress, tokenAddress }] = context.queryKey;
      return (await registryFor(sdk, registryAddress)).getConfidentialToken(tokenAddress);
    },
    staleTime: sdk.registry.ttlMs,
    enabled,
  };
}

/** Configuration for {@link tokenAddressQueryOptions}. */
export interface TokenAddressQueryConfig extends WrappersRegistryQueryConfig {
  /** Confidential token address whose underlying ERC-20 counterpart to look up. */
  confidentialTokenAddress?: Address;
}

/** Builds TanStack Query options for reading the underlying ERC-20 token of a registered confidential token (`null` when it is not registered). */
export function tokenAddressQueryOptions(
  sdk: ZamaSDK,
  config: TokenAddressQueryConfig,
): QueryFactoryOptions<
  Address | null,
  Error,
  Address | null,
  ReturnType<typeof zamaQueryKeys.wrappersRegistry.tokenAddress>
> {
  const enabled =
    Boolean(config.registryAddress) &&
    Boolean(config.confidentialTokenAddress) &&
    config.query?.enabled !== false;
  const queryKey = zamaQueryKeys.wrappersRegistry.tokenAddress(
    config.registryAddress ?? zeroAddress,
    config.confidentialTokenAddress ?? zeroAddress,
  );
  return {
    ...filterQueryOptions(config.query ?? {}),
    queryKey,
    queryFn: async (context) => {
      const [, { registryAddress, confidentialTokenAddress }] = context.queryKey;
      return (await registryFor(sdk, registryAddress)).getUnderlyingToken(confidentialTokenAddress);
    },
    staleTime: sdk.registry.ttlMs,
    enabled,
  };
}

/** Configuration for {@link isConfidentialTokenValidQueryOptions}. */
export interface IsConfidentialTokenValidQueryConfig extends WrappersRegistryQueryConfig {
  /** Confidential token address to validate against the registry. */
  confidentialTokenAddress?: Address;
}

/** Builds TanStack Query options for checking whether a confidential token is registered in the registry. */
export function isConfidentialTokenValidQueryOptions(
  sdk: ZamaSDK,
  config: IsConfidentialTokenValidQueryConfig,
): QueryFactoryOptions<
  boolean,
  Error,
  boolean,
  ReturnType<typeof zamaQueryKeys.wrappersRegistry.isConfidentialTokenValid>
> {
  const enabled =
    Boolean(config.registryAddress) &&
    Boolean(config.confidentialTokenAddress) &&
    config.query?.enabled !== false;
  const queryKey = zamaQueryKeys.wrappersRegistry.isConfidentialTokenValid(
    config.registryAddress ?? zeroAddress,
    config.confidentialTokenAddress ?? zeroAddress,
  );
  return {
    ...filterQueryOptions(config.query ?? {}),
    queryKey,
    queryFn: async (context) => {
      const [, { registryAddress, confidentialTokenAddress }] = context.queryKey;
      return sdk.provider.readContract(
        isConfidentialTokenValidContract(registryAddress, confidentialTokenAddress),
      );
    },
    staleTime: sdk.registry.ttlMs,
    enabled,
  };
}

/** Configuration for {@link listPairsQueryOptions}. */
export interface ListPairsQueryConfig {
  /**
   * The registry address for this chain, used as a query key discriminator.
   * The registry instance already knows how to resolve the address for the
   * current chain; this field just keeps the TanStack Query cache isolated
   * per registry contract.
   */
  registryAddress: Address | undefined;
  /** 1-based page number to fetch; defaults to `1`. */
  page?: number;
  /** Number of pairs per page; defaults to `100`. */
  pageSize?: number;
  /** When `true`, resolve each pair's on-chain metadata; defaults to `false`. */
  metadata?: boolean;
  /** TanStack Query `retry` for listing errors; defaults to `3`. A {@link ConfigurationError} is never retried. */
  retry?: QueryOptions["retry"];
  /** Additional TanStack Query options merged into the generated query (e.g. `staleTime`, `enabled`). */
  query?: Record<string, unknown>;
}

type Retry = NonNullable<QueryOptions["retry"]>;

/**
 * Applies `retry` except to a {@link ConfigurationError}, such as a missing token list or a bad
 * page: it fails the same way again.
 */
function retryUnlessConfigurationError(retry: Retry): Retry {
  return (failureCount, error) => {
    if (error instanceof ConfigurationError) {
      return false;
    }
    if (typeof retry === "function") {
      return retry(failureCount, error);
    }
    return typeof retry === "number" ? failureCount < retry : retry;
  };
}

/**
 * Query options for paginated listing of token wrapper pairs.
 *
 * Accepts a {@link WrappersRegistry} instance rather than a raw provider so that the
 * class-level TTL cache is shared across multiple `queryFn` executions. Pass
 * `sdk.registry` (the ZamaSDK lazy singleton) to ensure a single shared cache.
 *
 * Listing follows `retry`, 3 by default, in place of the `QueryClient` retry default, and never
 * retries a {@link ConfigurationError} such as a chain with no token list.
 */
export function listPairsQueryOptions(
  registry: WrappersRegistry,
  config: ListPairsQueryConfig,
): QueryFactoryOptions<
  PaginatedResult<TokenWrapperPair | TokenWrapperPairWithMetadata>,
  Error,
  PaginatedResult<TokenWrapperPair | TokenWrapperPairWithMetadata>,
  ReturnType<typeof zamaQueryKeys.wrappersRegistry.listPairs>
> {
  const enabled = Boolean(config.registryAddress) && config.query?.enabled !== false;
  const queryKey = zamaQueryKeys.wrappersRegistry.listPairs(
    config.registryAddress ?? zeroAddress,
    config.page ?? 1,
    config.pageSize ?? 100,
    config.metadata ?? false,
  );
  return {
    ...filterQueryOptions(config.query ?? {}),
    queryKey,
    queryFn: async (context) => {
      const [, { page, pageSize, metadata }] = context.queryKey;
      return registry.listPairs({ page, pageSize, metadata });
    },
    // Use the registry's own TTL so TanStack Query and the class-level cache
    // operate under the same freshness contract.
    staleTime: registry.ttlMs,
    retry: retryUnlessConfigurationError(config.retry ?? 3),
    enabled,
  };
}
