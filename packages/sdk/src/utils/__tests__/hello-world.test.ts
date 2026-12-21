import { describe, test, expect } from "../../test-fixtures";
import { helloWorld } from "..";

describe("helloWorld", () => {
  test("returns hello world by default", () => {
    expect(helloWorld()).toBe("hello world");
  });

  test("greets a provided name", () => {
    expect(helloWorld("zama")).toBe("hello zama");
  });

  test("trims surrounding whitespace and falls back when empty", () => {
    expect(helloWorld("  zama  ")).toBe("hello zama");
    expect(helloWorld("   ")).toBe("hello world");
  });
});
