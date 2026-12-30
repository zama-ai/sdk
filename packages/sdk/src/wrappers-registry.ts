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
import {
  getConfidentialTokenAddressV1Contract,
  V1_VALID_FLAG_AS_ADDRESS,
} from "./contracts/wrappers-registry";
import { ConfigurationError } from "./errors/relayer";
import { chains } from "./chains";
import { checksummedAddress, nonNegativeSeconds } from "./schemas/primitives";
import { readTokenList } from "./token-list";
import { pLimit } from "./utils/concurrency";
import { readContracts } from "./utils/multicall";
import type { MulticallReturnType } from "./types";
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

/** Upper bound on caching a miss or a failed metadata read, so a new registration or a recovered token shows up soon. */
const NEGATIVE_CACHE_TTL_MS = 5 * 60 * 1000;

/** Most pairs whose metadata is read at once when a page is not read in one multicall. */
const METADATA_CONCURRENCY = 4;

/** A cached read, shared while in flight and valid until `expiresAt`. */
interface CacheEntry {
  readonly read: Promise<unknown>;
  expiresAt: number;
}

interface ChainRegistry {
  readonly chainId: number;
  readonly address: Address;
  /** An address names a contract on one chain only. */
  readonly key: string;
}

/** The metadata part of a {@link TokenWrapperPairWithMetadata}, cached apart from the pair. */
type PairMetadata = Omit<TokenWrapperPairWithMetadata, keyof TokenWrapperPair>;

function failedMetadata(): PairMetadata {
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
 * Lists tokens from the chain's confidential token list and keeps the ones the
 * on-chain `ConfidentialTokenWrappersRegistry` confirms. A preset's list is used
 * only with the preset's registry. Lookups read the registry, before and after
 * its upgrade. Results are cached in memory with a configurable TTL (default 24 hours).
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
  readonly #negativeTtlMs: number;
  readonly #cache = new Map<string, CacheEntry>();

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
    this.#negativeTtlMs = Math.min(this.#ttlMs, NEGATIVE_CACHE_TTL_MS);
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

  /** `read()`, cached under `key` for `ttlMs(result)`. Concurrent callers share one read; a failed one is not cached. */
  #cached<T>(
    key: string,
    read: () => Promise<T>,
    ttlMs: (result: T) => number = () => this.#ttlMs,
  ): Promise<T> {
    const cached = this.#cache.get(key);
    if (cached !== undefined && Date.now() < cached.expiresAt) {
      return cached.read as Promise<T>;
    }

    // A read that refresh() dropped only updates its own entry, so it never writes back.
    const pending = read();
    const entry: CacheEntry = { read: pending, expiresAt: Number.POSITIVE_INFINITY };
    this.#cache.set(key, entry);
    void pending.then(
      (result) => {
        entry.expiresAt = Date.now() + ttlMs(result);
      },
      () => {
        if (this.#cache.get(key) === entry) {
          this.#cache.delete(key);
        }
      },
    );
    return pending;
  }

  #lookupTtlMs(found: Address | null): number {
    return found === null ? this.#negativeTtlMs : this.#ttlMs;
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
   * @throws if `page` or `pageSize` is below 1, or no token list URL or registry address is configured for the chain. {@link ConfigurationError}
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

    const candidates = await this.#cached(`list:${registry.chainId}:${url}`, () =>
      readTokenList(url, registry.chainId),
    );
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

    const enriched = await this.#pairsWithMetadata(registry.chainId, items);
    return { items: enriched, total, page, pageSize };
  }

  /**
   * Adds metadata to `pairs`, reading only the pairs that are not cached. A pair whose
   * metadata cannot be read gets placeholder metadata with `metadataFailed: true`.
   */
  async #pairsWithMetadata(
    chainId: number,
    pairs: readonly TokenWrapperPair[],
  ): Promise<TokenWrapperPairWithMetadata[]> {
    const missing: TokenWrapperPair[] = [];
    // Deferred, so it starts after the loop below has collected every pair that is not cached.
    const batch = Promise.resolve().then(() => this.#readMetadata(missing));
    return Promise.all(
      pairs.map(async (pair) => ({
        ...pair,
        ...(await this.#cached(
          `metadata:${chainId}:${pair.tokenAddress}:${pair.confidentialTokenAddress}`,
          async () => {
            const index = missing.push(pair) - 1;
            return (await batch)[index] ?? failedMetadata();
          },
          (metadata) => (metadata.metadataFailed ? this.#negativeTtlMs : this.#ttlMs),
        )),
      })),
    );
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

  /** The confidential token `registry` lists for `token`, or `null`. */
  #lookup(registry: ChainRegistry, token: Address): Promise<Address | null> {
    return this.#cached(
      `ct:${registry.key}:${token}`,
      () => this.#readLookup(registry.address, token),
      (found) => this.#lookupTtlMs(found),
    );
  }

  // A registry not upgraded yet answers `(bool isValid, address)`, which reads as its valid
  // flag in the upgraded `address` form, so a set flag needs a second read in its own form.
  async #readLookup(registry: Address, token: Address): Promise<Address | null> {
    const answer = getAddress(
      await this.provider.readContract(getConfidentialTokenAddressContract(registry, token)),
    );
    if (answer === V1_VALID_FLAG_AS_ADDRESS) {
      const [isValid, address] = await this.provider.readContract(
        getConfidentialTokenAddressV1Contract(registry, token),
      );
      return isValid && address !== zeroAddress ? getAddress(address) : null;
    }
    return answer === zeroAddress ? null : answer;
  }

  /**
   * Look up the confidential token registered for a plain ERC-20 token.
   *
   * @param tokenAddress - The plain ERC-20 token address.
   * @returns The confidential token address, or `null` if none is registered or it was revoked.
   * @throws if no registry address is configured for the chain. {@link ConfigurationError}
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
   * @throws if no registry address is configured for the chain. {@link ConfigurationError}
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
    return this.#cached(
      `ut:${registry.key}:${wrapper}`,
      async () => {
        const tokenAddress = await this.#readUnderlying(wrapper);
        return tokenAddress !== null && (await this.#lookup(registry, tokenAddress)) === wrapper
          ? tokenAddress
          : null;
      },
      (found) => this.#lookupTtlMs(found),
    );
  }

  /** The token `wrapper` wraps, or `null` when `underlying()` reverts: it is not a wrapper. */
  async #readUnderlying(wrapper: Address): Promise<Address | null> {
    try {
      return getAddress(await this.provider.readContract(underlyingContract(wrapper)));
    } catch (error) {
      if (isContractCallError(error)) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Check whether a confidential token is registered.
   *
   * @param confidentialTokenAddress - The confidential token address to check.
   * @returns `true` if the registry lists the token.
   * @throws if no registry address is configured for the chain. {@link ConfigurationError}
   */
  async isConfidentialTokenValid(confidentialTokenAddress: Address): Promise<boolean> {
    const registry = await this.getRegistryAddress();
    return this.provider.readContract(
      isConfidentialTokenValidContract(registry, getAddress(confidentialTokenAddress)),
    );
  }
}
