import { describe, test, expect } from "../../test-fixtures";
import {
  ZamaErrorCode,
  ZamaError,
  isRetryable,
  retryAfterSeconds,
  NotEntitledError,
  RelayerRequestFailedError,
  RpcRateLimitError,
  SigningRejectedError,
  EncryptionFailedError,
  matchZamaError,
  DelegationCooldownError,
  DelegationNotFoundError,
  DelegationNotPropagatedError,
  AclPausedError,
  DelegationContractIsSelfError,
  DelegationDelegateCannotBeWildcardError,
  DelegationDelegateEqualsContractError,
  DelegationExpirationTooSoonError,
  DelegationExpiryUnchangedError,
  DelegationSelfNotAllowedError,
} from "..";
import { matchAclRevert } from "../acl-revert";
import { isUserRejection, wrapSigningError } from "../signing";

describe("RelayerRequestFailedError", () => {
  test("surfaces relayer back-pressure: retryAfter (seconds) and retryable for a 429", () => {
    const err = new RelayerRequestFailedError("rate limited", 429, { retryAfter: 300 });
    expect(err.retryAfter).toBe(300);
    expect(err.retryable).toBe(true);
  });

  test("retryable is false for non-429 statuses, and a delay is dropped to stay consistent", () => {
    expect(new RelayerRequestFailedError("server error", 503).retryable).toBe(false);
    expect(new RelayerRequestFailedError("no status").retryable).toBe(false);
    // retryAfter only makes sense when retryable: a 503 with a delay drops it.
    expect(
      new RelayerRequestFailedError("server error", 503, { retryAfter: 60 }).retryAfter,
    ).toBeUndefined();
  });
});

// --- SDK-248: uniform retryability signal ---

describe("ZamaError.retryable / isRetryable", () => {
  test("is false for a non-ZamaError, without an instanceof check by the caller", () => {
    expect(isRetryable(new Error("plain"))).toBe(false);
    expect(isRetryable("not an error")).toBe(false);
    expect(isRetryable(null)).toBe(false);
    expect(isRetryable(undefined)).toBe(false);
  });

  test("only the documented codes are retryable by default", () => {
    const retryable = Object.values(ZamaErrorCode).filter(
      (code) => new ZamaError(code, "x").retryable,
    );
    expect(new Set(retryable)).toEqual(
      new Set([
        ZamaErrorCode.RpcRateLimited,
        ZamaErrorCode.DelegationNotPropagated,
        ZamaErrorCode.DelegationCooldown,
        ZamaErrorCode.WalletAccountNotReady,
        ZamaErrorCode.GlobalHcuRateLimitExceeded,
        ZamaErrorCode.HcuCarriedDepthExceeded,
        ZamaErrorCode.HcuBlockLimitExceeded,
        ZamaErrorCode.UnwrapNotMined,
      ]),
    );
  });
});

describe("retryAfterSeconds", () => {
  test("reads the relayer's Retry-After delay", () => {
    const err = new RelayerRequestFailedError("rate limited", 429, { retryAfter: 300 });
    expect(retryAfterSeconds(err)).toBe(300);
  });

  test("reads the RPC rate-limit delay", () => {
    const err = new RpcRateLimitError("throttled", { retryAfter: 2 });
    expect(retryAfterSeconds(err)).toBe(2);
  });

  test("is undefined for a retryable cause with no server-driven delay", () => {
    expect(retryAfterSeconds(new DelegationNotPropagatedError("not synced"))).toBeUndefined();
    expect(retryAfterSeconds(new DelegationCooldownError("cooldown"))).toBeUndefined();
  });

  test("is undefined for a terminal cause and for non-ZamaError values", () => {
    expect(retryAfterSeconds(new RelayerRequestFailedError("bad request", 400))).toBeUndefined();
    expect(retryAfterSeconds(new Error("plain"))).toBeUndefined();
    expect(retryAfterSeconds(null)).toBeUndefined();
  });

  test("rejects a malformed retryAfter (0, negative, or NaN) instead of handing it to a backoff", () => {
    expect(
      retryAfterSeconds(new RpcRateLimitError("throttled", { retryAfter: 0 })),
    ).toBeUndefined();
    expect(
      retryAfterSeconds(new RpcRateLimitError("throttled", { retryAfter: -5 })),
    ).toBeUndefined();
    expect(
      retryAfterSeconds(new RpcRateLimitError("throttled", { retryAfter: Number.NaN })),
    ).toBeUndefined();
    expect(
      retryAfterSeconds(new RelayerRequestFailedError("rate limited", 429, { retryAfter: -1 })),
    ).toBeUndefined();
  });
});

