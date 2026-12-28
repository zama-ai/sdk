import { type Address, getAddress, isAddressEqual, zeroAddress } from "viem";
import { z } from "zod/mini";
import type { TokenWrapperPairWithMetadata, PaginatedResult, TokenWrapperPair } from "./contracts";
import {
  decimalsContract,
  erc20TotalSupplyContract,
  getConfidentialTokenAddressContract,
  getTokenPairContract,
  getTokenPairsContract,
  getTokenPairsLengthContract,
  getTokenPairsSliceContract,
  isConfidentialTokenValidContract,
  nameContract,
  symbolContract,
  underlyingContract,
} from "./contracts";
import { getConfidentialTokenAddressV2Contract } from "./contracts/wrappers-registry";
import { ConfigurationError } from "./errors/relayer";
import { TokenListReadFailedError } from "./errors/registry";
import { mainnet, polygon, sepolia, hoodi, bscTestnet, chains } from "./chains";
import { checksummedAddress, nonNegativeSeconds } from "./schemas/primitives";
import { readTokenList } from "./token-list";
import { pLimit } from "./utils/concurrency";
import { isContractCallError } from "./utils/error";
import { readContracts } from "./utils/multicall";
import type { MulticallReturnType } from "./types";
import type { GenericProvider } from "./types/provider";
import { parseSchema } from "./validation";

/**
 * Default wrappers registry addresses for known chains.
 * Only includes chains where a registry is deployed.
 *
 * @deprecated Read `registryAddress` from the chain presets instead (e.g.
 * `sepolia.registryAddress`). Will be removed in the next major version.
 */
export const DefaultRegistryAddresses: Record<number, Address> = {
  [mainnet.id]: mainnet.registryAddress,
  [polygon.id]: polygon.registryAddress,
  [sepolia.id]: sepolia.registryAddress,
  [hoodi.id]: hoodi.registryAddress,
  [bscTestnet.id]: bscTestnet.registryAddress,
};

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
   * Per-chain registry address overrides, merged on top of
   * {@link DefaultRegistryAddresses}. Use this to supply a registry
   * address for custom or local chains (e.g. Hardhat).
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
   * Per-chain token list URL overrides, merged on top of the chain presets'
   * `tokenListUrl`. On a chain with a token list, the registry lists pairs
   * from it instead of the on-chain enumeration.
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

/** Most pairs whose metadata is read at once when a page is not read in one multicall. */
const METADATA_CONCURRENCY = 4;

/** Cache entry with expiry timestamp. */
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

/** `confidentialTokenAddress` is the zero address when the token is not registered. */
interface RegistryEntry {
  confidentialTokenAddress: Address;
  isValid: boolean;
}

interface ChainRegistry {
  readonly chainId: number;
  readonly address: Address;
  /** An address names a contract on one chain only. */
  readonly key: string;
}

type PairMetadata = Omit<TokenWrapperPairWithMetadata, keyof TokenWrapperPair>;

function failedMetadata() {
  return {
    metadataFailed: true,
    underlying: { name: "Unknown", symbol: "???", decimals: 0, totalSupply: 0n },
    confidential: { name: "Unknown", symbol: "???", decimals: 0 },
  };
}

function metadataCalls(pair: TokenWrapperPair) {
  return [
    nameContract(pair.tokenAddress),
    symbolContract(pair.tokenAddress),
    decimalsContract(pair.tokenAddress),
    erc20TotalSupplyContract(pair.tokenAddress),
    nameContract(pair.confidentialTokenAddress),
    symbolContract(pair.confidentialTokenAddress),
    decimalsContract(pair.confidentialTokenAddress),
  ] as const;
}

type MetadataResults = MulticallReturnType<ReturnType<typeof metadataCalls>>;

// Cached pairs leave the class as copies, so a caller that changes one does not change the cache.
function copyPairs(pairs: readonly TokenWrapperPair[]): TokenWrapperPair[] {
  return pairs.map((pair) => ({ ...pair }));
}

function failedListKey(registry: ChainRegistry, url: string): string {
  return `token-list-failure:${registry.key}:${url}`;
}

