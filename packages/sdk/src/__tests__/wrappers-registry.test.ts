import { AbiDecodingZeroDataError, type Address, getAddress, zeroAddress } from "viem";
import type { TokenWrapperPair } from "../contracts";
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
const OTHER_C_TOKEN = "0x3c3C3c3C3c3C3c3C3c3c3C3c3c3C3c3C3c3c3C3c" as Address;
const LOCAL_CHAIN = 31337;
const OTHER_LOCAL_CHAIN = 31338;
const UNREADABLE_LIST = "data:application/json,not-json";
const REMOTE_LIST = "https://tokens.example/list.json";

const pairs = Array.from({ length: 5 }, (_, i) => ({
  tokenAddress: getAddress(`0x${"a".repeat(39)}${i}`),
  confidentialTokenAddress: getAddress(`0x${"b".repeat(39)}${i}`),
}));
const valid = (pair: { tokenAddress: Address; confidentialTokenAddress: Address }) => ({
  ...pair,
  isValid: true,
});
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
    for (const version of [1, 2] as const) {
      test(`returns the wrapper a v${version} registry lists, and null for an unlisted token`, async ({
        provider,
      }) => {
        mockRegistry(provider, version, { [TOKEN]: C_TOKEN });
        const registry = new WrappersRegistry({ provider });

        await expect(registry.getConfidentialToken(TOKEN)).resolves.toEqual({
          confidentialTokenAddress: C_TOKEN,
          isValid: true,
        });
        await expect(registry.getConfidentialToken(pairs[0]!.tokenAddress)).resolves.toBeNull();
        await expect(registry.getConfidentialTokenAddress(TOKEN)).resolves.toEqual([true, C_TOKEN]);
      });
    }

    test("returns isValid: false for a token a v1 registry revoked", async ({ provider }) => {
      mockRegistry(provider, 1, { [TOKEN]: C_TOKEN }, { revoked: [C_TOKEN] });
      const registry = new WrappersRegistry({ provider });

      await expect(registry.getConfidentialToken(TOKEN)).resolves.toEqual({
        confidentialTokenAddress: C_TOKEN,
        isValid: false,
      });
      await expect(registry.getUnderlyingToken(C_TOKEN)).resolves.toEqual({
        tokenAddress: TOKEN,
        isValid: false,
      });
      await expect(registry.getTokenAddress(C_TOKEN)).resolves.toEqual([false, TOKEN]);
      await expect(registry.isConfidentialTokenValid(C_TOKEN)).resolves.toBe(false);
    });

    test("reads each chain's registry at a shared address as its own version", async ({
      provider,
    }) => {
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN }, { chainId: LOCAL_CHAIN });
      const upgradedReads = vi.mocked(provider.readContract).getMockImplementation()!;
      mockRegistry(provider, 1, { [TOKEN]: OTHER_C_TOKEN, ...listedPairs });
      const legacyReads = vi.mocked(provider.readContract).getMockImplementation()!;
      let chainId = LOCAL_CHAIN;
      vi.mocked(provider.getChainId).mockImplementation(async () => chainId);
      vi.mocked(provider.readContract).mockImplementation((config) =>
        (chainId === LOCAL_CHAIN ? upgradedReads : legacyReads)(config),
      );
      const registry = new WrappersRegistry({
        provider,
        registryAddresses: { [LOCAL_CHAIN]: CUSTOM_REGISTRY, [OTHER_LOCAL_CHAIN]: CUSTOM_REGISTRY },
      });

      await expect(registry.getConfidentialToken(TOKEN)).resolves.toEqual({
        confidentialTokenAddress: C_TOKEN,
        isValid: true,
      });
      await expect(registry.getUnderlyingToken(C_TOKEN)).resolves.toEqual({
        tokenAddress: TOKEN,
        isValid: true,
      });
      chainId = OTHER_LOCAL_CHAIN;
      await expect(registry.getConfidentialToken(TOKEN)).resolves.toEqual({
        confidentialTokenAddress: getAddress(OTHER_C_TOKEN),
        isValid: true,
      });
      await expect(registry.getConfidentialToken(pairs[0]!.tokenAddress)).resolves.toEqual({
        confidentialTokenAddress: pairs[0]!.confidentialTokenAddress,
        isValid: true,
      });
      await expect(registry.getUnderlyingToken(C_TOKEN)).resolves.toBeNull();
      await expect(registry.listPairs()).resolves.toMatchObject({ total: 6 });
      chainId = LOCAL_CHAIN;
      // Past the v1 chain's total, so only a total read from the v1 chain's cache would answer.
      await expect(registry.listPairs({ page: 2 })).rejects.toThrow(/execution reverted/);
    });

    test("rethrows a failed v1 read instead of taking the v1 answer as a v2 address", async ({
      provider,
    }) => {
      mockRegistry(provider, 1, { [TOKEN]: C_TOKEN });
      const reads = vi.mocked(provider.readContract).getMockImplementation()!;
      vi.mocked(provider.readContract).mockImplementationOnce(() =>
        Promise.reject(new Error("RPC timeout")),
      );
      const registry = new WrappersRegistry({ provider });

      await expect(registry.getConfidentialToken(TOKEN)).rejects.toThrow("RPC timeout");

      vi.mocked(provider.readContract).mockImplementation(reads);
      await expect(registry.getConfidentialToken(TOKEN)).resolves.toEqual({
        confidentialTokenAddress: C_TOKEN,
        isValid: true,
      });
    });
  });

  describe("getUnderlyingToken", () => {
    for (const version of [1, 2] as const) {
      test(`returns the underlying token of a wrapper a v${version} registry lists`, async ({
        provider,
      }) => {
        mockRegistry(provider, version, { [TOKEN]: C_TOKEN });
        const registry = new WrappersRegistry({ provider });

        await expect(registry.getUnderlyingToken(C_TOKEN)).resolves.toEqual({
          tokenAddress: TOKEN,
          isValid: true,
        });
        await expect(registry.getTokenAddress(C_TOKEN)).resolves.toEqual([true, TOKEN]);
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
      await expect(registry.getUnderlyingToken(C_TOKEN)).resolves.toEqual({
        tokenAddress: TOKEN,
        isValid: true,
      });
    });

    test("returns null for a contract that is not a wrapper", async ({ provider }) => {
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });
      const registry = new WrappersRegistry({ provider });

      await expect(registry.getUnderlyingToken(OTHER_C_TOKEN)).resolves.toBeNull();
      await expect(registry.getTokenAddress(OTHER_C_TOKEN)).resolves.toEqual([false, zeroAddress]);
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

      await expect(registry.listPairs()).resolves.toMatchObject({ items: [valid(pair)], total: 1 });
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

      expect(result.items).toEqual([valid(pairs[0]!), valid(pairs[4]!)]);
      expect(result.total).toBe(2);
    });

    test("drops the pairs a v1 registry revoked", async ({ provider }) => {
      mockRegistry(provider, 1, listedPairs, { revoked: [pairs[1]!.confidentialTokenAddress] });
      const registry = new WrappersRegistry({
        provider,
        tokenListUrls: { 1: tokenListUrl(pairs.slice(0, 2).map((pair) => entry(pair))) },
      });

      const result = await registry.listPairs();

      expect(result.items).toEqual([valid(pairs[0]!)]);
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
        pairs.slice(0, 2).map(valid),
        pairs.slice(2, 4).map(valid),
        pairs.slice(4).map(valid),
        [],
      ]);
      expect(pages.every((p) => p.total === 5)).toBe(true);
    });

    test("the deprecated enumeration getters read the list on an upgraded registry", async ({
      provider,
    }) => {
      mockRegistry(provider, 2, listedPairs);
      const registry = new WrappersRegistry({
        provider,
        tokenListUrls: { 1: tokenListUrl(pairs.slice(0, 3).map((pair) => entry(pair))) },
      });

      await expect(registry.getTokenPairs()).resolves.toEqual(pairs.slice(0, 3).map(valid));
      await expect(registry.getTokenPairsLength()).resolves.toBe(3n);
      await expect(registry.getTokenPairsSlice(1n, 3n)).resolves.toEqual(
        pairs.slice(1, 3).map(valid),
      );
      await expect(registry.getTokenPair(2n)).resolves.toEqual(valid(pairs[2]!));
      await expect(registry.getTokenPair(3n)).rejects.toThrow(ConfigurationError);
    });

    test("returns pairs the caller can change without changing the next answer", async ({
      provider,
    }) => {
      mockRegistry(provider, 2, listedPairs);
      const registry = new WrappersRegistry({
        provider,
        tokenListUrls: { 1: tokenListUrl(pairs.slice(0, 2).map((pair) => entry(pair))) },
      });

      const all = (await registry.getTokenPairs()) as TokenWrapperPair[];
      Object.assign(all[0]!, { isValid: false });
      all.pop();
      Object.assign(await registry.getTokenPair(1n), { isValid: false });

      await expect(registry.getTokenPairs()).resolves.toEqual(pairs.slice(0, 2).map(valid));
    });

    test("shares one token list read between concurrent calls", async ({ provider }) => {
      mockRegistry(provider, 1, listedPairs);
      const fetchList = stubFetch(() => listResponse(pairs.map((pair) => entry(pair))));
      const registry = new WrappersRegistry({ provider, tokenListUrls: { 1: REMOTE_LIST } });

      const results = await Promise.all([1, 2, 3].map(() => registry.listPairs()));

      expect(results.map((result) => result.total)).toEqual([5, 5, 5]);
      expect(fetchList).toHaveBeenCalledTimes(1);
      const confirmations = vi
        .mocked(provider.readContract)
        .mock.calls.filter(([config]) => config.functionName === "getConfidentialTokenAddress");
      expect(confirmations).toHaveLength(pairs.length);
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
          isValid: true,
          underlying: { name: "USD Coin", symbol: "USDC", decimals: 6, totalSupply: 1_000_000n },
          confidential: { name: "Confidential USDC", symbol: "cUSDC", decimals: 6 },
        },
      ]);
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
     * Answers the metadata reads of `pairs` on top of a v1 registry that lists them, and
     * reverts every read on `reverting`. Returns a `multicall` that answers the same reads,
     * and the most `readContract` metadata reads that were in flight at once.
     */
    function mockTokens(provider: GenericProvider, reverting?: Address) {
      mockRegistry(provider, 1, listedPairs, { chainId: LOCAL_CHAIN });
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

    function chainRegistry(provider: GenericProvider) {
      return new WrappersRegistry({
        provider,
        registryAddresses: { [LOCAL_CHAIN]: CUSTOM_REGISTRY },
      });
    }

    test("reads the metadata of a page in one multicall", async ({ provider }) => {
      const { multicall } = mockTokens(provider);
      provider.multicall = multicall;

      const result = await chainRegistry(provider).listPairs({ metadata: true });

      expect(result.items).toEqual(pairs.map((pair, i) => valid(metadataOf(pair, i))));
      expect(multicall).toHaveBeenCalledTimes(1);
      const reads = vi.mocked(provider.readContract).mock.calls.map(([c]) => c.functionName);
      expect(reads.filter((name) => metadataReads.has(name))).toEqual([]);
    });

    test("marks only the pair whose metadata read reverts as failed", async ({ provider }) => {
      const { multicall } = mockTokens(provider, pairs[2]!.confidentialTokenAddress);
      provider.multicall = multicall;

      const result = await chainRegistry(provider).listPairs({ metadata: true });

      expect(result.items).toEqual(
        pairs.map((pair, i) =>
          valid(i === 2 ? { ...pair, ...failedMetadata } : metadataOf(pair, i)),
        ),
      );
    });

    test("reads the metadata with single calls when multicall fails", async ({ provider }) => {
      const { inFlight } = mockTokens(provider);
      provider.multicall = vi.fn().mockRejectedValue(new Error("multicall failed"));

      const result = await chainRegistry(provider).listPairs({ metadata: true });

      expect(result.items).toEqual(pairs.map((pair, i) => valid(metadataOf(pair, i))));
      expect(inFlight.max).toBeLessThan(pairs.length * 7);
    });

    test("reads a few pairs at a time without multicall", async ({ provider }) => {
      const { inFlight } = mockTokens(provider, pairs[2]!.tokenAddress);

      const result = await chainRegistry(provider).listPairs({ metadata: true });

      expect(result.items).toEqual(
        pairs.map((pair, i) =>
          valid(i === 2 ? { ...pair, ...failedMetadata } : metadataOf(pair, i)),
        ),
      );
      expect(inFlight.max).toBeLessThan(pairs.length * 7);
    });

    test("reads only the pairs that are not cached", async ({ provider }) => {
      const { multicall } = mockTokens(provider);
      provider.multicall = multicall;
      const registry = chainRegistry(provider);
      await registry.listPairs({ metadata: true, page: 2, pageSize: 1 });
      vi.mocked(multicall).mockClear();

      const result = await registry.listPairs({ metadata: true, pageSize: 3 });

      expect(result.items).toEqual(pairs.slice(0, 3).map((pair, i) => valid(metadataOf(pair, i))));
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

  describe("listPairs from the on-chain enumeration", () => {
    test("reads it on a chain without a token list", async ({ provider }) => {
      mockRegistry(provider, 1, listedPairs, { chainId: LOCAL_CHAIN });
      const registry = new WrappersRegistry({
        provider,
        registryAddresses: { [LOCAL_CHAIN]: CUSTOM_REGISTRY },
      });

      const result = await registry.listPairs({ page: 2, pageSize: 2 });

      expect(result.items).toEqual(pairs.slice(2, 4).map(valid));
      expect(result.total).toBe(5);
      await expect(registry.getTokenPair(4n)).resolves.toEqual(valid(pairs[4]!));
      Object.assign(result.items[0]!, { isValid: false });
      await expect(registry.listPairs({ page: 2, pageSize: 2 })).resolves.toMatchObject({
        items: pairs.slice(2, 4).map(valid),
      });
    });

    test("reads it when the token list cannot be read and the registry is not upgraded", async ({
      provider,
    }) => {
      mockRegistry(provider, 1, listedPairs);
      const registry = new WrappersRegistry({ provider, tokenListUrls: { 1: UNREADABLE_LIST } });

      const result = await registry.listPairs();

      expect(result.items).toEqual(pairs.map(valid));
      await expect(registry.getTokenPairsLength()).resolves.toBe(5n);
    });

    test("reads it when the token list does not answer in time", async ({ provider }) => {
      mockRegistry(provider, 1, listedPairs);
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

      await expect(registry.listPairs()).resolves.toMatchObject({ total: 5 });
    });

    test("does not read a failed token list again until refresh()", async ({ provider }) => {
      mockRegistry(provider, 1, listedPairs);
      let response = () => new Response(null, { status: 404 });
      const fetchList = stubFetch(() => response());
      const registry = new WrappersRegistry({ provider, tokenListUrls: { 1: REMOTE_LIST } });

      await expect(registry.listPairs()).resolves.toMatchObject({ total: 5 });
      response = () => listResponse([entry(pairs[0]!)]);
      await expect(registry.listPairs()).resolves.toMatchObject({ total: 5 });
      expect(fetchList).toHaveBeenCalledTimes(1);

      registry.refresh();
      await expect(registry.listPairs()).resolves.toMatchObject({ total: 1 });
    });

    test("reads the token list again after a failed read when the registry is upgraded", async ({
      provider,
    }) => {
      mockRegistry(provider, 2, listedPairs);
      let response = () => new Response(null, { status: 404 });
      stubFetch(() => response());
      const registry = new WrappersRegistry({ provider, tokenListUrls: { 1: REMOTE_LIST } });

      await expect(registry.listPairs()).rejects.toThrow(TokenListReadFailedError);
      response = () => listResponse([entry(pairs[0]!)]);
      await expect(registry.listPairs()).resolves.toMatchObject({
        items: [valid(pairs[0]!)],
        total: 1,
      });
    });

    test("throws TokenListReadFailedError when the list cannot be read and the registry is upgraded", async ({
      provider,
    }) => {
      mockRegistry(provider, 2, listedPairs);
      const notJson = new WrappersRegistry({ provider, tokenListUrls: { 1: UNREADABLE_LIST } });
      const notAList = new WrappersRegistry({
        provider,
        tokenListUrls: { 1: "data:application/json,%7B%7D" },
      });

      await expect(notJson.listPairs()).rejects.toThrow(TokenListReadFailedError);
      await expect(notAList.getTokenPairs()).rejects.toThrow(TokenListReadFailedError);
    });

    test("reads it when the registry replaces the preset's", async ({ provider }) => {
      mockRegistry(provider, 1, listedPairs);
      const fetchList = stubFetch(() => new Response(null, { status: 404 }));
      const registry = new WrappersRegistry({
        provider,
        registryAddresses: { [1]: CUSTOM_REGISTRY },
      });

      await expect(registry.listPairs()).resolves.toMatchObject({ total: 5 });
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
      mockRegistry(provider, 1, { [TOKEN]: C_TOKEN });
      const registry = new WrappersRegistry({ provider });

      await registry.getConfidentialToken(TOKEN);
      await registry.getConfidentialToken(TOKEN);
      expect(provider.readContract).toHaveBeenCalledTimes(1);

      registry.refresh();
      await registry.getConfidentialToken(TOKEN);
      expect(provider.readContract).toHaveBeenCalledTimes(2);
    });

    test("reads the registry again once results expire", async ({ provider }) => {
      mockRegistry(provider, 1, listedPairs, { chainId: LOCAL_CHAIN });
      const registry = new WrappersRegistry({
        provider,
        registryAddresses: { [LOCAL_CHAIN]: CUSTOM_REGISTRY },
        registryTTL: 0,
      });
      await expect(registry.listPairs()).resolves.toMatchObject({ total: 5 });

      mockRegistry(provider, 1, { [TOKEN]: C_TOKEN }, { chainId: LOCAL_CHAIN });

      await expect(registry.listPairs()).resolves.toMatchObject({
        items: [valid({ tokenAddress: TOKEN, confidentialTokenAddress: C_TOKEN })],
        total: 1,
      });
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

      expect(result.items).toEqual([
        valid({ tokenAddress: TOKEN, confidentialTokenAddress: C_TOKEN }),
      ]);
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