describe("matchZamaError", () => {
  test("dispatches to the correct handler by error code", () => {
    const error = new SigningRejectedError("rejected");
    const result = matchZamaError(error, { SIGNING_REJECTED: (e) => `handled: ${e.message}` });
    expect(result).toBe("handled: rejected");
  });

  test("falls through to wildcard when no specific handler matches", () => {
    const error = new EncryptionFailedError("failed");
    const result = matchZamaError(error, { SIGNING_REJECTED: () => "wrong", _: () => "wildcard" });
    expect(result).toBe("wildcard");
  });

  test("returns undefined for non-ZamaError without wildcard", () => {
    const error = new Error("random");
    const result = matchZamaError(error, { SIGNING_REJECTED: () => "wrong" });
    expect(result).toBeUndefined();
  });

  test("passes non-ZamaError to wildcard handler", () => {
    const error = new Error("random");
    const result = matchZamaError(error, { _: (e) => `caught: ${(e as Error).message}` });
    expect(result).toBe("caught: random");
  });
});

describe("isUserRejection", () => {
  test("matches an EIP-1193 4001 error object", () => {
    expect(isUserRejection({ code: 4001 })).toBe(true);
  });

  test.each([
    "User rejected the request.",
    "user denied transaction signature",
    "String: User Denied",
  ])("matches the message %j", (message) => {
    expect(isUserRejection(new Error(message))).toBe(true);
  });

  test("matches a rejection message thrown as a string", () => {
    expect(isUserRejection("user rejected")).toBe(true);
  });

  test.each([new Error("network"), { code: 4100 }, null, undefined])(
    "does not match %j",
    (value) => {
      expect(isUserRejection(value)).toBe(false);
    },
  );
});

// --- wrapSigningError ---

describe("wrapSigningError", () => {
  test("wraps Error as SigningRejectedError for code 4001", () => {
    const original = Object.assign(new Error("rejected"), { code: 4001 });
    const wrapped = wrapSigningError(original, { operation: "test" });
    expect(wrapped).toMatchObject({ code: "SIGNING_REJECTED", cause: original, operation: "test" });
  });

  test("wraps Error as SigningFailedError for generic errors", () => {
    const original = new Error("network");
    const wrapped = wrapSigningError(original, { operation: "test" });
    expect(wrapped).toMatchObject({ code: "SIGNING_FAILED", cause: original, operation: "test" });
  });

  test("maps a wallet error carrying the rejected-key-pair text to SigningFailedError", () => {
    const original = new Error("invalid TransportKeyPairKeyPair");
    const wrapped = wrapSigningError(original, { operation: "grantPermit" });
    expect(wrapped).toMatchObject({ code: ZamaErrorCode.SigningFailed, cause: original });
  });

  test("includes original message in SigningRejectedError message", () => {
    const original = Object.assign(new Error("user denied"), { code: 4001 });
    expect(wrapSigningError(original, { operation: "ctx" }).message).toBe("ctx: user denied");
  });

  test("includes original message in SigningFailedError message", () => {
    const original = new Error("timeout");
    expect(wrapSigningError(original, { operation: "ctx" }).message).toBe("ctx: timeout");
  });

  test("stringifies non-Error values in the message", () => {
    expect(wrapSigningError("string error", { operation: "ctx" }).message).toBe(
      "ctx: string error",
    );
  });

  test("preserves non-Error cause instead of dropping it", () => {
    const stringError = "string error value";
    const wrapped = wrapSigningError(stringError, { operation: "test" });
    expect(wrapped).toMatchObject({ code: "SIGNING_FAILED", cause: stringError });
  });

  test("preserves object cause instead of dropping it", () => {
    const objError = { message: "something went wrong", code: 42 };
    const wrapped = wrapSigningError(objError, { operation: "test" });
    expect(wrapped).toMatchObject({ code: "SIGNING_FAILED", cause: objError, rpcCode: 42 });
  });

  test("detects rejection from non-Error objects with code 4001", () => {
    const walletError = { code: 4001, message: "User rejected" };
    const wrapped = wrapSigningError(walletError, { operation: "test" });
    expect(wrapped).toMatchObject({ code: "SIGNING_REJECTED", cause: walletError, rpcCode: 4001 });
  });

  test("detects rejection from 'user rejected' message without code 4001", () => {
    const error = new Error("user rejected the request");
    const wrapped = wrapSigningError(error, { operation: "test" });
    expect(wrapped).toMatchObject({ code: "SIGNING_REJECTED", cause: error });
  });

  test("detects rejection from 'user denied' message without code 4001", () => {
    const error = new Error("user denied transaction signature");
    const wrapped = wrapSigningError(error, { operation: "test" });
    expect(wrapped).toMatchObject({ code: "SIGNING_REJECTED", cause: error });
  });

  test("does not classify generic 'denied' as rejection", () => {
    const error = new Error("Permission denied");
    const wrapped = wrapSigningError(error, { operation: "test" });
    expect(wrapped).toMatchObject({ code: "SIGNING_FAILED", cause: error });
  });

  test("extracts rpcCode and walletErrorName from a viem-style nested error", () => {
    const providerError = Object.assign(new Error("chainId should be same as current chainId"), {
      name: "InvalidParamsRpcError",
      code: -32603,
    });
    const wrapped = wrapSigningError(providerError, { operation: "grantPermit" });
    expect(wrapped).toMatchObject({
      code: "SIGNING_FAILED",
      rpcCode: -32603,
      walletErrorName: "InvalidParamsRpcError",
    });
  });

  test("ignores viem's UnknownRpcError -1 sentinel and looks further down the cause chain", () => {
    const rawWalletError = { code: -32000, message: "insufficient funds for gas" };
    const unknownRpcError = Object.assign(new Error("An unknown RPC error occurred"), {
      name: "UnknownRpcError",
      code: -1,
      cause: rawWalletError,
    });
    const wrapped = wrapSigningError(unknownRpcError, { operation: "grantPermit" });
    expect(wrapped).toMatchObject({ code: "SIGNING_FAILED", rpcCode: -32000 });
  });

  test("returns undefined rpcCode when only the -1 sentinel is present", () => {
    const unknownRpcError = Object.assign(new Error("An unknown RPC error occurred"), {
      name: "UnknownRpcError",
      code: -1,
    });
    const wrapped = wrapSigningError(unknownRpcError, { operation: "grantPermit" });
    expect(wrapped).toMatchObject({ code: "SIGNING_FAILED", rpcCode: undefined });
  });

  test("passes an already-typed ZamaError through unchanged", () => {
    const original = new NotEntitledError({
      encryptedValue: "0xabc",
      contractAddress: "0xcontract",
      account: "0xaccount",
    });
    const wrapped = wrapSigningError(original, { operation: "grantPermit" });
    expect(wrapped).toBe(original);
  });
});

