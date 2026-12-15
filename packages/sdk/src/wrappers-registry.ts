import { type Address, getAddress, isAddressEqual, zeroAddress } from "viem";
import { z } from "zod/mini";
import type { TokenWrapperPairWithMetadata, PaginatedResult, TokenWrapperPair } from "./contracts";
import {
  decimalsContract,
  erc20TotalSupplyContract,
  getConfidentialTokenAddressContract,
  isConfidentialTokenValidContract,
  nameContract,
  symbolContract,
  underlyingContract,
} from "./contracts";
import { getConfidentialTokenAddressV1Contract } from "./contracts/wrappers-registry";
import { ConfigurationError } from "./errors/relayer";
import { TokenListReadFailedError } from "./errors/registry";
import { chains } from "./chains";
import { checksummedAddress, nonNegativeSeconds } from "./schemas/primitives";
import { readTokenList } from "./token-list";
import type { GenericProvider } from "./types/provider";
import { isContractCallError } from "./utils/error";
import { parseSchema } from "./validation";

/** Default registry TTL in seconds (24 hours). */
export const DEFAULT_REGISTRY_TTL_SECONDS = 86_400;

const chainIdKey = z.string().check(z.regex(/^\d+$/, "expected numeric chain id key"));

/** Per-chain wrappers-registry address overrides. */
export const RegistryAddressesSchema = z.record(chainIdKey, checksummedAddress);

/** Per-chain token list URL overrides. */
export const TokenListUrlsSchema = z.record(chainIdKey, z.string());

/** TTL (seconds) for cached registry results. `0` means entries expire immediately. */
export const RegistryTTLSchema = nonNegativeSeconds;

/** Default page size for {@link WrappersRegistry.listPairs}. */
const DEFAULT_PAGE_SIZE = 100;

/** Configuration for {@link WrappersRegistry}. */
export interface WrappersRegistryConfig {
  /** Read-only chain provider used for every registry lookup. */
  provider: GenericProvider;
  /**
   * Per-chain registry address overrides, merged on top of the built-in chain
   * presets. Use this to supply a registry address for custom or local chains
   * (e.g. Hardhat).
   *
   * @example
   * ```ts
   * new WrappersRegistry({
   *   provider,
   *   registryAddresses: { [31337]: "0xYourHardhatRegistry" },
   * });
   * ```
   */
  registryAddresses?: Record<number, Address>;
  /**
   * Per-chain token list URL overrides, merged on top of the built-in chain
   * presets. {@link WrappersRegistry.listPairs} reads the list at this URL.
   */
  tokenListUrls?: Record<number, string>;
  /**
   * How long cached registry results remain valid, in seconds.
   * Default: `86400` (24 hours).
   */
  registryTTL?: number;
}

/** Options for {@link WrappersRegistry.listPairs}. */
export interface ListPairsOptions {
  /** Page number (1-indexed). Default: `1`. */
  page?: number;
  /** Number of items per page. Default: `100`. */
  pageSize?: number;
  /**
   * When `true`, fetches on-chain metadata (name, symbol, decimals) for both
   * the ERC-20 and confidential token, plus totalSupply for the ERC-20.
   * Default: `false`.
   */
  metadata?: boolean;
}

/** Shorter TTL for negative lookups (5 minutes) so newly registered tokens are discoverable quickly. */
const NEGATIVE_CACHE_TTL_MS = 5 * 60 * 1000;

/** Cache entry with expiry timestamp. */
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

/** What a v1 registry's `(bool, address)` answer reads as when decoded as a v2 `address`. */
const V1_VALID_FLAG_AS_ADDRESS = getAddress("0x0000000000000000000000000000000000000001");

interface ChainRegistry {
  readonly chainId: number;
  readonly address: Address;
  /** An address names a contract on one chain only. */
  readonly key: string;
}

/** The metadata part of a {@link TokenWrapperPairWithMetadata}, cached apart from the pair. */
type PairMetadata = Omit<TokenWrapperPairWithMetadata, keyof TokenWrapperPair>;