/** What a v1 registry's `(bool, address)` answer reads as when decoded as a v2 `address`. */
const V1_VALID_FLAG_AS_ADDRESS = getAddress("0x0000000000000000000000000000000000000001");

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
 * High-level interface for the confidential token wrappers registry.
 *
 * On a chain with a token list (`tokenListUrl` on the chain presets), pairs are
 * listed from it and kept only when the on-chain registry confirms them. A
 * preset's list is used only with the preset's registry. On other chains pairs
 * are read from the on-chain enumeration. Lookups read the on-chain registry,
 * before and after its upgrade. Results are cached in memory with a
 * configurable TTL (default 24 hours).
 *
 * @example
 * ```ts
 * const registry = new WrappersRegistry({ provider });
 *
 * // Paginated listing
 * const page1 = await registry.listPairs({ page: 1, pageSize: 20 });
 *
 * // Structured lookups
 * const result = await registry.getConfidentialToken(erc20Address);
 * if (result) console.log(result.confidentialTokenAddress);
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
  readonly #v2Registries = new Set<string>();

  constructor(config: WrappersRegistryConfig) {
    this.provider = config.provider;
    this.#addresses = Object.assign(
      {},
      DefaultRegistryAddresses,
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
  // Token list
  // ---------------------------------------------------------------------------

  /**
   * The pairs of the token list at `url` that `registry` confirms, in list order.
   *
   * @throws if the token list cannot be read. {@link TokenListReadFailedError}
   */
  #listedPairs(registry: ChainRegistry, url: string): Promise<readonly TokenWrapperPair[]> {
    const failure = this.#getCached<TokenListReadFailedError>(failedListKey(registry, url));
    if (failure !== undefined) {
      return Promise.reject(failure);
    }
    const cacheKey = `listed:${registry.key}:${url}`;
    const cached = this.#getCached<Promise<TokenWrapperPair[]>>(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    // Cached while in flight so concurrent callers share it. A read that refresh() dropped
    // only updates its own entry, so it never writes back.
    const read = this.#confirmTokenList(registry, url);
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

  /** @throws if the token list cannot be read. {@link TokenListReadFailedError} */
  async #confirmTokenList(registry: ChainRegistry, url: string): Promise<TokenWrapperPair[]> {
    const candidates = await readTokenList(url, registry.chainId);
    const checked = await Promise.all(
      candidates.map(async (pair) => {
        const entry = await this.#entry(registry, pair.tokenAddress);
        return entry.isValid && entry.confidentialTokenAddress === pair.confidentialTokenAddress
          ? [{ ...pair, isValid: true }]
          : [];
      }),
    );
    return checked.flat();
  }

  /**
   * Reads pairs from the token list when the chain has one, and from the on-chain
   * enumeration otherwise. Registries that are not upgraded yet still have the
   * enumeration, so it also covers a token list that cannot be read; when that
   * read fails too, the token list error is thrown.
   */
  async #fromListOrChain<T>(
    fromList: (pairs: readonly TokenWrapperPair[]) => T,
    fromChain: (registry: ChainRegistry) => Promise<T>,
  ): Promise<T> {
    const registry = await this.#chainRegistry();
    const url = this.#tokenListUrls[registry.chainId];
    if (url === undefined) {
      return fromChain(registry);
    }

    let listError: TokenListReadFailedError;
    try {
      return fromList(await this.#listedPairs(registry, url));
    } catch (error) {
      if (!(error instanceof TokenListReadFailedError)) {
        throw error;
      }
      listError = error;
    }
    let result: T;
    try {
      result = await fromChain(registry);
    } catch {
      throw listError;
    }
    // Remembered only once the enumeration serves, so a blocked host is not fetched on every
    // call while a registry without the enumeration still retries the list.
    this.#setCached(failedListKey(registry, url), listError, NEGATIVE_CACHE_TTL_MS);
    return result;
  }

  // ---------------------------------------------------------------------------
  // Paginated listing
  // ---------------------------------------------------------------------------

  /**
   * List token wrapper pairs with page-based pagination.
   *
   * On a chain with a token list, lists the list's pairs that the registry
   * confirms. Otherwise, or when the list cannot be read (a read times out after 10
   * seconds), reads the on-chain enumeration, which upgraded registries no longer have.
   *
   * @param options - Pagination and enrichment options.
   * @returns A {@link PaginatedResult} of pairs.
   * @throws if the token list cannot be read and the registry has no on-chain enumeration. {@link TokenListReadFailedError}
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

    const fromIndex = (page - 1) * pageSize;
    const { items, total } = await this.#fromListOrChain(
      (listed) => ({ items: listed.slice(fromIndex, fromIndex + pageSize), total: listed.length }),
      (registry) => this.#chainPage(registry, fromIndex, pageSize),
    );

    if (!metadata) {
      return { items: copyPairs(items), total, page, pageSize };
    }

    const chainId = await this.provider.getChainId();
    const metadataItems = await this.#pairsWithMetadata(chainId, items);
    return { items: metadataItems, total, page, pageSize };
  }

  /** A page of the on-chain enumeration, cached. */
  async #chainPage(
    registry: ChainRegistry,
    fromIndex: number,
    pageSize: number,
  ): Promise<{ items: readonly TokenWrapperPair[]; total: number }> {
    const totalCacheKey = `total:${registry.key}`;
    let total = this.#getCached<number>(totalCacheKey);
    if (total === undefined) {
      const raw = await this.provider.readContract(getTokenPairsLengthContract(registry.address));
      total = this.#setCached(totalCacheKey, Number(raw));
    }

    const toIndex = Math.min(fromIndex + pageSize, total);
    if (fromIndex >= total) {
      return { items: [], total };
    }

    const sliceCacheKey = `slice:${registry.key}:${fromIndex}:${toIndex}`;
    let items = this.#getCached<readonly TokenWrapperPair[]>(sliceCacheKey);
    if (items === undefined) {
      items = this.#setCached(
        sliceCacheKey,
        await this.provider.readContract(
          getTokenPairsSliceContract(registry.address, BigInt(fromIndex), BigInt(toIndex)),
        ),
      );
    }
    return { items, total };
  }

  /**
   * Adds metadata to `pairs`, reading only the pairs that are not cached. A pair whose
   * metadata cannot be read gets placeholder metadata with `metadataFailed: true`.
   */
  async #pairsWithMetadata(
    chainId: number,
    pairs: readonly TokenWrapperPair[],
  ): Promise<TokenWrapperPairWithMetadata[]> {
    const entries = pairs.map((pair) => {
      const key = `metadata:${chainId}:${pair.tokenAddress}:${pair.confidentialTokenAddress}`;
      return { pair, key, cached: this.#getCached<PairMetadata>(key) };
    });
    const missing = entries.flatMap(({ pair, cached }) => (cached === undefined ? [pair] : []));
    const read = missing.length > 0 ? await this.#readMetadata(missing) : [];

    let next = 0;
    return entries.map(({ pair, key, cached }) => {
      if (cached !== undefined) {
        return { ...pair, ...cached };
      }
      const metadata = read[next++];
      return {
        ...pair,
        ...this.#setCached(
          key,
          metadata ?? failedMetadata(),
          metadata === undefined ? NEGATIVE_CACHE_TTL_MS : undefined,
        ),
      };
    });
  }

  /**
   * Reads the metadata of `pairs`, in one multicall when the provider supports it. A multicall
   * rejects when one read reverts, so on failure each pair is read on its own, and a pair whose
   * read fails gets `undefined`.
   */
  async #readMetadata(pairs: readonly TokenWrapperPair[]): Promise<(PairMetadata | undefined)[]> {
    if (this.provider.multicall !== undefined && pairs.length > 1) {
      try {
        return await this.#readPairsMetadata(pairs);
      } catch {}
    }
    return pLimit(
      pairs.map((pair) => async () => {
        try {
          const [metadata] = await this.#readPairsMetadata([pair]);
          return metadata;
        } catch {
          return undefined;
        }
      }),
      METADATA_CONCURRENCY,
    );
  }

  async #readPairsMetadata(pairs: readonly TokenWrapperPair[]): Promise<PairMetadata[]> {
    const calls = pairs.map(metadataCalls);
    const results = await readContracts(this.provider, calls.flat());
    let offset = 0;
    return calls.map((pairCalls) => {
      const start = offset;
      offset += pairCalls.length;
      const [uName, uSymbol, uDecimals, uTotalSupply, cName, cSymbol, cDecimals] = results.slice(
        start,
        offset,
      ) as MetadataResults;
      return {
        underlying: {
          name: uName,
          symbol: uSymbol,
          decimals: uDecimals,
          totalSupply: uTotalSupply,
        },
        confidential: { name: cName, symbol: cSymbol, decimals: cDecimals },
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Lookups
  // ---------------------------------------------------------------------------

  /**
   * What `registry` holds for `token`. Reads registries before their upgrade
   * (`(isValid, confidentialToken)`) and after it (`confidentialToken`, valid when non-zero).
   */
  async #entry(registry: ChainRegistry, token: Address): Promise<RegistryEntry> {
    const cacheKey = `entry:${registry.key}:${token}`;
    const cached = this.#getCached<RegistryEntry>(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    let entry: RegistryEntry;
    if (this.#v2Registries.has(registry.key)) {
      entry = await this.#entryV2(registry.address, token);
    } else {
      try {
        const [isValid, address] = await this.provider.readContract(
          getConfidentialTokenAddressContract(registry.address, token),
        );
        entry = { confidentialTokenAddress: getAddress(address), isValid };
      } catch (v1Error) {
        // A v2 answer is too short to decode as v1. A v1 answer decodes as v2 to its valid
        // flag (`0x…0` or `0x…1`), so only another non-zero address proves a v2 registry.
        entry = await this.#entryV2(registry.address, token);
        if (entry.confidentialTokenAddress === V1_VALID_FLAG_AS_ADDRESS) {
          throw v1Error;
        }
        if (entry.isValid) {
          this.#v2Registries.add(registry.key);
        }
      }
    }

    return this.#setCached(
      cacheKey,
      entry,
      entry.confidentialTokenAddress === zeroAddress ? NEGATIVE_CACHE_TTL_MS : undefined,
    );
  }

  async #entryV2(registry: Address, token: Address): Promise<RegistryEntry> {
    const address = getAddress(
      await this.provider.readContract(getConfidentialTokenAddressV2Contract(registry, token)),
    );
    return { confidentialTokenAddress: address, isValid: address !== zeroAddress };
  }

  /**
   * Look up the confidential token for a given plain ERC-20 address.
   *
   * @param tokenAddress - The plain ERC-20 token address.
   * @returns The lookup result, or `null` if the token has no registered wrapper. An upgraded
   *   registry also returns `null` for a revoked wrapper. **Note:** a registry that is not
   *   upgraded yet returns a revoked wrapper (registered then invalidated) with
   *   `isValid: false`. Check `result.isValid` explicitly rather than using `if (result)`.
   *
   * @example
   * ```ts
   * const result = await registry.getConfidentialToken(usdcAddress);
   * if (result?.isValid) {
   *   console.log(result.confidentialTokenAddress);
   * }
   * ```
   */
  async getConfidentialToken(
    tokenAddress: Address,
  ): Promise<{ confidentialTokenAddress: Address; isValid: boolean } | null> {
    const entry = await this.#entry(await this.#chainRegistry(), getAddress(tokenAddress));
    return entry.confidentialTokenAddress === zeroAddress ? null : entry;
  }

  /**
   * Reverse lookup: find the plain ERC-20 for a given confidential token.
   *
   * @param confidentialTokenAddress - The confidential token address.
   * @returns The lookup result, or `null` if no pair is registered or the contract is not a wrapper.
   *
   * @example
   * ```ts
   * const result = await registry.getUnderlyingToken(cUsdcAddress);
   * if (result) {
   *   console.log(result.tokenAddress, result.isValid);
   * }
   * ```
   */
  async getUnderlyingToken(
    confidentialTokenAddress: Address,
  ): Promise<{ tokenAddress: Address; isValid: boolean } | null> {
    const registry = await this.#chainRegistry();
    const wrapper = getAddress(confidentialTokenAddress);

    const cacheKey = `ut:${registry.key}:${wrapper}`;
    const cached = this.#getCached<{ tokenAddress: Address; isValid: boolean } | null>(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    let tokenAddress: Address;
    try {
      tokenAddress = getAddress(await this.provider.readContract(underlyingContract(wrapper)));
    } catch (error) {
      if (!isContractCallError(error)) {
        throw error;
      }
      // `underlying()` reverts: not a wrapper.
      return this.#setCached(cacheKey, null, NEGATIVE_CACHE_TTL_MS);
    }
    const entry = await this.#entry(registry, tokenAddress);
    if (entry.confidentialTokenAddress !== wrapper) {
      return this.#setCached(cacheKey, null, NEGATIVE_CACHE_TTL_MS);
    }
    return this.#setCached(cacheKey, { tokenAddress, isValid: entry.isValid });
  }

  // ---------------------------------------------------------------------------
  // Low-level pass-through methods (backward compatible)
  // ---------------------------------------------------------------------------

  /**
   * Fetch all token wrapper pairs from the registry.
   *
   * @returns All registered `TokenWrapperPair` entries.
   * @deprecated Use {@link WrappersRegistry.listPairs}. Removed in the next major version.
   */
  async getTokenPairs(): Promise<readonly TokenWrapperPair[]> {
    return this.#fromListOrChain(
      (listed) => copyPairs(listed),
      ({ address }) => this.provider.readContract(getTokenPairsContract(address)),
    );
  }

  /**
   * Get the total number of token wrapper pairs.
   *
   * @returns The count as a bigint.
   * @deprecated Use `total` from {@link WrappersRegistry.listPairs}. Removed in the next major version.
   */
  async getTokenPairsLength(): Promise<bigint> {
    return this.#fromListOrChain(
      (listed) => BigInt(listed.length),
      ({ address }) => this.provider.readContract(getTokenPairsLengthContract(address)),
    );
  }

  /**
   * Fetch a range of token wrapper pairs (paginated by index).
   *
   * @param fromIndex - Start index (inclusive).
   * @param toIndex - End index (exclusive).
   * @returns The slice of `TokenWrapperPair` entries.
   * @deprecated Use {@link WrappersRegistry.listPairs}. Removed in the next major version.
   */
  async getTokenPairsSlice(
    fromIndex: bigint,
    toIndex: bigint,
  ): Promise<readonly TokenWrapperPair[]> {
    return this.#fromListOrChain(
      (listed) => copyPairs(listed.slice(Number(fromIndex), Number(toIndex))),
      ({ address }) =>
        this.provider.readContract(getTokenPairsSliceContract(address, fromIndex, toIndex)),
    );
  }

  /**
   * Fetch a single token wrapper pair by index.
   *
   * @param index - Zero-based pair index.
   * @returns The `TokenWrapperPair` at that index.
   * @throws if there is no pair at `index`. {@link ConfigurationError}
   * @deprecated Use {@link WrappersRegistry.listPairs}. Removed in the next major version.
   */
  async getTokenPair(index: bigint): Promise<TokenWrapperPair> {
    const pair = await this.#fromListOrChain<TokenWrapperPair | undefined>(
      (listed) => {
        const listedPair = listed[Number(index)];
        return listedPair && { ...listedPair };
      },
      ({ address }) => this.provider.readContract(getTokenPairContract(address, index)),
    );
    if (!pair) {
      throw new ConfigurationError(`No token pair at index ${index}`);
    }
    return pair;
  }

  /**
   * Look up the confidential token address for a given plain ERC-20 token.
   *
   * @param tokenAddress - The plain ERC-20 token address.
   * @returns A tuple `[isValid, confidentialTokenAddress]`. `isValid` is `true` only for a
   *   registered, non-revoked wrapper. The address is the zero address when no pair is
   *   registered, and on an upgraded registry when the wrapper was revoked. On a registry that is
   *   not upgraded yet, a revoked wrapper keeps its address with `isValid=false`.
   * @deprecated Use {@link WrappersRegistry.getConfidentialToken}. Removed in the next major version.
   */
  async getConfidentialTokenAddress(tokenAddress: Address): Promise<readonly [boolean, Address]> {
    const entry = await this.#entry(await this.#chainRegistry(), getAddress(tokenAddress));
    return [entry.isValid, entry.confidentialTokenAddress];
  }

  /**
   * Reverse lookup: find the plain ERC-20 for a given confidential token.
   *
   * @param confidentialTokenAddress - The confidential token address.
   * @returns A tuple `[isValid, tokenAddress]`. `isValid` is `true` only for a registered,
   *   non-revoked wrapper. The address is the zero address when no pair is registered, and on
   *   an upgraded registry when the wrapper was revoked. On a registry that is not upgraded yet,
   *   a revoked wrapper keeps its token address with `isValid=false`.
   * @deprecated Use {@link WrappersRegistry.getUnderlyingToken}. Removed in the next major version.
   */
  async getTokenAddress(confidentialTokenAddress: Address): Promise<readonly [boolean, Address]> {
    const result = await this.getUnderlyingToken(confidentialTokenAddress);
    return result ? [result.isValid, result.tokenAddress] : [false, zeroAddress];
  }

  /**
   * Check whether a confidential token is registered and valid.
   *
   * @param confidentialTokenAddress - The confidential token address to check.
   * @returns `true` if the token is a known valid wrapper in the registry.
   */
  async isConfidentialTokenValid(confidentialTokenAddress: Address): Promise<boolean> {
    const registry = await this.getRegistryAddress();
    return this.provider.readContract(
      isConfidentialTokenValidContract(registry, getAddress(confidentialTokenAddress)),
    );
  }
}
