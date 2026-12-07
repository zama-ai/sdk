import { describe, expect, test } from "vitest";
import { fromWireError, isWireError, toWireError } from "../protocol";

describe("isWireError", () => {
  test("recognizes wire errors and only wire errors", () => {
    expect(isWireError(toWireError(new Error("boom")))).toBe(true);
    expect(isWireError(new Error("boom"))).toBe(false);
    expect(isWireError({ name: "Error", message: "boom" })).toBe(false);
    expect(isWireError(null)).toBe(false);
  });

  test("rejects a value merely carrying the marker key", () => {
    expect(isWireError({ wireError: false })).toBe(false);
    expect(isWireError({ wireError: undefined })).toBe(false);
    expect(isWireError(Object.assign(new Error("boom"), { wireError: false }))).toBe(false);
  });
});

describe("toWireError / fromWireError", () => {
  test("wire errors survive structured clone with their classifier fields", () => {
    const thrown = Object.assign(new Error("rate limited"), { statusCode: 429, retryAfter: 7 });
    thrown.name = "RelayerResponseStatusError";

    const crossed = structuredClone(toWireError(thrown));

    expect(isWireError(crossed)).toBe(true);
    expect(fromWireError(crossed)).toMatchObject({
      name: "RelayerResponseStatusError",
      message: "rate limited",
      statusCode: 429,
      retryAfter: 7,
    });
  });

  test("toWireError is idempotent on already-flattened errors", () => {
    const wire = toWireError(new Error("boom"));
    expect(toWireError(wire)).toBe(wire);
  });

  test("round-trips name, message, and stack", () => {
    const original = new Error("boom");
    original.name = "RelayerTimeoutError";

    const revived = fromWireError(toWireError(original));

    expect(revived.name).toBe("RelayerTimeoutError");
    expect(revived.message).toBe("boom");
    expect(revived.stack).toBe(original.stack);
  });

  test("preserves the own fields the error classifiers read", () => {
    const original = Object.assign(new Error("rate limited"), {
      statusCode: 429,
      retryAfter: 12,
      relayerApiError: { label: "throttled", message: "slow down" },
    });

    const revived = fromWireError(toWireError(original)) as Error & Record<string, unknown>;

    expect(revived["statusCode"]).toBe(429);
    expect(revived["retryAfter"]).toBe(12);
    expect(revived["relayerApiError"]).toEqual({ label: "throttled", message: "slow down" });
  });

  test("drops non-cloneable fields instead of failing", () => {
    const original = Object.assign(new Error("with response"), {
      data: { nested: () => "function" },
    });

    const wire = toWireError(original);

    expect(wire.props["data"]).toBeUndefined();
  });

  test("extracts a numeric Retry-After header from an attached response", () => {
    const original = Object.assign(new Error("throttled"), {
      response: { headers: new Headers({ "Retry-After": "7" }) },
    });

    const revived = fromWireError(toWireError(original)) as Error & { retryAfter?: number };

    expect(revived.retryAfter).toBe(7);
  });

  test("round-trips the cause chain", () => {
    const root = Object.assign(new Error("root"), { status: 503 });
    root.name = "RelayerResponseStatusError";
    const original = new Error("wrapper", { cause: root });

    const revived = fromWireError(toWireError(original));

    const cause = revived.cause as Error & { status?: number };
    expect(cause.name).toBe("RelayerResponseStatusError");
    expect(cause.status).toBe(503);
  });

  test("caps cause recursion depth", () => {
    let error = new Error("leaf");
    for (let i = 0; i < 10; i++) {
      error = new Error(`layer ${i}`, { cause: error });
    }

    let wire = toWireError(error);
    let depth = 0;
    while (wire.cause !== undefined) {
      wire = wire.cause;
      depth += 1;
    }
    expect(depth).toBe(6);
  });

  test("wraps non-Error values", () => {
    const revived = fromWireError(toWireError("plain string"));
    expect(revived).toBeInstanceOf(Error);
    expect(revived.message).toBe("plain string");
  });

  test("wraps a thrown bigint in its string form", () => {
    const wire = toWireError(42n);

    expect(wire.message).toBe("42");
    expect(fromWireError(wire).message).toBe("42");
  });

  test("wraps a thrown circular object in its string form", () => {
    const circular: Record<string, unknown> = { label: "boom" };
    circular["self"] = circular;

    const wire = toWireError(circular);

    expect(wire.message).toBe("[object Object]");
    expect(fromWireError(wire).message).toBe("[object Object]");
  });

  test("keeps a circular data field, which structured clone preserves", () => {
    const circular: Record<string, unknown> = { label: "boom" };
    circular["self"] = circular;
    const original = Object.assign(new Error("with circular data"), { data: circular });

    const wire = toWireError(original);
    const crossed = structuredClone(wire);

    expect((crossed.props["data"] as Record<string, unknown>)["label"]).toBe("boom");
    expect((crossed.props["data"] as Record<string, unknown>)["self"]).toBe(crossed.props["data"]);
  });

  test("keeps the classifier fields a prototype getter exposes", () => {
    // Upstream's relayer errors expose `status` and `relayerApiError` as
    // prototype getters, so the extraction must not be own-property-only.
    class RelayerResponseApiError extends Error {
      override readonly name = "RelayerResponseApiError";
      get status(): number {
        return 429;
      }
      get relayerApiError(): { label: string } {
        return { label: "throttled" };
      }
    }

    const wire = toWireError(new RelayerResponseApiError("api error"));

    expect(wire.props["status"]).toBe(429);
    expect(wire.props["relayerApiError"]).toEqual({ label: "throttled" });
  });

  test("keeps the code of a plain object rejection, as wallets throw", () => {
    const wire = structuredClone(toWireError({ code: -32005, message: "rate limited" }));

    const revived = fromWireError(wire) as Error & { code?: number };
    expect(revived.message).toBe("rate limited");
    expect(revived.code).toBe(-32005);
  });

  test("keeps code, data, and cause of a plain object rejection", () => {
    const rejection = {
      code: 4001,
      message: "User rejected the request.",
      data: { reason: "denied" },
      cause: { code: -32000, message: "inner" },
    };

    const revived = structuredClone(toWireError(rejection));

    expect(fromWireError(revived)).toMatchObject({
      message: "User rejected the request.",
      code: 4001,
      data: { reason: "denied" },
      cause: { message: "inner", code: -32000 },
    });
  });

  test("prefers a valid Retry-After header over a malformed own retryAfter", () => {
    const original = Object.assign(new Error("throttled"), {
      retryAfter: -1,
      response: { headers: new Headers({ "Retry-After": "9" }) },
    });

    const revived = fromWireError(toWireError(original)) as Error & { retryAfter?: number };

    expect(revived.retryAfter).toBe(9);
  });

  test("round-trips the nested error keys the classifiers walk", () => {
    const original = Object.assign(new Error("server response"), {
      info: { responseStatus: "429 Too Many Requests" },
    });

    const revived = fromWireError(toWireError(original)) as Error & {
      info?: { responseStatus?: string };
    };

    expect(revived.info?.responseStatus).toBe("429 Too Many Requests");
  });

  test("drops an object structured clone rejects even with no enumerable fields", () => {
    const original = Object.assign(new Error("with a weakmap"), { data: new WeakMap() });

    const wire = toWireError(original);

    expect(wire.props["data"]).toBeUndefined();
  });
});
