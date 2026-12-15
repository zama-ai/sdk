import { type Address, getAddress, zeroAddress } from "viem";
import { ConfigurationError, TokenListReadFailedError } from "../errors";
import { sepolia } from "../chains";
import { describe, expect, test, vi } from "../test-fixtures";
import type { GenericProvider } from "../types";
import { WrappersRegistry } from "../wrappers-registry";

const CUSTOM_REGISTRY = "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address;
const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const C_TOKEN = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;
const OTHER_C_TOKEN = "0x3c3C3c3C3c3C3c3C3c3c3C3c3c3C3c3C3c3c3C3c" as Address;
const LOCAL_CHAIN = 31337;
const UNREADABLE_LIST = "data:application/json,not-json";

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

/**
 * Answers registry reads like a deployed registry of `version` on `chainId`,
 * listing `listed` (token → wrapper), and answers `underlying()` on each listed
 * wrapper. Only v1 registries answer the enumeration functions.
 */
function mockRegistry(
  provider: GenericProvider,
  version: 1 | 2,
  listed: Record<Address, Address>,
  { revoked = [] as Address[], chainId = 1 } = {},
) {
  const isValid = (wrapper: Address) => wrapper !== zeroAddress && !revoked.includes(wrapper);
  const enumeration = Object.entries(listed).map(([tokenAddress, confidentialTokenAddress]) => ({
    tokenAddress: tokenAddress as Address,
    confidentialTokenAddress,
    isValid: isValid(confidentialTokenAddress),
  }));

  vi.mocked(provider.getChainId).mockResolvedValue(chainId);
  vi.mocked(provider.readContract).mockImplementation(async (config: any) => {
    switch (config.functionName) {
      case "getConfidentialTokenAddress": {
        const wrapper = listed[getAddress(config.args[0])] ?? zeroAddress;
        const v1Call =
          config.abi.find((f: any) => f.name === "getConfidentialTokenAddress").outputs.length ===
          2;
        if (version === 1) {
          if (v1Call) {
            return [isValid(wrapper), wrapper];
          }
          // A v1 answer decoded as v2 reads the valid flag as an address.
          return isValid(wrapper) ? `0x${"0".repeat(39)}1` : zeroAddress;
        }
        if (v1Call) {
          throw new Error("Data size of 32 bytes is too small for given parameters");
        }
        return isValid(wrapper) ? wrapper : zeroAddress;
      }
      case "underlying": {
        const token = Object.keys(listed).find((t) => listed[t as Address] === config.address);
        if (!token) {
          throw new Error("execution reverted");
        }
        return token;
      }
    }
    if (version === 2) {
      throw new Error(`execution reverted: ${config.functionName}`);
    }
    switch (config.functionName) {
      case "getTokenConfidentialTokenPairsLength":
        return BigInt(enumeration.length);
      case "getTokenConfidentialTokenPairsSlice":
        return enumeration.slice(Number(config.args[0]), Number(config.args[1]));
      case "getTokenConfidentialTokenPairs":
        return enumeration;
      case "getTokenConfidentialTokenPair":
        return enumeration[Number(config.args[0])];
    }
    throw new Error(`unexpected read ${config.functionName}`);
  });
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
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });
      vi.mocked(provider.readContract).mockImplementationOnce(async () => TOKEN); // OTHER_C_TOKEN.underlying()
      const registry = new WrappersRegistry({ provider });

      await expect(registry.getUnderlyingToken(OTHER_C_TOKEN)).resolves.toBeNull();
    });

    test("returns null for a contract that is not a wrapper", async ({ provider }) => {
      mockRegistry(provider, 2, { [TOKEN]: C_TOKEN });
      const registry = new WrappersRegistry({ provider });

      await expect(registry.getUnderlyingToken(OTHER_C_TOKEN)).resolves.toBeNull();
      await expect(registry.getTokenAddress(OTHER_C_TOKEN)).resolves.toEqual([false, zeroAddress]);
    });
  });

  describe("isConfidentialTokenValid", () => {
    test("returns the registry's answer", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract).mockResolvedValue(true);
      const registry = new WrappersRegistry({ provider });

      await expect(registry.isConfidentialTokenValid(C_TOKEN)).resolves.toBe(true);
    });
  });

  describe("listPairs from a token list", () => {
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

    test("rejects invalid registryTTL config", ({ provider }) => {
      expect(() => new WrappersRegistry({ provider, registryTTL: -1 })).toThrow();
      expect(() => new WrappersRegistry({ provider, registryTTL: NaN })).toThrow();
      expect(() => new WrappersRegistry({ provider, registryTTL: 1.5 })).toThrow();
    });
  });

  describe("ZamaSDK.registry", () => {
    test("returns the same instance on subsequent access", ({ sdk }) => {
      const first = sdk.registry;
      const second = sdk.registry;
      expect(first).toBe(second);
    });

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
