import { AbiDecodingZeroDataError, type Address, getAddress } from "viem";
import { ConfigurationError, TokenListReadFailedError } from "../errors";
import { mainnet, sepolia } from "../chains";
import { onTestFinished } from "vitest";
import { describe, expect, test, vi } from "../test-fixtures";
import { mockRegistry } from "../test-fixtures/registry";
import type { GenericProvider } from "../types";
import { WrappersRegistry } from "../wrappers-registry";

const CUSTOM_REGISTRY = "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address;
const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const C_TOKEN = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;
const OTHER_C_TOKEN = getAddress("0x3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c");
const LOCAL_CHAIN = 31337;
const REMOTE_LIST = "https://tokens.example/list.json";

const pairs = Array.from({ length: 5 }, (_, i) => ({
  tokenAddress: getAddress(`0x${"a".repeat(39)}${i}`),
  confidentialTokenAddress: getAddress(`0x${"b".repeat(39)}${i}`),
}));
const listedPairs = Object.fromEntries(
  pairs.map((pair) => [pair.tokenAddress, pair.confidentialTokenAddress]),
);

interface ListEntry {
  chainId: number;
  address: string;
  extensions?: { underlying: string };
}

function entry(pair: { tokenAddress: Address; confidentialTokenAddress: Address }, chainId = 1) {
  return {
    chainId,
    address: pair.confidentialTokenAddress,
    extensions: { underlying: pair.tokenAddress },
  };
}

function tokenListUrl(tokens: ListEntry[]): string {
  return `data:application/json,${encodeURIComponent(JSON.stringify({ name: "test", tokens }))}`;
}

/** Answers `fetch` with `respond()`, restored when the test ends. */
function stubFetch(respond: () => Response) {
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => respond());
  onTestFinished(() => spy.mockRestore());
  return spy;
}

function listResponse(tokens: ListEntry[]): Response {
  return new Response(JSON.stringify({ tokens }));
}

