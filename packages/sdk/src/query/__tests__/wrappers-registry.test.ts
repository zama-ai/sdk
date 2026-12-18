import { describe, expect, test, vi } from "../../test-fixtures";
import { getAddress, zeroAddress } from "viem";
import type { Address } from "viem";
import { mockRegistry } from "../../test-fixtures/registry";

import type { WrappersRegistry } from "../../wrappers-registry";
import {
  tokenPairsQueryOptions,
  tokenPairsLengthQueryOptions,
  tokenPairsSliceQueryOptions,
  tokenPairQueryOptions,
  confidentialTokenAddressQueryOptions,
  tokenAddressQueryOptions,
  isConfidentialTokenValidQueryOptions,
  listPairsQueryOptions,
} from "../wrappers-registry";

const REGISTRY = "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address;
const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const C_TOKEN = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;

describe("tokenPairsQueryOptions", () => {
  test("includes registry address in query key", ({ sdk }) => {
    const options = tokenPairsQueryOptions(sdk, { registryAddress: REGISTRY });
    expect(options.queryKey).toEqual([
      "zama.wrappersRegistry",
      { type: "tokenPairs", registryAddress: getAddress(REGISTRY) },
    ]);
    expect(options.enabled).toBe(true);
  });

  test("disabled when registryAddress is undefined", ({ sdk }) => {
    const options = tokenPairsQueryOptions(sdk, { registryAddress: undefined });
    expect(options.enabled).toBe(false);
  });
});

describe("tokenPairsLengthQueryOptions", () => {
  test("includes registry address in query key", ({ sdk }) => {
    const options = tokenPairsLengthQueryOptions(sdk, { registryAddress: REGISTRY });
    expect(options.queryKey).toEqual([
      "zama.wrappersRegistry",
      { type: "tokenPairsLength", registryAddress: getAddress(REGISTRY) },
    ]);
  });
});

describe("tokenPairsSliceQueryOptions", () => {
  test("disabled when fromIndex or toIndex is undefined", ({ sdk }) => {
    expect(
      tokenPairsSliceQueryOptions(sdk, {
        registryAddress: REGISTRY,
        fromIndex: undefined,
        toIndex: 10n,
      }).enabled,
    ).toBe(false);

    expect(
      tokenPairsSliceQueryOptions(sdk, {
        registryAddress: REGISTRY,
        fromIndex: 0n,
        toIndex: undefined,
      }).enabled,
    ).toBe(false);
  });

  test("enabled when all params provided", ({ sdk }) => {
    const options = tokenPairsSliceQueryOptions(sdk, {
      registryAddress: REGISTRY,
      fromIndex: 0n,
      toIndex: 10n,
    });
    expect(options.enabled).toBe(true);
  });
});

describe("tokenPairQueryOptions", () => {
  test("disabled when index is undefined", ({ sdk }) => {
    expect(
      tokenPairQueryOptions(sdk, { registryAddress: REGISTRY, index: undefined }).enabled,
    ).toBe(false);
  });
});

describe("confidentialTokenAddressQueryOptions", () => {
  test("disabled when tokenAddress is undefined", ({ sdk }) => {
    expect(
      confidentialTokenAddressQueryOptions(sdk, {
        registryAddress: REGISTRY,
        tokenAddress: undefined,
      }).enabled,
    ).toBe(false);
  });
});

describe("tokenAddressQueryOptions", () => {
  test("disabled when confidentialTokenAddress is undefined", ({ sdk }) => {
    expect(
      tokenAddressQueryOptions(sdk, {
        registryAddress: REGISTRY,
        confidentialTokenAddress: undefined,
      }).enabled,
    ).toBe(false);
  });
});

describe("isConfidentialTokenValidQueryOptions", () => {
  test("disabled when confidentialTokenAddress is undefined", ({ sdk }) => {
    expect(
      isConfidentialTokenValidQueryOptions(sdk, {
        registryAddress: REGISTRY,
        confidentialTokenAddress: undefined,
      }).enabled,
    ).toBe(false);
  });

  test("queryFn returns boolean", async ({ sdk, provider, mockQueryContext }) => {
    vi.mocked(provider.readContract).mockResolvedValue(true);
    const options = isConfidentialTokenValidQueryOptions(sdk, {
      registryAddress: REGISTRY,
      confidentialTokenAddress: C_TOKEN,
    });
    const result = await options.queryFn(mockQueryContext(options.queryKey));
    expect(result).toBe(true);
  });

  test("query key includes both addresses", ({ sdk }) => {
    const options = isConfidentialTokenValidQueryOptions(sdk, {
      registryAddress: REGISTRY,
      confidentialTokenAddress: C_TOKEN,
    });
    expect(options.queryKey).toEqual([
      "zama.wrappersRegistry",
      {
        type: "isConfidentialTokenValid",
        registryAddress: getAddress(REGISTRY),
        confidentialTokenAddress: getAddress(C_TOKEN),
      },
    ]);
  });
});

