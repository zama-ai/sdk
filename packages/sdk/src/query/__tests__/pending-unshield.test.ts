import { describe, expect, test, vi } from "../../test-fixtures";
import { pendingUnshieldQueryOptions } from "../pending-unshield";

describe("pendingUnshieldQueryOptions", () => {
  test("stays idle and reads nothing from storage or the chain when disabled", async ({
    sdk,
    provider,
    storage,
    wrapperAddress,
    observeQuery,
  }) => {
    const storageGet = vi.spyOn(storage, "get");
    const result = await observeQuery(
      pendingUnshieldQueryOptions(sdk, wrapperAddress, { query: { enabled: false } }),
    );

    expect(result).toMatchObject({ status: "pending", fetchStatus: "idle" });
    expect(storageGet).not.toHaveBeenCalled();
    expect(provider.readContract).not.toHaveBeenCalled();
  });
});
