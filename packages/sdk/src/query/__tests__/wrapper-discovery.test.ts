import { QueryClient } from "@tanstack/query-core";
import type { Address } from "viem";
import { describe, expect, test } from "../../test-fixtures";
import { mockRegistry } from "../../test-fixtures/registry";
import { wrapperDiscoveryQueryOptions } from "../wrapper-discovery";
import { confidentialTokenAddressQueryOptions } from "../wrappers-registry";

const REGISTRY = "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address;
const ERC20 = "0x3C3C3C3C3c3C3c3C3C3C3C3C3c3c3c3c3c3c3c3C" as Address;
const C_TOKEN = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;

describe("wrapperDiscoveryQueryOptions", () => {
  test("answers from the cache entry a confidential token address query filled", async ({
    sdk,
    provider,
  }) => {
    mockRegistry(provider, 2, { [ERC20]: C_TOKEN }, { chainId: 31337 });
    const queryClient = new QueryClient();

    await queryClient.fetchQuery(
      confidentialTokenAddressQueryOptions(sdk, { registryAddress: REGISTRY, tokenAddress: ERC20 }),
    );
    const discovered = await queryClient.fetchQuery(
      wrapperDiscoveryQueryOptions(sdk, { registryAddress: REGISTRY, erc20Address: ERC20 }),
    );

    expect(discovered).toBe(C_TOKEN);
    expect(provider.readContract).toHaveBeenCalledTimes(1);
  });
});