// Cached pairs leave the class as copies, so a caller that changes one does not change the cache.
function copyPairs(pairs: readonly TokenWrapperPair[]): TokenWrapperPair[] {
  return pairs.map((pair) => ({ ...pair }));
}

function presetRegistryAddresses(): Record<number, Address> {
  const addresses: Record<number, Address> = {};
  for (const preset of Object.values(chains)) {
    if (preset.registryAddress !== undefined) {
      addresses[preset.id] = preset.registryAddress;
    }
  }
  return addresses;
}

/**
 * The token list URL of each chain: the presets' merged with `overrides`. A preset's token
 * list describes the preset's registry, so it is dropped on a chain configured with another.
 */
function resolveTokenListUrls(
  registries: Record<number, Address>,
  overrides: Record<number, string> = {},
): Record<number, string> {
  const urls: Record<number, string> = {};
  for (const preset of Object.values(chains)) {
    if (preset.tokenListUrl) {
      urls[preset.id] = preset.tokenListUrl;
    }
  }
  Object.assign(urls, overrides);
  return Object.fromEntries(
    Object.entries(urls).filter(([chainId, url]) => {
      const preset = chains[Number(chainId)];
      const registry = registries[Number(chainId)];
      return (
        url !== preset?.tokenListUrl ||
        (preset.registryAddress !== undefined &&
          registry !== undefined &&
          isAddressEqual(preset.registryAddress, registry))
      );
    }),
  );
}

/**
 * High-level interface for confidential token discovery.
 *
 * Lists tokens from the chain's confidential token list, and checks each one
 * against the on-chain `ConfidentialTokenWrappersRegistry`. A preset's list is
 * used only with the preset's registry. Lookups read the
 * registry directly, in its v1 and v2 forms. Results are cached in memory with
 * a configurable TTL (default 24 hours).
 *
 * @example
 * ```ts
 * const registry = new WrappersRegistry({ provider });
 *
 * // Paginated listing
 * const page1 = await registry.listPairs({ page: 1, pageSize: 20 });
 *
 * // Lookup
 * const confidentialToken = await registry.getConfidentialToken(erc20Address);
 * if (confidentialToken) console.log(confidentialToken);
 *
 * // Force refresh
 * registry.refresh();
 * ```
 */
export class WrappersRegistry {
  /** Read-only chain access used for registry contract reads. */
  readonly provider: GenericProvider;
  readonly #addresses: Record<number, Address>;
  readonly #tokenListUrls: Record<number, string>;
  readonly #ttlMs: number;
  readonly #cache = new Map<string, CacheEntry<unknown>>();
  /** Keys of the registries known to answer lookups in the v2 form. */
  readonly #v2Registries = new Set<string>();

