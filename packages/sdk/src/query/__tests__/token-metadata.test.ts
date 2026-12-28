import { describe, expect, test, vi } from "../../test-fixtures";
import { tokenMetadataQueryOptions } from "../token-metadata";

describe("tokenMetadataQueryOptions", () => {
  test("queryFn reads token address from context.queryKey", async ({
    sdk,
    provider,
    mockQueryContext,
  }) => {
    vi.mocked(provider.readContract)
      .mockResolvedValueOnce("Name")
      .mockResolvedValueOnce("SYM")
      .mockResolvedValueOnce(18);

    const options = tokenMetadataQueryOptions(sdk, "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a");
    const otherKey = [
      "zama.tokenMetadata",
      { tokenAddress: "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" },
    ] as const;
    const result = await options.queryFn(mockQueryContext(otherKey));

    expect(result).toEqual({ name: "Name", symbol: "SYM", decimals: 18 });
    expect(vi.mocked(provider.readContract).mock.calls[0]?.[0]).toMatchObject({
      address: "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B",
      functionName: "name",
    });
  });

  test("stays idle and reads nothing from the chain when disabled", async ({
    sdk,
    provider,
    observeQuery,
  }) => {
    const result = await observeQuery(
      tokenMetadataQueryOptions(sdk, "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a", {
        query: { enabled: false },
      }),
    );

    expect(result).toMatchObject({ status: "pending", fetchStatus: "idle" });
    expect(provider.readContract).not.toHaveBeenCalled();
  });
});