describe("listPairsQueryOptions", () => {
  function makeRegistry(ttlMs = 86400_000) {
    const listPairs = vi.fn();
    return { registry: { listPairs, ttlMs } as unknown as WrappersRegistry, listPairs };
  }

  test("includes registry address, page, pageSize, metadata in query key", () => {
    const { registry } = makeRegistry();
    const options = listPairsQueryOptions(registry, {
      registryAddress: REGISTRY,
      page: 2,
      pageSize: 50,
      metadata: true,
    });
    expect(options.queryKey).toEqual([
      "zama.wrappersRegistry",
      {
        type: "listPairs",
        registryAddress: getAddress(REGISTRY),
        page: 2,
        pageSize: 50,
        metadata: true,
      },
    ]);
  });

  test("staleTime equals registry.ttlMs", () => {
    const { registry } = makeRegistry(3_600_000);
    const options = listPairsQueryOptions(registry, { registryAddress: REGISTRY });
    expect(options.staleTime).toBe(3_600_000);
  });

  test("disabled when registryAddress is undefined", () => {
    const { registry } = makeRegistry();
    const options = listPairsQueryOptions(registry, { registryAddress: undefined });
    expect(options.enabled).toBe(false);
  });

  test("queryFn delegates to registry.listPairs with correct pagination args", async ({
    mockQueryContext,
  }) => {
    const { registry, listPairs } = makeRegistry();
    const mockResult = { total: 1, page: 3, pageSize: 20, items: [] };
    listPairs.mockResolvedValue(mockResult);
    const options = listPairsQueryOptions(registry, {
      registryAddress: REGISTRY,
      page: 3,
      pageSize: 20,
      metadata: true,
    });
    const result = await options.queryFn(mockQueryContext(options.queryKey));
    expect(result).toEqual(mockResult);
    expect(listPairs).toHaveBeenCalledWith({ page: 3, pageSize: 20, metadata: true });
  });

  test("uses zeroAddress in query key when registryAddress is undefined", () => {
    const { registry } = makeRegistry();
    const options = listPairsQueryOptions(registry, { registryAddress: undefined });
    expect(options.queryKey[1]).toMatchObject({ registryAddress: zeroAddress });
  });
});

describe("registry TTL", () => {
  test("staleTime equals sdk.registry.ttlMs for every sdk-based factory", ({ createSDK }) => {
    const sdk = createSDK({ registryTTL: 3600 });
    const config = { registryAddress: REGISTRY };
    const allOptions = [
      tokenPairsQueryOptions(sdk, config),
      tokenPairsLengthQueryOptions(sdk, config),
      tokenPairsSliceQueryOptions(sdk, { ...config, fromIndex: 0n, toIndex: 1n }),
      tokenPairQueryOptions(sdk, { ...config, index: 0n }),
      confidentialTokenAddressQueryOptions(sdk, { ...config, tokenAddress: TOKEN }),
      tokenAddressQueryOptions(sdk, { ...config, confidentialTokenAddress: C_TOKEN }),
      isConfidentialTokenValidQueryOptions(sdk, { ...config, confidentialTokenAddress: C_TOKEN }),
    ];
    for (const options of allOptions) {
      expect(options.staleTime).toBe(3_600_000);
    }
  });
});

describe("registry reads", () => {
  const LOCAL_CHAIN = 31337;

  test("read the registry named in the key, before and after its upgrade", async ({
    sdk,
    provider,
    mockQueryContext,
  }) => {
    for (const version of [1, 2] as const) {
      mockRegistry(provider, version, { [TOKEN]: C_TOKEN }, { chainId: LOCAL_CHAIN });
      const forward = confidentialTokenAddressQueryOptions(sdk, {
        registryAddress: REGISTRY,
        tokenAddress: TOKEN,
      });
      const reverse = tokenAddressQueryOptions(sdk, {
        registryAddress: REGISTRY,
        confidentialTokenAddress: C_TOKEN,
      });

      await expect(forward.queryFn(mockQueryContext(forward.queryKey))).resolves.toEqual([
        true,
        C_TOKEN,
      ]);
      await expect(reverse.queryFn(mockQueryContext(reverse.queryKey))).resolves.toEqual([
        true,
        TOKEN,
      ]);
      expect(provider.readContract).toHaveBeenCalledWith(
        expect.objectContaining({ address: getAddress(REGISTRY) }),
      );
    }
  });

  test("list pairs from the chain's token list on an upgraded registry", async ({
    createSDK,
    createMockChain,
    provider,
    mockQueryContext,
  }) => {
    const tokenList = {
      name: "test",
      tokens: [{ chainId: LOCAL_CHAIN, address: C_TOKEN, extensions: { underlying: TOKEN } }],
    };
    const sdk = createSDK({
      chains: [
        createMockChain({
          id: LOCAL_CHAIN,
          registryAddress: REGISTRY,
          tokenListUrl: `data:application/json,${encodeURIComponent(JSON.stringify(tokenList))}`,
        }),
      ],
    });
    mockRegistry(provider, 2, { [TOKEN]: C_TOKEN }, { chainId: LOCAL_CHAIN });
    const options = tokenPairsQueryOptions(sdk, { registryAddress: REGISTRY });

    await expect(options.queryFn(mockQueryContext(options.queryKey))).resolves.toEqual([
      { tokenAddress: TOKEN, confidentialTokenAddress: C_TOKEN, isValid: true },
    ]);
  });
});
