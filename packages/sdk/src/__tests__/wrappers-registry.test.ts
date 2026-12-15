import type { Address } from "viem";
import { ConfigurationError } from "../errors";
import { sepolia } from "../chains";
import { describe, expect, test, vi } from "../test-fixtures";
import type { GenericProvider } from "../types";
import { WrappersRegistry } from "../wrappers-registry";

const CUSTOM_REGISTRY = "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address;
const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const C_TOKEN = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;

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

  describe("read methods", () => {
    test("getTokenPair passes index", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract).mockResolvedValue({
        tokenAddress: TOKEN,
        confidentialTokenAddress: C_TOKEN,
        isValid: true,
      });
      const registry = new WrappersRegistry({ provider });

      const pair = await registry.getTokenPair(3n);

      expect(pair).toEqual({
        tokenAddress: TOKEN,
        confidentialTokenAddress: C_TOKEN,
        isValid: true,
      });
      expect(provider.readContract).toHaveBeenCalledWith(
        expect.objectContaining({ functionName: "getTokenConfidentialTokenPair", args: [3n] }),
      );
    });

    test("isConfidentialTokenValid returns boolean", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract).mockResolvedValue(true);
      const registry = new WrappersRegistry({ provider });

      const valid = await registry.isConfidentialTokenValid(C_TOKEN);

      expect(valid).toBe(true);
      expect(provider.readContract).toHaveBeenCalledWith(
        expect.objectContaining({ functionName: "isConfidentialTokenValid" }),
      );
    });
  });

  describe("listPairs", () => {
    const PAIRS = Array.from({ length: 5 }, (_, i) => ({
      tokenAddress: `0x${"a".repeat(39)}${i}` as Address,
      confidentialTokenAddress: `0x${"b".repeat(39)}${i}` as Address,
      isValid: true,
    }));

    /**
     * Creates a registry backed by a mock that simulates an on-chain registry
     * containing `entries` pairs. The mock responds to:
     * - getTokenConfidentialTokenPairsLength → entries.length
     * - getTokenConfidentialTokenPairsSlice(from, to) → entries.slice(from, to)
     */
    function makeRegistryWithEntries(provider: GenericProvider, entries: typeof PAIRS) {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract).mockImplementation((config: any) => {
        if (config.functionName === "getTokenConfidentialTokenPairsLength") {
          return Promise.resolve(BigInt(entries.length));
        }
        if (config.functionName === "getTokenConfidentialTokenPairsSlice") {
          const [from, to] = config.args as [bigint, bigint];
          return Promise.resolve(entries.slice(Number(from), Number(to)));
        }
        return Promise.resolve(undefined);
      });
      return new WrappersRegistry({ provider });
    }

    test("returns paginated result with defaults", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(3n) // getTokenConfidentialTokenPairsLength
        .mockResolvedValueOnce([
          { tokenAddress: TOKEN, confidentialTokenAddress: C_TOKEN, isValid: true },
        ]); // getTokenConfidentialTokenPairsSlice
      const registry = new WrappersRegistry({ provider });

      const result = await registry.listPairs();

      expect(result.page).toBe(1);
      expect(result.pageSize).toBe(100);
      expect(result.total).toBe(3);
      expect(result.items).toHaveLength(1);
      expect(result.items[0]!.tokenAddress).toBe(TOKEN);
    });

    test("enriches pairs when metadata: true", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(1n) // length
        .mockResolvedValueOnce([
          { tokenAddress: TOKEN, confidentialTokenAddress: C_TOKEN, isValid: true },
        ]) // slice
        .mockResolvedValueOnce("USD Coin") // name (underlying)
        .mockResolvedValueOnce("USDC") // symbol (underlying)
        .mockResolvedValueOnce(6) // decimals (underlying)
        .mockResolvedValueOnce(1000000n) // totalSupply (underlying)
        .mockResolvedValueOnce("Confidential USDC") // name (confidential)
        .mockResolvedValueOnce("cUSDC") // symbol (confidential)
        .mockResolvedValueOnce(6); // decimals (confidential)
      const registry = new WrappersRegistry({ provider });

      const result = await registry.listPairs({ metadata: true });

      expect(result.items).toHaveLength(1);
      const pair = result.items[0]!;
      expect("underlying" in pair).toBe(true);
      if ("underlying" in pair) {
        expect(pair.underlying.name).toBe("USD Coin");
        expect(pair.underlying.symbol).toBe("USDC");
        expect(pair.underlying.decimals).toBe(6);
        expect(pair.underlying.totalSupply).toBe(1000000n);
        expect(pair.confidential.name).toBe("Confidential USDC");
        expect(pair.confidential.symbol).toBe("cUSDC");
      }
    });

    describe("multi-page iteration (5 entries)", () => {
      const cases = [
        { pageSize: 1, expectedPages: 5, lastPageSize: 1 },
        { pageSize: 2, expectedPages: 3, lastPageSize: 1 },
        { pageSize: 3, expectedPages: 2, lastPageSize: 2 },
        { pageSize: 5, expectedPages: 1, lastPageSize: 5 },
        { pageSize: 100, expectedPages: 1, lastPageSize: 5 },
      ];

      for (const { pageSize, expectedPages, lastPageSize } of cases) {
        test(`pageSize=${pageSize} — collects all entries across ${expectedPages} page(s)`, async ({
          provider,
        }) => {
          const registry = makeRegistryWithEntries(provider, PAIRS);
          const allItems: typeof PAIRS = [];

          for (let page = 1; page <= expectedPages; page++) {
            const result = await registry.listPairs({ page, pageSize });
            expect(result.total).toBe(5);
            expect(result.page).toBe(page);
            expect(result.pageSize).toBe(pageSize);

            const isLastPage = page === expectedPages;
            expect(result.items).toHaveLength(isLastPage ? lastPageSize : pageSize);
            allItems.push(...result.items);
          }

          expect(allItems).toHaveLength(5);
          for (let i = 0; i < 5; i++) {
            expect(allItems[i]!.tokenAddress).toBe(PAIRS[i]!.tokenAddress);
          }
        });
      }
    });

    describe("edge cases and negative tests", () => {
      test("throws on page=0", async ({ provider }) => {
        vi.mocked(provider.getChainId).mockResolvedValue(1);
        const registry = new WrappersRegistry({ provider });
        await expect(registry.listPairs({ page: 0 })).rejects.toThrow(ConfigurationError);
        await expect(registry.listPairs({ page: 0 })).rejects.toThrow(/page must be >= 1/);
      });

      test("throws on negative page", async ({ provider }) => {
        vi.mocked(provider.getChainId).mockResolvedValue(1);
        const registry = new WrappersRegistry({ provider });
        await expect(registry.listPairs({ page: -1 })).rejects.toThrow(ConfigurationError);
      });

      test("throws on pageSize=0", async ({ provider }) => {
        vi.mocked(provider.getChainId).mockResolvedValue(1);
        const registry = new WrappersRegistry({ provider });
        await expect(registry.listPairs({ pageSize: 0 })).rejects.toThrow(ConfigurationError);
        await expect(registry.listPairs({ pageSize: 0 })).rejects.toThrow(/pageSize must be >= 1/);
      });

      test("throws on negative pageSize", async ({ provider }) => {
        vi.mocked(provider.getChainId).mockResolvedValue(1);
        const registry = new WrappersRegistry({ provider });
        await expect(registry.listPairs({ pageSize: -5 })).rejects.toThrow(ConfigurationError);
      });

      test("returns empty items when page is beyond total", async ({ provider }) => {
        const registry = makeRegistryWithEntries(provider, PAIRS);

        const result = await registry.listPairs({ page: 10, pageSize: 2 });
        expect(result.items).toHaveLength(0);
        expect(result.total).toBe(5);
        expect(result.page).toBe(10);
      });

      test("returns empty items when registry has 0 entries", async ({ provider }) => {
        const registry = makeRegistryWithEntries(provider, []);

        const result = await registry.listPairs();
        expect(result.items).toHaveLength(0);
        expect(result.total).toBe(0);
        expect(result.page).toBe(1);
      });
    });
  });

  describe("getConfidentialToken", () => {
    test("returns isValid=false for a revoked wrapper", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract).mockResolvedValueOnce([false, C_TOKEN]);
      const registry = new WrappersRegistry({ provider });

      const result = await registry.getConfidentialToken(TOKEN);

      expect(result).toEqual({ confidentialTokenAddress: C_TOKEN, isValid: false });
    });

    test("returns null when not registered (zero address)", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract).mockResolvedValueOnce([
        false,
        "0x0000000000000000000000000000000000000000",
      ]);
      const registry = new WrappersRegistry({ provider });

      const result = await registry.getConfidentialToken(TOKEN);

      expect(result).toBeNull();
    });
  });

  describe("getUnderlyingToken", () => {
    test("returns isValid=false for a revoked wrapper", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract).mockResolvedValueOnce([false, TOKEN]);
      const registry = new WrappersRegistry({ provider });

      const result = await registry.getUnderlyingToken(C_TOKEN);

      expect(result).toEqual({ tokenAddress: TOKEN, isValid: false });
    });

    test("returns null when not registered (zero address)", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract).mockResolvedValueOnce([
        false,
        "0x0000000000000000000000000000000000000000",
      ]);
      const registry = new WrappersRegistry({ provider });

      const result = await registry.getUnderlyingToken(C_TOKEN);

      expect(result).toBeNull();
    });
  });

  describe("caching", () => {
    test("caches listPairs results", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(1n) // length
        .mockResolvedValueOnce([]); // slice
      const registry = new WrappersRegistry({ provider });

      await registry.listPairs();
      await registry.listPairs(); // second call — should use cache

      // Only 2 readContract calls (length + slice), not 4
      expect(provider.readContract).toHaveBeenCalledTimes(2);
    });

    test("caches getConfidentialToken results", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract).mockResolvedValueOnce([true, C_TOKEN]);
      const registry = new WrappersRegistry({ provider });

      await registry.getConfidentialToken(TOKEN);
      await registry.getConfidentialToken(TOKEN); // cached

      expect(provider.readContract).toHaveBeenCalledTimes(1); // not 2
    });

    test("refresh() clears the cache", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(1n)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(2n) // after refresh
        .mockResolvedValueOnce([]);
      const registry = new WrappersRegistry({ provider });

      const first = await registry.listPairs();
      expect(first.total).toBe(1);

      registry.refresh();

      const second = await registry.listPairs();
      expect(second.total).toBe(2);
    });

    test("respects registryTTL config", async ({ provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(1);
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(1n)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(2n)
        .mockResolvedValueOnce([]);

      // Use TTL of 0 — cache expires immediately
      const registry = new WrappersRegistry({ provider, registryTTL: 0 });

      const first = await registry.listPairs();
      expect(first.total).toBe(1);

      // Cache expired immediately with TTL=0
      const second = await registry.listPairs();
      expect(second.total).toBe(2);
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
  });

  describe("ZamaSDK.createWrappersRegistry", () => {
    test("passes overrides through", async ({ sdk, provider }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(31337);
      const registry = sdk.createWrappersRegistry({ [31337]: CUSTOM_REGISTRY });
      const addr = await registry.getRegistryAddress();
      expect(addr).toBe(CUSTOM_REGISTRY);
    });

    test("inherits chain-derived registry addresses from the SDK", async ({
      createSDK,
      createMockChain,
      provider,
    }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(31337);
      const sdk = createSDK({
        chains: [createMockChain({ id: 31337, registryAddress: CUSTOM_REGISTRY })],
      });
      const registry = sdk.createWrappersRegistry();

      await expect(registry.getRegistryAddress()).resolves.toBe(CUSTOM_REGISTRY);
    });

    test("overrides take precedence over chain-derived addresses", async ({
      createSDK,
      createMockChain,
      provider,
    }) => {
      vi.mocked(provider.getChainId).mockResolvedValue(31337);
      const sdk = createSDK({
        chains: [createMockChain({ id: 31337, registryAddress: CUSTOM_REGISTRY })],
      });
      const registry = sdk.createWrappersRegistry({ [31337]: sepolia.registryAddress! });

      await expect(registry.getRegistryAddress()).resolves.toBe(sepolia.registryAddress!);
    });

    test("rejects invalid registryTTL from the SDK constructor", ({ createSDK }) => {
      expect(() => createSDK({ registryTTL: -1 })).toThrow();
    });
  });
});