  constructor(config: WrappersRegistryConfig) {
    this.provider = config.provider;
    this.#addresses = Object.assign(
      presetRegistryAddresses(),
      parseSchema(z.optional(RegistryAddressesSchema), config.registryAddresses),
    );
    this.#tokenListUrls = resolveTokenListUrls(
      this.#addresses,
      parseSchema(z.optional(TokenListUrlsSchema), config.tokenListUrls),
    );
    this.#ttlMs =
      parseSchema(RegistryTTLSchema, config.registryTTL ?? DEFAULT_REGISTRY_TTL_SECONDS) * 1000;
  }

  /**
   * Synchronous lookup of the registry address for a given chain ID.
   * Returns `undefined` if no address is configured for that chain.
   */
  getAddress(chainId: number): Address | undefined {
    return this.#addresses[chainId];
  }

  // ---------------------------------------------------------------------------
  // Cache helpers
  // ---------------------------------------------------------------------------

  #getCached<T>(key: string): T | undefined {
    const entry = this.#cache.get(key);
    if (!entry) {
      return undefined;
    }
    if (Date.now() >= entry.expiresAt) {
      this.#cache.delete(key);
      return undefined;
    }
    return entry.data as T;
  }

  #setCached<T>(key: string, data: T, ttlMs = this.#ttlMs): T {
    this.#cache.set(key, { data, expiresAt: Date.now() + ttlMs });
    return data;
  }

  /**
   * Force-invalidate the in-memory cache. The next call to any read method
   * will fetch fresh data from the chain and the token list.
   */
  refresh(): void {
    this.#cache.clear();
  }

  /**
   * The cache TTL in milliseconds.
   * Exposed so query option factories can set a matching `staleTime`.
   */
  get ttlMs(): number {
    return this.#ttlMs;
  }

  // ---------------------------------------------------------------------------
  // Registry address resolution
  // ---------------------------------------------------------------------------

  /**
   * Resolve the registry contract address for the current chain.
   *
   * Priority: `registryAddresses[chainId]` \> built-in default.
   *
   * @returns The registry contract address for the connected chain.
   * @throws if no address is configured for the chain. {@link ConfigurationError}
   */
  async getRegistryAddress(): Promise<Address> {
    return (await this.#chainRegistry()).address;
  }

  /** @throws if no address is configured for the current chain. {@link ConfigurationError} */
  async #chainRegistry(): Promise<ChainRegistry> {
    const chainId = await this.provider.getChainId();
    const address = this.#addresses[chainId];
    if (!address) {
      throw new ConfigurationError(
        `No wrappers registry address configured for chain ${chainId}.\n` +
          `Pass a registryAddresses entry for this chain.`,
      );
    }
    const checksummed = getAddress(address);
    return { chainId, address: checksummed, key: `${chainId}:${checksummed}` };
  }

  // ---------------------------------------------------------------------------
  // Paginated listing
  // ---------------------------------------------------------------------------

  /**
   * List token wrapper pairs with page-based pagination.
   *
   * Reads the chain's confidential token list and keeps the entries that the
   * on-chain registry maps the same way, in list order. `total` counts them.
   *
   * @param options - Pagination and enrichment options.
   * @returns A {@link PaginatedResult} of pairs.
   * @throws if no token list URL or registry address is configured for the chain. {@link ConfigurationError}
   * @throws if the token list cannot be fetched within 10 seconds or parsed. {@link TokenListReadFailedError}
   *
   * @example
   * ```ts
   * const result = await registry.listPairs({ page: 1, pageSize: 20 });
   * console.log(`${result.total} pairs, showing page ${result.page}`);
   *
   * // With on-chain metadata
   * const withMeta = await registry.listPairs({ metadata: true, pageSize: 10 });
   * for (const pair of withMeta.items) {
   *   console.log(pair.underlying.symbol, "→", pair.confidential.symbol);
   * }
   * ```
   */
  async listPairs(
    options: ListPairsOptions & { metadata: true },
  ): Promise<PaginatedResult<TokenWrapperPairWithMetadata>>;
  /** Lists registered underlying/confidential token pairs; pass `{ metadata: true }` to include on-chain token metadata. */
  async listPairs(options?: ListPairsOptions): Promise<PaginatedResult<TokenWrapperPair>>;
  async listPairs(
    options: ListPairsOptions = {},
  ): Promise<PaginatedResult<TokenWrapperPair | TokenWrapperPairWithMetadata>> {
    const page = options.page ?? 1;
    const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
    const metadata = options.metadata ?? false;

    if (page < 1) {
      throw new ConfigurationError(`page must be >= 1, got ${page}`);
    }
    if (pageSize < 1) {
      throw new ConfigurationError(`pageSize must be >= 1, got ${pageSize}`);
    }

    const registry = await this.#chainRegistry();
    const url = this.#tokenListUrls[registry.chainId];
    if (!url) {
      throw new ConfigurationError(
        `No token list URL configured for registry ${registry.address} on chain ${registry.chainId}.\n` +
          `Set tokenListUrl on the chain config or pass tokenListUrls.`,
      );
    }

    const candidates = await this.#tokenList(registry.chainId, url);
    const registered = await Promise.all(
      candidates.map(
        async (pair) =>
          (await this.#lookup(registry, pair.tokenAddress)) === pair.confidentialTokenAddress,
      ),
    );
    const listed = candidates.filter((_, i) => registered[i]);
    const total = listed.length;
    const fromIndex = (page - 1) * pageSize;
    const items = listed.slice(fromIndex, fromIndex + pageSize);

    if (!metadata) {
      return { items: copyPairs(items), total, page, pageSize };
    }

    const enriched = await Promise.all(
      items.map((pair) => this.#cachedPairWithMetadata(registry.chainId, pair)),
    );
    return { items: enriched, total, page, pageSize };
  }

  /**
   * The pairs the token list at `url` lists on `chainId`, cached.
   *
   * @throws if the token list cannot be read. {@link TokenListReadFailedError}
   */
  #tokenList(chainId: number, url: string): Promise<readonly TokenWrapperPair[]> {
    const cacheKey = `list:${chainId}:${url}`;
    const cached = this.#getCached<Promise<readonly TokenWrapperPair[]>>(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    // Cached while in flight so concurrent callers share it. A read that refresh() dropped
    // only updates its own entry, so it never writes back.
    const read = readTokenList(url, chainId);
    const entry: CacheEntry<unknown> = { data: read, expiresAt: Number.POSITIVE_INFINITY };
    this.#cache.set(cacheKey, entry);
    void read.then(
      () => {
        entry.expiresAt = Date.now() + this.#ttlMs;
      },
      () => {
        if (this.#cache.get(cacheKey) === entry) {
          this.#cache.delete(cacheKey);
        }
      },
    );
    return read;
  }

  /** One failed read does not fail the page: the pair gets placeholder metadata. */
  async #cachedPairWithMetadata(
    chainId: number,
    pair: TokenWrapperPair,
  ): Promise<TokenWrapperPairWithMetadata> {
    const cacheKey = `metadata:${chainId}:${pair.tokenAddress}:${pair.confidentialTokenAddress}`;
    let metadata = this.#getCached<PairMetadata>(cacheKey);
    if (metadata === undefined) {
      try {
        metadata = this.#setCached(cacheKey, await this.#readMetadata(pair));
      } catch {
        metadata = this.#setCached(
          cacheKey,
          {
            metadataFailed: true as const,
            underlying: { name: "Unknown", symbol: "???", decimals: 0, totalSupply: 0n },
            confidential: { name: "Unknown", symbol: "???", decimals: 0 },
          },
          NEGATIVE_CACHE_TTL_MS,
        );
      }
    }
    return { ...pair, ...metadata };
  }

  async #readMetadata(pair: TokenWrapperPair): Promise<PairMetadata> {
    const [uName, uSymbol, uDecimals, uTotalSupply, cName, cSymbol, cDecimals] = await Promise.all([
      this.provider.readContract(nameContract(pair.tokenAddress)),
      this.provider.readContract(symbolContract(pair.tokenAddress)),
      this.provider.readContract(decimalsContract(pair.tokenAddress)),
      this.provider.readContract(erc20TotalSupplyContract(pair.tokenAddress)),
      this.provider.readContract(nameContract(pair.confidentialTokenAddress)),
      this.provider.readContract(symbolContract(pair.confidentialTokenAddress)),
      this.provider.readContract(decimalsContract(pair.confidentialTokenAddress)),
    ]);

    return {
      underlying: { name: uName, symbol: uSymbol, decimals: uDecimals, totalSupply: uTotalSupply },
      confidential: { name: cName, symbol: cSymbol, decimals: cDecimals },
    };
  }

  // ---------------------------------------------------------------------------
  // Lookups
  // ---------------------------------------------------------------------------

  /**
   * The confidential token `registry` lists for `token`, or `null`. Reads v1
   * registries (`(isValid, confidentialToken)`) and v2 registries (`confidentialToken`).
   */
  async #lookup(registry: ChainRegistry, token: Address): Promise<Address | null> {
    const cacheKey = `ct:${registry.key}:${token}`;
    const cached = this.#getCached<Address | null>(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    let confidentialToken: Address | null;
    if (this.#v2Registries.has(registry.key)) {
      confidentialToken = await this.#lookupV2(registry.address, token);
    } else {
      try {
        const [isValid, address] = await this.provider.readContract(
          getConfidentialTokenAddressV1Contract(registry.address, token),
        );
        confidentialToken = isValid && address !== zeroAddress ? getAddress(address) : null;
      } catch (v1Error) {
        // A v2 answer is too short to decode as v1. A v1 answer decodes as v2 to the
        // valid flag (`0x…0` or `0x…1`), so only a longer address proves a v2 registry.
        const address = await this.provider.readContract(
          getConfidentialTokenAddressContract(registry.address, token),
        );
        if (getAddress(address) === V1_VALID_FLAG_AS_ADDRESS) {
          throw v1Error;
        }
        if (address !== zeroAddress) {
          this.#v2Registries.add(registry.key);
        }
        confidentialToken = address === zeroAddress ? null : getAddress(address);
      }
    }

    return confidentialToken === null
      ? this.#setCached(cacheKey, null, NEGATIVE_CACHE_TTL_MS)
      : this.#setCached(cacheKey, confidentialToken);
  }

  async #lookupV2(registry: Address, token: Address): Promise<Address | null> {
    const address = await this.provider.readContract(
      getConfidentialTokenAddressContract(registry, token),
    );
    return address === zeroAddress ? null : getAddress(address);
  }

  /**
   * Look up the confidential token registered for a plain ERC-20 token.
   *
   * @param tokenAddress - The plain ERC-20 token address.
   * @returns The confidential token address, or `null` if none is registered or it was revoked.
   *
   * @example
   * ```ts
   * const confidentialToken = await registry.getConfidentialToken(usdcAddress);
   * if (confidentialToken) {
   *   console.log(confidentialToken);
   * }
   * ```
   */
  async getConfidentialToken(tokenAddress: Address): Promise<Address | null> {
    return this.#lookup(await this.#chainRegistry(), getAddress(tokenAddress));
  }

  /**
   * Reverse lookup: find the plain ERC-20 for a confidential token, read from
   * the token's `underlying()` and checked against the registry.
   *
   * @param confidentialTokenAddress - The confidential token address.
   * @returns The plain ERC-20 address, or `null` if the registry does not list the pair or the contract is not a wrapper.
   *
   * @example
   * ```ts
   * const tokenAddress = await registry.getUnderlyingToken(cUsdcAddress);
   * if (tokenAddress) {
   *   console.log(tokenAddress);
   * }
   * ```
   */
  async getUnderlyingToken(confidentialTokenAddress: Address): Promise<Address | null> {
    const registry = await this.#chainRegistry();
    const wrapper = getAddress(confidentialTokenAddress);

    const cacheKey = `ut:${registry.key}:${wrapper}`;
    const cached = this.#getCached<Address | null>(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    let tokenAddress: Address | null = null;
    try {
      tokenAddress = getAddress(await this.provider.readContract(underlyingContract(wrapper)));
    } catch (error) {
      if (!isContractCallError(error)) {
        throw error;
      }
      // `underlying()` reverts: not a wrapper.
    }
    if (tokenAddress !== null && (await this.#lookup(registry, tokenAddress)) === wrapper) {
      return this.#setCached(cacheKey, tokenAddress);
    }
    return this.#setCached(cacheKey, null, NEGATIVE_CACHE_TTL_MS);
  }

  /**
   * Check whether a confidential token is registered.
   *
   * @param confidentialTokenAddress - The confidential token address to check.
   * @returns `true` if the registry lists the token.
   */
  async isConfidentialTokenValid(confidentialTokenAddress: Address): Promise<boolean> {
    const registry = await this.getRegistryAddress();
    return this.provider.readContract(
      isConfidentialTokenValidContract(registry, getAddress(confidentialTokenAddress)),
    );
  }
}