// --- matchAclRevert ---

describe("matchAclRevert", () => {
  test("returns null for unrecognized errors", () => {
    const unknownRevert = new Error("SomeOtherRevert");
    expect(matchAclRevert(unknownRevert, unknownRevert)).toBeNull();
    expect(matchAclRevert("string error", "string error")).toBeNull();
    expect(matchAclRevert(null, null)).toBeNull();
  });

  test.each([
    ["AlreadyDelegatedOrRevokedInSameBlock", DelegationCooldownError],
    ["SenderCannotBeContractAddress", DelegationContractIsSelfError],
    ["EnforcedPause", AclPausedError],
    ["SenderCannotBeDelegate", DelegationSelfNotAllowedError],
    ["DelegateCannotBeContractAddress", DelegationDelegateEqualsContractError],
    ["DelegateCannotBeWildcard", DelegationDelegateCannotBeWildcardError],
    ["ExpirationDateBeforeOneHour", DelegationExpirationTooSoonError],
    ["ExpirationDateAlreadySetToSameValue", DelegationExpiryUnchangedError],
    ["NotDelegatedYet", DelegationNotFoundError],
  ])("maps the %s revert to its typed error", (errorName, ErrorClass) => {
    const viemError = Object.assign(new Error("revert"), { cause: { data: { errorName } } });
    const result = matchAclRevert(viemError, viemError);
    expect(result?.constructor).toBe(ErrorClass);
  });

  test("falls back to string matching when no structured cause", () => {
    const plainError = new Error("Transaction reverted: NotDelegatedYet");
    const result = matchAclRevert(plainError, plainError);
    expect(result).toBeInstanceOf(DelegationNotFoundError);
  });

  test("string fallback returns null when message does not match any key", () => {
    const plainError = new Error("execution reverted: OutOfGas");
    expect(matchAclRevert(plainError, plainError)).toBeNull();
  });

  test("preserves cause on returned error", () => {
    const original = Object.assign(new Error("revert"), {
      cause: { data: { errorName: "EnforcedPause" } },
    });
    const result = matchAclRevert(original, original);
    expect(result?.cause).toBe(original);
  });

  test("allows callers to preserve a higher-level cause", () => {
    const original = Object.assign(new Error("revert"), {
      cause: { data: { errorName: "EnforcedPause" } },
    });
    const transactionError = new Error("Transaction failed during delegateDecryption", {
      cause: original,
    });

    const result = matchAclRevert(original, transactionError);

    expect(result).toBeInstanceOf(AclPausedError);
    expect(result?.cause).toBe(transactionError);
  });
});