describe("WrappersRegistry", () => {
  describe("getRegistryAddress", () => {
    test("overrides take precedence over defaults", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      const registry = new WrappersRegistry({
        provider,
        registryAddresses: { [1]: CUSTOM_REGISTRY },
      });
      const addr = await registry.getRegistryAddress();
      expect(addr).toBe(CUSTOM_REGISTRY);
    });

    test("throws ConfigurationError for unconfigured chain", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(99999);
      const registry = new WrappersRegistry({ provider });
      await expect(registry.getRegistryAddress()).rejects.toThrow(ConfigurationError);
      await expect(registry.getRegistryAddress()).rejects.toThrow(/99999/);
    });
  });

  describe("getConfidentialToken", () => {
    // A registry not upgraded yet costs a second read in its own form.
    for (const [version, reads] of [
      [1, 2],
      [2, 1],
    ] as const) {
      test(`returns the wrapper a v${version} registry lists, in ${reads} read(s)`, async ({
        provider,
      }) => {
        mockRegistry(provider, version, { [TOKEN]: C_TOKEN });
        const registry = new WrappersRegistry({ provider });

        await expect(registry.getConfidentialToken(TOKEN)).resolves.toBe(C_TOKEN);
        expect(provider.readContract).toHaveBeenCalledTimes(reads);
      });
    }

    for (const version of [1, 2] as const) {
      test(`returns null for a token a v${version} registry does not list or revoked`, async ({
        provider,
      }) => {
        mockRegistry(provider, version, { [TOKEN]: C_TOKEN }, { revoked: [C_TOKEN] });
        const registry = new WrappersRegistry({ provider });

        await expect(registry.getConfidentialToken(TOKEN)).resolves.toBeNull();
        await expect(registry.getConfidentialToken(pairs[0]!.tokenAddress)).resolves.toBeNull();
      });
    }

    test("shares one registry read between concurrent lookups of a token", async ({ provider }) => {
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });
      const registry = new WrappersRegistry({ provider });

      const answers = await Promise.all([
        registry.getConfidentialToken(TOKEN),
        registry.getConfidentialToken(TOKEN),
      ]);

      expect(answers).toEqual([C_TOKEN, C_TOKEN]);
      expect(provider.readContract).toHaveBeenCalledTimes(1);
    });
  });

  describe("getUnderlyingToken", () => {
    for (const version of [1, 2] as const) {
      test(`returns the underlying token of a wrapper a v${version} registry lists`, async ({
        provider,
      }) => {
        mockRegistry(provider, version, { [TOKEN]: C_TOKEN });
        const registry = new WrappersRegistry({ provider });

        await expect(registry.getUnderlyingToken(C_TOKEN)).resolves.toBe(TOKEN);
      });
    }

    test("returns null for a wrapper the registry does not map back to", async ({ provider }) => {
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN }, { underlying: { [OTHER_C_TOKEN]: TOKEN } });
      const registry = new WrappersRegistry({ provider });

      await expect(registry.getUnderlyingToken(OTHER_C_TOKEN)).resolves.toBeNull();
    });

    test("rethrows a failed underlying() read that is not a revert", async ({ provider }) => {
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });
      vi.mocked(provider.readContract).mockRejectedValueOnce(new Error("RPC timeout"));
      const registry = new WrappersRegistry({ provider });

      await expect(registry.getUnderlyingToken(C_TOKEN)).rejects.toThrow("RPC timeout");
      await expect(registry.getUnderlyingToken(C_TOKEN)).resolves.toBe(TOKEN);
    });

    test("returns null for a contract that is not a wrapper", async ({ provider }) => {
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });
      const registry = new WrappersRegistry({ provider });

      await expect(registry.getUnderlyingToken(OTHER_C_TOKEN)).resolves.toBeNull();
    });

    test("returns null for an address with no code", async ({ provider }) => {
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });
      // What EthersProvider throws when the call returns no data.
      vi.mocked(provider.readContract).mockRejectedValueOnce(new AbiDecodingZeroDataError());
      const registry = new WrappersRegistry({ provider });

      await expect(registry.getUnderlyingToken(OTHER_C_TOKEN)).resolves.toBeNull();
    });
  });

  describe("listPairs from a token list", () => {
    test("reads the preset's list with the preset's registry", async ({ provider }) => {
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });
      const pair = { tokenAddress: TOKEN, confidentialTokenAddress: C_TOKEN };
      const fetchList = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(async (url) =>
          url === mainnet.tokenListUrl
            ? new Response(JSON.stringify({ tokens: [entry(pair)] }))
            : new Response(null, { status: 404 }),
        );
      onTestFinished(() => fetchList.mockRestore());
      const registry = new WrappersRegistry({ provider });

      await expect(registry.listPairs()).resolves.toMatchObject({ items: [pair], total: 1 });
    });

    test("lists the token list entries the registry maps the same way", async ({ provider }) => {
      mockRegistry(provider, 2, listedPairs);
      const registry = new WrappersRegistry({
        provider,
        tokenListUrls: {
          1: tokenListUrl([
            entry(pairs[0]!),
            // Same wrapper twice: listed once.
            entry(pairs[0]!),
            // Another chain's entry.
            entry(pairs[1]!, 137),
            // An entry this version cannot read.
            { chainId: 1, address: pairs[2]!.confidentialTokenAddress },
            // A wrapper the registry does not list for this token.
            entry({ tokenAddress: pairs[3]!.tokenAddress, confidentialTokenAddress: C_TOKEN }),
            entry(pairs[4]!),
          ]),
        },
      });

      const result = await registry.listPairs();

      expect(result.items).toEqual([pairs[0], pairs[4]]);
      expect(result.total).toBe(2);
    });

    test("drops the pairs a v1 registry revoked", async ({ provider }) => {
      mockRegistry(provider, 1, listedPairs, { revoked: [pairs[1]!.confidentialTokenAddress] });
      const registry = new WrappersRegistry({
        provider,
        tokenListUrls: { 1: tokenListUrl(pairs.slice(0, 2).map((pair) => entry(pair))) },
      });

      const result = await registry.listPairs();

      expect(result.items).toEqual([pairs[0]]);
    });

    test("pages through the list", async ({ provider }) => {
      mockRegistry(provider, 2, listedPairs);
      const registry = new WrappersRegistry({
        provider,
        tokenListUrls: { 1: tokenListUrl(pairs.map((pair) => entry(pair))) },
      });

      const pages = await Promise.all(
        [1, 2, 3, 4].map((page) => registry.listPairs({ page, pageSize: 2 })),
      );

      expect(pages.map((p) => p.items)).toEqual([
        pairs.slice(0, 2),
        pairs.slice(2, 4),
        pairs.slice(4),
        [],
      ]);
      expect(pages.every((p) => p.total === 5)).toBe(true);
    });

    test("returns pairs the caller can change without changing the next answer", async ({
      provider,
    }) => {
      mockRegistry(provider, 2, listedPairs);
      const registry = new WrappersRegistry({
        provider,
        tokenListUrls: { 1: tokenListUrl(pairs.slice(0, 2).map((pair) => entry(pair))) },
      });

      const { items } = await registry.listPairs();
      Object.assign(items[0]!, { tokenAddress: TOKEN });

      await expect(registry.listPairs()).resolves.toMatchObject({ items: pairs.slice(0, 2) });
    });

    test("shares one token list read between concurrent calls", async ({ provider }) => {
      mockRegistry(provider, 1, listedPairs);
      const fetchList = stubFetch(() => listResponse(pairs.map((pair) => entry(pair))));
      const registry = new WrappersRegistry({ provider, tokenListUrls: { 1: REMOTE_LIST } });

      const results = await Promise.all([1, 2, 3].map(() => registry.listPairs()));

      expect(results.map((result) => result.total)).toEqual([5, 5, 5]);
      expect(fetchList).toHaveBeenCalledTimes(1);
    });

    test("does not cache a token list read that refresh() overtook", async ({ provider }) => {
      mockRegistry(provider, 2, listedPairs);
      let release!: () => void;
      const fetchList = stubFetch(() => listResponse([entry(pairs[0]!)]));
      fetchList.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(listResponse(pairs.map((pair) => entry(pair))));
          }),
      );
      const registry = new WrappersRegistry({ provider, tokenListUrls: { 1: REMOTE_LIST } });

      const stale = registry.listPairs();
      await vi.waitFor(() => expect(fetchList).toHaveBeenCalledTimes(1));
      registry.refresh();
      release();
      await expect(stale).resolves.toMatchObject({ total: 5 });

      await expect(registry.listPairs()).resolves.toMatchObject({ total: 1 });
      expect(fetchList).toHaveBeenCalledTimes(2);
    });

    test("enriches pairs when metadata: true", async ({ provider }) => {
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });
      const answers: Record<string, unknown> = {
        [`${TOKEN}:name`]: "USD Coin",
        [`${TOKEN}:symbol`]: "USDC",
        [`${TOKEN}:decimals`]: 6,
        [`${TOKEN}:totalSupply`]: 1_000_000n,
        [`${C_TOKEN}:name`]: "Confidential USDC",
        [`${C_TOKEN}:symbol`]: "cUSDC",
        [`${C_TOKEN}:decimals`]: 6,
      };
      const registryReads = vi.mocked(provider.readContract).getMockImplementation()!;
      vi.mocked(provider.readContract).mockImplementation(async (config: any) => {
        const key = `${config.address}:${config.functionName}`;
        return key in answers ? answers[key] : registryReads(config);
      });
      const registry = new WrappersRegistry({
        provider,
        tokenListUrls: {
          1: tokenListUrl([entry({ tokenAddress: TOKEN, confidentialTokenAddress: C_TOKEN })]),
        },
      });

      const result = await registry.listPairs({ metadata: true });

      expect(result.items).toEqual([
        {
          tokenAddress: TOKEN,
          confidentialTokenAddress: C_TOKEN,
          underlying: { name: "USD Coin", symbol: "USDC", decimals: 6, totalSupply: 1_000_000n },
          confidential: { name: "Confidential USDC", symbol: "cUSDC", decimals: 6 },
        },
      ]);
    });

    test("marks a pair whose metadata cannot be read instead of failing the page", async ({
      provider,
    }) => {
      mockRegistry(provider, 2, listedPairs);
      const [readable, unreadable] = [pairs[0]!, pairs[1]!];
      const registryReads = vi.mocked(provider.readContract).getMockImplementation()!;
      vi.mocked(provider.readContract).mockImplementation(async (config: any) => {
        if (config.address === unreadable.tokenAddress && config.functionName === "symbol") {
          throw new Error("execution reverted");
        }
        const metadata: Record<string, unknown> = {
          name: "Token",
          symbol: "TKN",
          decimals: 6,
          totalSupply: 1n,
        };
        return config.functionName in metadata
          ? metadata[config.functionName]
          : registryReads(config);
      });
      const registry = new WrappersRegistry({
        provider,
        tokenListUrls: { 1: tokenListUrl([entry(readable), entry(unreadable)]) },
      });

      const result = await registry.listPairs({ metadata: true });

      expect(result.total).toBe(2);
      expect(result.items[0]).toEqual({
        ...readable,
        underlying: { name: "Token", symbol: "TKN", decimals: 6, totalSupply: 1n },
        confidential: { name: "Token", symbol: "TKN", decimals: 6 },
      });
      expect(result.items[1]).toMatchObject({ ...unreadable, metadataFailed: true });
    });
  });

  describe("listPairs with metadata", () => {
    const metadataReads = new Set(["name", "symbol", "decimals", "totalSupply"]);
    const metadataOf = (pair: (typeof pairs)[number], i: number) => ({
      ...pair,
      underlying: { name: `Token ${i}`, symbol: `T${i}`, decimals: 18, totalSupply: BigInt(i) },
      confidential: { name: `Confidential ${i}`, symbol: `cT${i}`, decimals: 6 },
    });
    const failedMetadata = {
      metadataFailed: true,
      underlying: { name: "Unknown", symbol: "???", decimals: 0, totalSupply: 0n },
      confidential: { name: "Unknown", symbol: "???", decimals: 0 },
    };

    /**
     * Answers the metadata reads of `pairs` on top of a registry that lists them, and
     * reverts every read on `reverting`. Returns a `multicall` that answers the same reads,
     * and the most `readContract` metadata reads that were in flight at once.
     */
    function mockTokens(provider: GenericProvider, reverting?: Address) {
      mockRegistry(provider, 2, listedPairs);
      const registryReads = vi.mocked(provider.readContract).getMockImplementation()!;
      const answer = (config: any) => {
        const i = pairs.findIndex(
          (pair) =>
            pair.tokenAddress === config.address ||
            pair.confidentialTokenAddress === config.address,
        );
        if (config.address === reverting) {
          throw new Error("execution reverted");
        }
        const pair = pairs[i]!;
        const side = config.address === pair.tokenAddress ? "underlying" : "confidential";
        return (metadataOf(pair, i)[side] as Record<string, unknown>)[config.functionName];
      };
      const inFlight = { now: 0, max: 0 };
      vi.mocked(provider.readContract).mockImplementation(async (config: any) => {
        if (!metadataReads.has(config.functionName)) {
          return registryReads(config);
        }
        inFlight.max = Math.max(inFlight.max, ++inFlight.now);
        await Promise.resolve();
        inFlight.now--;
        return answer(config);
      });
      const multicall = vi.fn(async ({ calls }: { calls: readonly unknown[] }) =>
        calls.map(answer),
      ) as unknown as NonNullable<GenericProvider["multicall"]>;
      return { multicall, inFlight };
    }

    function listRegistry(provider: GenericProvider) {
      return new WrappersRegistry({
        provider,
        tokenListUrls: { 1: tokenListUrl(pairs.map((pair) => entry(pair))) },
      });
    }

    test("reads the metadata of a page in one multicall", async ({ provider }) => {
      const { multicall } = mockTokens(provider);
      provider.multicall = multicall;

      const result = await listRegistry(provider).listPairs({ metadata: true });

      expect(result.items).toEqual(pairs.map((pair, i) => metadataOf(pair, i)));
      expect(multicall).toHaveBeenCalledTimes(1);
      const reads = vi.mocked(provider.readContract).mock.calls.map(([c]) => c.functionName);
      expect(reads.filter((name) => metadataReads.has(name))).toEqual([]);
    });

    test("marks only the pair whose metadata read reverts as failed", async ({ provider }) => {
      const { multicall } = mockTokens(provider, pairs[2]!.confidentialTokenAddress);
      provider.multicall = multicall;

      const result = await listRegistry(provider).listPairs({ metadata: true });

      expect(result.items).toEqual(
        pairs.map((pair, i) => (i === 2 ? { ...pair, ...failedMetadata } : metadataOf(pair, i))),
      );
      expect(multicall).toHaveBeenCalledTimes(1 + pairs.length);
    });

    test("reads a few pairs at a time without multicall", async ({ provider }) => {
      const { inFlight } = mockTokens(provider, pairs[2]!.tokenAddress);

      const result = await listRegistry(provider).listPairs({ metadata: true });

      expect(result.items).toEqual(
        pairs.map((pair, i) => (i === 2 ? { ...pair, ...failedMetadata } : metadataOf(pair, i))),
      );
      expect(inFlight.max).toBeLessThan(pairs.length * 7);
    });

    test("reads only the pairs that are not cached", async ({ provider }) => {
      const { multicall } = mockTokens(provider);
      provider.multicall = multicall;
      const registry = listRegistry(provider);
      await registry.listPairs({ metadata: true, page: 2, pageSize: 1 });
      vi.mocked(multicall).mockClear();

      const result = await registry.listPairs({ metadata: true, pageSize: 3 });

      expect(result.items).toEqual(pairs.slice(0, 3).map((pair, i) => metadataOf(pair, i)));
      expect(multicall).toHaveBeenCalledTimes(1);
      const read = vi.mocked(multicall).mock.calls[0]![0].calls.map((call: any) => call.address);
      expect(new Set(read)).toEqual(
        new Set(
          [0, 2].flatMap((i) => [pairs[i]!.tokenAddress, pairs[i]!.confidentialTokenAddress]),
        ),
      );

      await registry.listPairs({ metadata: true, pageSize: 3 });
      expect(multicall).toHaveBeenCalledTimes(1);
    });
  });

  describe("listPairs without a token list", () => {
    test("throws ConfigurationError on a chain without a token list", async ({ provider }) => {
      mockRegistry(provider, 2, listedPairs, { chainId: LOCAL_CHAIN });
      const registry = new WrappersRegistry({
        provider,
        registryAddresses: { [LOCAL_CHAIN]: CUSTOM_REGISTRY },
      });

      await expect(registry.listPairs()).rejects.toThrow(ConfigurationError);
    });

    test("throws TokenListReadFailedError when the list cannot be read", async ({ provider }) => {
      mockRegistry(provider, 2, listedPairs);
      const notJson = new WrappersRegistry({
        provider,
        tokenListUrls: { 1: "data:application/json,not-json" },
      });
      const notAList = new WrappersRegistry({
        provider,
        tokenListUrls: { 1: "data:application/json,%7B%7D" },
      });

      await expect(notJson.listPairs()).rejects.toThrow(TokenListReadFailedError);
      await expect(notAList.listPairs()).rejects.toThrow(TokenListReadFailedError);
    });

    test("throws TokenListReadFailedError when the list does not answer in time", async ({
      provider,
    }) => {
      mockRegistry(provider, 2, listedPairs);
      const fetchList = vi.spyOn(globalThis, "fetch").mockImplementation(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            const signal = init?.signal;
            if (signal?.aborted) {
              reject(signal.reason);
            }
            signal?.addEventListener("abort", () => reject(signal.reason));
          }),
      );
      const timeout = vi
        .spyOn(AbortSignal, "timeout")
        .mockImplementation(() =>
          AbortSignal.abort(new DOMException("The operation timed out.", "TimeoutError")),
        );
      onTestFinished(() => {
        fetchList.mockRestore();
        timeout.mockRestore();
      });
      const registry = new WrappersRegistry({ provider, tokenListUrls: { 1: REMOTE_LIST } });

      await expect(registry.listPairs()).rejects.toThrow(TokenListReadFailedError);
    });

    test("reads the token list again after a failed read", async ({ provider }) => {
      mockRegistry(provider, 2, listedPairs);
      let response = () => new Response(null, { status: 404 });
      stubFetch(() => response());
      const registry = new WrappersRegistry({ provider, tokenListUrls: { 1: REMOTE_LIST } });

      await expect(registry.listPairs()).rejects.toThrow(TokenListReadFailedError);
      response = () => listResponse([entry(pairs[0]!)]);
      await expect(registry.listPairs()).resolves.toMatchObject({ items: [pairs[0]], total: 1 });
    });

    test("does not use the preset's list when the registry replaces the preset's", async ({
      provider,
    }) => {
      mockRegistry(provider, 2, listedPairs);
      const fetchList = stubFetch(() => new Response(null, { status: 404 }));
      const registry = new WrappersRegistry({
        provider,
        registryAddresses: { [1]: CUSTOM_REGISTRY },
      });

      await expect(registry.listPairs()).rejects.toThrow(ConfigurationError);
      expect(fetchList).not.toHaveBeenCalled();
    });

    test("rejects invalid pagination", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      const registry = new WrappersRegistry({ provider });

      await expect(registry.listPairs({ page: 0 })).rejects.toThrow(/page must be >= 1/);
      await expect(registry.listPairs({ pageSize: 0 })).rejects.toThrow(/pageSize must be >= 1/);
    });
  });

  describe("caching", () => {
    test("caches lookups until refresh()", async ({ provider }) => {
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });
      const registry = new WrappersRegistry({ provider });

      await registry.getConfidentialToken(TOKEN);
      await registry.getConfidentialToken(TOKEN);
      expect(provider.readContract).toHaveBeenCalledTimes(1);

      registry.refresh();
      await registry.getConfidentialToken(TOKEN);
      expect(provider.readContract).toHaveBeenCalledTimes(2);
    });

    test("reads the token list and the registry again once results expire", async ({
      provider,
    }) => {
      mockRegistry(provider, 1, listedPairs, { chainId: LOCAL_CHAIN });
      let tokens = pairs.map((pair) => entry(pair, LOCAL_CHAIN));
      stubFetch(() => listResponse(tokens));
      const registry = new WrappersRegistry({
        provider,
        registryAddresses: { [LOCAL_CHAIN]: CUSTOM_REGISTRY },
        tokenListUrls: { [LOCAL_CHAIN]: REMOTE_LIST },
        registryTTL: 0,
      });
      await expect(registry.listPairs()).resolves.toMatchObject({ total: 5 });

      const pair = { tokenAddress: TOKEN, confidentialTokenAddress: C_TOKEN };
      tokens = [entry(pair, LOCAL_CHAIN)];
      mockRegistry(provider, 1, { [TOKEN]: C_TOKEN }, { chainId: LOCAL_CHAIN });

      await expect(registry.listPairs()).resolves.toMatchObject({ items: [pair], total: 1 });
    });

    test("finds a token registered after a lookup missed it once results expire", async ({
      provider,
    }) => {
      mockRegistry(provider, 2, {});
      const registry = new WrappersRegistry({ provider, registryTTL: 0 });
      await expect(registry.getConfidentialToken(TOKEN)).resolves.toBeNull();

      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });

      await expect(registry.getConfidentialToken(TOKEN)).resolves.toBe(C_TOKEN);
    });

    test("reads metadata again after a failed read once results expire", async ({ provider }) => {
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });
      const registryReads = vi.mocked(provider.readContract).getMockImplementation()!;
      const metadata: Record<string, unknown> = {
        name: "Token",
        symbol: "TKN",
        decimals: 6,
        totalSupply: 1n,
      };
      let metadataReadable = false;
      vi.mocked(provider.readContract).mockImplementation(async (config: any) => {
        if (!(config.functionName in metadata)) {
          return registryReads(config);
        }
        if (!metadataReadable) {
          throw new Error("RPC timeout");
        }
        return metadata[config.functionName];
      });
      const pair = { tokenAddress: TOKEN, confidentialTokenAddress: C_TOKEN };
      const registry = new WrappersRegistry({
        provider,
        tokenListUrls: { 1: tokenListUrl([entry(pair)]) },
        registryTTL: 0,
      });
      await expect(registry.listPairs({ metadata: true })).resolves.toMatchObject({
        items: [{ metadataFailed: true }],
      });

      metadataReadable = true;

      await expect(registry.listPairs({ metadata: true })).resolves.toMatchObject({
        items: [
          {
            ...pair,
            underlying: { name: "Token", symbol: "TKN", decimals: 6, totalSupply: 1n },
            confidential: { name: "Token", symbol: "TKN", decimals: 6 },
          },
        ],
      });
    });

    test("keeps lookups apart per chain for a registry at the same address", async ({
      provider,
    }) => {
      const registry = new WrappersRegistry({
        provider,
        registryAddresses: { [1]: CUSTOM_REGISTRY, [LOCAL_CHAIN]: CUSTOM_REGISTRY },
      });
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });
      await expect(registry.getConfidentialToken(TOKEN)).resolves.toBe(C_TOKEN);
      await expect(registry.getUnderlyingToken(C_TOKEN)).resolves.toBe(TOKEN);

      mockRegistry(provider, 1, { [TOKEN]: OTHER_C_TOKEN }, { chainId: LOCAL_CHAIN });
      await expect(registry.getConfidentialToken(TOKEN)).resolves.toBe(OTHER_C_TOKEN);
      await expect(registry.getUnderlyingToken(C_TOKEN)).resolves.toBeNull();
    });

    test("rejects invalid registryTTL config", ({ provider }) => {
      expect(() => new WrappersRegistry({ provider, registryTTL: -1 })).toThrow();
      expect(() => new WrappersRegistry({ provider, registryTTL: NaN })).toThrow();
      expect(() => new WrappersRegistry({ provider, registryTTL: 1.5 })).toThrow();
    });
  });

  describe("ZamaSDK.registry", () => {
    test("lists from the token list of the SDK's chain", async ({
      createSDK,
      createMockChain,
      provider,
    }) => {
      const sdk = createSDK({
        chains: [
          createMockChain({
            id: 1,
            registryAddress: CUSTOM_REGISTRY,
            tokenListUrl: tokenListUrl([
              entry({ tokenAddress: TOKEN, confidentialTokenAddress: C_TOKEN }),
            ]),
          }),
        ],
      });
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });

      const result = await sdk.createWrappersRegistry().listPairs();

      expect(result.items).toEqual([{ tokenAddress: TOKEN, confidentialTokenAddress: C_TOKEN }]);
    });
  });

  describe("ZamaSDK.createWrappersRegistry", () => {
    test("passes overrides through", async ({ sdk, provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(LOCAL_CHAIN);
      const registry = sdk.createWrappersRegistry({ [LOCAL_CHAIN]: CUSTOM_REGISTRY });
      const addr = await registry.getRegistryAddress();
      expect(addr).toBe(CUSTOM_REGISTRY);
    });

    test("overrides take precedence over chain-derived addresses", async ({
      createSDK,
      createMockChain,
      provider,
    }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(LOCAL_CHAIN);
      const sdk = createSDK({
        chains: [createMockChain({ id: LOCAL_CHAIN, registryAddress: CUSTOM_REGISTRY })],
      });
      const registry = sdk.createWrappersRegistry({ [LOCAL_CHAIN]: sepolia.registryAddress! });

      await expect(registry.getRegistryAddress()).resolves.toBe(sepolia.registryAddress!);
    });

    test("rejects invalid registryTTL from the SDK constructor", ({ createSDK }) => {
      expect(() => createSDK({ registryTTL: -1 })).toThrow();
    });
  });
});
