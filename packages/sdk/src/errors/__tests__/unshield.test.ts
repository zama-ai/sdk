import { describe, expect, test } from "../../test-fixtures";
import { TransactionRevertedError } from "../transaction";
import { isInvalidUnwrapRequestRevert } from "../unshield";

describe("isInvalidUnwrapRequestRevert", () => {
  test("matches viem structured errorName on the cause", () => {
    const viemError = new Error("Execution reverted");
    (viemError as Error & { cause: unknown }).cause = {
      data: { errorName: "InvalidUnwrapRequest" },
    };

    expect(isInvalidUnwrapRequestRevert(viemError)).toBe(true);
  });

  test("matches the error name in a plain message", () => {
    expect(isInvalidUnwrapRequestRevert(new Error("reverted: InvalidUnwrapRequest(bytes32)"))).toBe(
      true,
    );
  });

  test("matches the raw 4-byte selector in a message", () => {
    expect(isInvalidUnwrapRequestRevert(new Error("execution reverted, data: 0xd1630f8eff"))).toBe(
      true,
    );
  });

  test("walks the cause chain through SDK error wrapping", () => {
    const wrapped = new TransactionRevertedError("Transaction failed during finalizeUnwrap", {
      cause: new Error("custom error InvalidUnwrapRequest"),
    });

    expect(isInvalidUnwrapRequestRevert(wrapped)).toBe(true);
  });

  test("rejects unrelated errors and non-errors", () => {
    expect(isInvalidUnwrapRequestRevert(new Error("insufficient funds"))).toBe(false);
    expect(isInvalidUnwrapRequestRevert("InvalidUnwrapRequest")).toBe(false);
    expect(isInvalidUnwrapRequestRevert(undefined)).toBe(false);
  });
});
