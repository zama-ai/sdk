import { describe, test, expect } from "../../test-fixtures";
import { RelayerRequestFailedError, WalletAccountChangedError } from "..";
import { isFatalBatchError } from "../fatal-batch";

describe("isFatalBatchError", () => {
  test("returns true for WalletAccountChangedError", () => {
    const error = new WalletAccountChangedError({
      operation: "grantDelegationPermit",
      expectedAddress: `0x${"10".repeat(20)}`,
      actualAddress: `0x${"11".repeat(20)}`,
    });
    expect(isFatalBatchError(error)).toBe(true);
  });

  test("returns false for a non-fatal per-item error", () => {
    expect(isFatalBatchError(new RelayerRequestFailedError("bad request", 400))).toBe(false);
  });
});
