import { describe, expect, test, vi } from "../../test-fixtures";
import { getAddress, zeroAddress } from "viem";
import type { Address } from "viem";
import { mockRegistry } from "../../test-fixtures/registry";
import { ConfigurationError, TokenListReadFailedError } from "../../errors";

import type { WrappersRegistry } from "../../wrappers-registry";
import {
  confidentialTokenAddressQueryOptions,
  tokenAddressQueryOptions,
  isConfidentialTokenValidQueryOptions,
  listPairsQueryOptions,
  type ListPairsQueryConfig,
} from "../wrappers-registry";

const REGISTRY = "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address;
const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const C_TOKEN = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;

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

  function retryOf(retry?: ListPairsQueryConfig["retry"]) {
    const options = listPairsQueryOptions(makeRegistry().registry, {
      registryAddress: REGISTRY,
      retry,
    });
    if (typeof options.retry !== "function") {
      throw new TypeError("expected a retry function");
    }
    return options.retry;
  }

  test("retries every listing error up to 3 times except a configuration error", () => {
    const retry = retryOf();

    expect(retry(0, new ConfigurationError("no token list"))).toBe(false);
    expect(retry(2, new TokenListReadFailedError("token list fetch timed out"))).toBe(true);
    expect(retry(2, new Error("RPC timeout"))).toBe(true);
    expect(retry(3, new TokenListReadFailedError("token list fetch timed out"))).toBe(false);
    expect(retry(3, new Error("RPC timeout"))).toBe(false);
  });

  test("follows the given retry except on a configuration error", () => {
    const unreadable = new TokenListReadFailedError("token list fetch timed out");
    const noList = new ConfigurationError("no token list");

    expect(retryOf(false)(0, unreadable)).toBe(false);
    expect(retryOf(1)(0, unreadable)).toBe(true);
    expect(retryOf(1)(1, unreadable)).toBe(false);
    expect(retryOf((failureCount) => failureCount < 5)(4, unreadable)).toBe(true);
    expect(retryOf(true)(10, unreadable)).toBe(true);
    expect(retryOf(true)(0, noList)).toBe(false);
    expect(retryOf(() => true)(0, noList)).toBe(false);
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
      vi.mocked(provider.readContract).mockClear();
      mockRegistry(provider, version, { [TOKEN]: C_TOKEN }, { chainId: LOCAL_CHAIN });
      const forward = confidentialTokenAddressQueryOptions(sdk, {
        registryAddress: REGISTRY,
        tokenAddress: TOKEN,
      });
      const reverse = tokenAddressQueryOptions(sdk, {
        registryAddress: REGISTRY,
        confidentialTokenAddress: C_TOKEN,
      });

      await expect(forward.queryFn(mockQueryContext(forward.queryKey))).resolves.toBe(C_TOKEN);
      await expect(reverse.queryFn(mockQueryContext(reverse.queryKey))).resolves.toBe(TOKEN);
      expect(provider.readContract).toHaveBeenCalledWith(
        expect.objectContaining({ address: getAddress(REGISTRY) }),
      );
    }
  });
});
