import { describe, expect, test, vi } from "../../test-fixtures";
import type { ObserveQueryFn } from "../../test-fixtures/query-context";
import type { ZamaSDK } from "../../zama-sdk";
import { isConfidentialQueryOptions, isWrapperQueryOptions } from "../is-confidential";

const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a";

describe("isConfidentialQueryOptions", () => {
  test("returns false when contract reverts (no ERC-165 support)", async ({
    sdk,
    provider,
    mockQueryContext,
  }) => {
    vi.mocked(provider.readContract).mockRejectedValue(new Error("execution reverted"));
    const options = isConfidentialQueryOptions(sdk, "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a");

    const value = await options.queryFn(mockQueryContext(options.queryKey));
    expect(value).toBe(false);
  });

  test("re-throws network errors instead of returning false", async ({
    sdk,
    provider,
    mockQueryContext,
  }) => {
    vi.mocked(provider.readContract).mockRejectedValue(new Error("fetch failed"));
    const options = isConfidentialQueryOptions(sdk, "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a");

    await expect(options.queryFn(mockQueryContext(options.queryKey))).rejects.toThrow(
      "fetch failed",
    );
  });
});

describe("isWrapperQueryOptions", () => {
  test("returns false when contract reverts (no ERC-165 support)", async ({
    sdk,
    provider,
    mockQueryContext,
  }) => {
    vi.mocked(provider.readContract).mockRejectedValue(new Error("execution reverted"));
    const options = isWrapperQueryOptions(sdk, TOKEN);

    const value = await options.queryFn(mockQueryContext(options.queryKey));
    expect(value).toBe(false);
  });

  test("re-throws network errors instead of returning false", async ({
    sdk,
    provider,
    mockQueryContext,
  }) => {
    vi.mocked(provider.readContract).mockRejectedValue(new Error("connection refused"));
    const options = isWrapperQueryOptions(sdk, TOKEN);

    await expect(options.queryFn(mockQueryContext(options.queryKey))).rejects.toThrow(
      "connection refused",
    );
  });
});

describe.each([
  [
    "isConfidentialQueryOptions",
    (sdk: ZamaSDK, observeQuery: ObserveQueryFn) =>
      observeQuery(isConfidentialQueryOptions(sdk, TOKEN, { query: { enabled: false } })),
  ],
  [
    "isWrapperQueryOptions",
    (sdk: ZamaSDK, observeQuery: ObserveQueryFn) =>
      observeQuery(isWrapperQueryOptions(sdk, TOKEN, { query: { enabled: false } })),
  ],
])("%s with enabled: false", (_name, observeDisabled) => {
  test("stays idle and reads nothing from the chain", async ({ sdk, provider, observeQuery }) => {
    const result = await observeDisabled(sdk, observeQuery);

    expect(result).toMatchObject({ status: "pending", fetchStatus: "idle" });
    expect(provider.readContract).not.toHaveBeenCalled();
  });
});
