import { describe, expect, test } from "../../test-fixtures";
import { ConfigurationError } from "../../errors";
import { web } from "../web";

// Only validation matters here.
describe("web()", () => {
  test("rejects an invalid offloadEncrypt value at the factory boundary", () => {
    expect(() => web({ offloadEncrypt: "always" as never })).toThrow(ConfigurationError);
  });

  test("rejects an invalid offloadWorker value", () => {
    expect(() => web({ offloadWorker: 42 as never })).toThrow(ConfigurationError);
  });

  test("rejects an empty offloadWorker string", () => {
    expect(() => web({ offloadWorker: "" })).toThrow(ConfigurationError);
  });

  test("rejects a non-positive offloadTimeouts deadline", () => {
    expect(() => web({ offloadTimeouts: { spawn: 0 } })).toThrow(ConfigurationError);
    expect(() => web({ offloadTimeouts: { spawn: -1 } })).toThrow(ConfigurationError);
    expect(() => web({ offloadTimeouts: { init: 0 } })).toThrow(ConfigurationError);
    expect(() => web({ offloadTimeouts: { init: -1 } })).toThrow(ConfigurationError);
  });

  test("rejects a non-numeric offloadTimeouts deadline", () => {
    expect(() => web({ offloadTimeouts: { spawn: "5000" as never } })).toThrow(ConfigurationError);
  });
});
