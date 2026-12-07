import { describe, expectTypeOf, test } from "vitest";
import type {
  RelayerRequestFailedError,
  NotEntitledError,
  RpcRateLimitError,
  InsufficientConfidentialBalanceError,
  InsufficientERC20BalanceError,
  InsufficientAllowanceError,
  ChainMismatchError,
  ErrorForCode,
} from "..";
import { ZamaError, ZamaErrorCode, isRetryable, matchZamaError } from "..";

describe("isRetryable / retryAfterSeconds", () => {
  test("isRetryable narrows to ZamaError with retryable: true", () => {
    const error: unknown = new Error("x");
    if (isRetryable(error)) {
      expectTypeOf(error).toExtend<ZamaError>();
      expectTypeOf(error.retryable).toEqualTypeOf<true>();
    }
  });
});

describe("matchZamaError", () => {
  test("returns R | undefined", () => {
    const result = matchZamaError(new ZamaError(ZamaErrorCode.Configuration, "test"), {
      CONFIGURATION: () => "matched" as const,
    });
    expectTypeOf(result).toEqualTypeOf<"matched" | undefined>();
  });

  test("wildcard handler accepts unknown", () => {
    const result = matchZamaError(new Error("not zama"), {
      _: (e) => {
        expectTypeOf(e).toEqualTypeOf<unknown>();
        return "fallback" as const;
      },
    });
    expectTypeOf(result).toEqualTypeOf<"fallback" | undefined>();
  });

  test("a code-keyed handler receives that code's error subclass", () => {
    matchZamaError(new Error("any"), {
      INSUFFICIENT_CONFIDENTIAL_BALANCE: (e) => {
        expectTypeOf(e).toEqualTypeOf<InsufficientConfidentialBalanceError>();
        // subclass fields are reachable without a cast
        expectTypeOf(e.available).toEqualTypeOf<bigint>();
        expectTypeOf(e.requested).toEqualTypeOf<bigint>();
      },
      INSUFFICIENT_ERC20_BALANCE: (e) => {
        expectTypeOf(e).toEqualTypeOf<InsufficientERC20BalanceError>();
      },
      INSUFFICIENT_ALLOWANCE: (e) => {
        expectTypeOf(e).toEqualTypeOf<InsufficientAllowanceError>();
      },
      RELAYER_REQUEST_FAILED: (e) => {
        expectTypeOf(e).toEqualTypeOf<RelayerRequestFailedError>();
        expectTypeOf(e.statusCode).toEqualTypeOf<number | undefined>();
        expectTypeOf(e.retryAfter).toEqualTypeOf<number | undefined>();
        expectTypeOf(e.retryable).toEqualTypeOf<boolean>();
      },
      NOT_ENTITLED: (e) => {
        expectTypeOf(e).toEqualTypeOf<NotEntitledError>();
        expectTypeOf(e.encryptedValue).toEqualTypeOf<string>();
      },
      RPC_RATE_LIMITED: (e) => {
        expectTypeOf(e).toEqualTypeOf<RpcRateLimitError>();
        expectTypeOf(e.retryAfter).toEqualTypeOf<number | undefined>();
      },
      CHAIN_MISMATCH: (e) => {
        expectTypeOf(e).toEqualTypeOf<ChainMismatchError>();
        expectTypeOf(e.signerChainId).toEqualTypeOf<number>();
        expectTypeOf(e.providerChainId).toEqualTypeOf<number>();
      },
    });
  });

  test("narrowing is additive: base-typed and base-field handlers still compile", () => {
    // a handler reading only base fields still compiles and infers the return type
    const fromBaseField = matchZamaError(new Error("any"), { SIGNING_REJECTED: (e) => e.message });
    expectTypeOf(fromBaseField).toEqualTypeOf<string | undefined>();

    // a handler annotated with the base type stays assignable (params are contravariant)
    const baseHandler = (e: ZamaError) => e.code;
    const fromBaseHandler = matchZamaError(new Error("any"), { SIGNING_REJECTED: baseHandler });
    expectTypeOf(fromBaseHandler).toEqualTypeOf<ZamaErrorCode | undefined>();
  });

  describe("ErrorForCode", () => {
    test("maps out each error code to an error", () => {
      type Complete<T extends Record<ZamaErrorCode, ZamaError>> = T;
      expectTypeOf<ErrorForCode>().toEqualTypeOf<Complete<ErrorForCode>>();
    });
  });
});
