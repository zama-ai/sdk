import { describe, expect, test } from "../../test-fixtures";
import { unshieldAllMutationOptions } from "../unshield-all";

describe("unshieldAllMutationOptions", () => {
  test("passes flat callbacks to unshieldAll", async ({ mockWrappedToken }) => {
    const options = unshieldAllMutationOptions(mockWrappedToken);
    const onUnwrapSubmitted = () => {};
    const onFinalizing = () => {};

    await options.mutationFn({ onUnwrapSubmitted, onFinalizing });
    expect(mockWrappedToken.unshieldAll).toHaveBeenCalledWith({ onUnwrapSubmitted, onFinalizing });
  });
});
