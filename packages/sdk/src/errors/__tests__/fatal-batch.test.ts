import { describe, test, expect } from "../../test-fixtures";
import { NoCiphertextError } from "..";
import { isFatalBatchError } from "../fatal-batch";

describe("isFatalBatchError", () => {
  test("returns false for a non-fatal per-item error", () => {
    expect(isFatalBatchError(new NoCiphertextError("no ciphertext"))).toBe(false);
  });
});
