import { describe, test, expect } from "../../test-fixtures";
import {
  ZamaError,
  ZamaErrorCode,
  isRetryable,
  retryAfterSeconds,
  InvalidTransportKeyPairError,
  NoCiphertextError,
  HcuBlockLimitExceededError,
  HcuTransactionLimitExceededError,
  NotEntitledError,
  KeyWrappingError,
  PermitCheckUnavailableError,
  RelayerRequestFailedError,
  RpcRateLimitError,
  SigningRejectedError,
  EncryptionFailedError,
  matchZamaError,
  DelegationSelfNotAllowedError,
  DelegationCooldownError,
  DelegationNotFoundError,
  DelegationExpiredError,
  DelegationNotPropagatedError,
  DelegationExpiryUnchangedError,
  DelegationDelegateEqualsContractError,
  DelegationDelegateCannotBeWildcardError,
  DelegationContractIsSelfError,
  AclPausedError,
  DelegationExpirationTooSoonError,
  WalletAccountNotReadyError,
} from "..";
import { matchAclRevert } from "../acl-revert";
import { isUserRejection, wrapSigningError } from "../signing";

describe("InvalidTransportKeyPairError", () => {
  test("is instanceof ZamaError", () => {
    const err = new InvalidTransportKeyPairError("creds rejected");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(InvalidTransportKeyPairError);
  });

  test("has correct code and name", () => {
    const err = new InvalidTransportKeyPairError("creds rejected");
    expect(err.code).toBe(ZamaErrorCode.InvalidTransportKeyPair);
    expect(err.name).toBe("InvalidTransportKeyPairError");
    expect(err.message).toBe("creds rejected");
  });

  test("supports ErrorOptions cause", () => {
    const cause = new Error("upstream");
    const err = new InvalidTransportKeyPairError("creds rejected", { cause });
    expect(err.cause).toBe(cause);
  });
});

describe("NoCiphertextError", () => {
  test("is instanceof ZamaError", () => {
    const err = new NoCiphertextError("no ciphertext");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(NoCiphertextError);
  });

  test("has correct code and name", () => {
    const err = new NoCiphertextError("no ciphertext");
    expect(err.code).toBe(ZamaErrorCode.NoCiphertext);
    expect(err.name).toBe("NoCiphertextError");
  });
});

describe("KeyWrappingError", () => {
  test("is instanceof ZamaError", () => {
    const err = new KeyWrappingError("wrap failed");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(KeyWrappingError);
  });

  test("has correct code and name", () => {
    const err = new KeyWrappingError("wrap failed");
    expect(err.code).toBe(ZamaErrorCode.KeyWrappingFailed);
    expect(err.name).toBe("KeyWrappingError");
  });

  test("supports ErrorOptions cause", () => {
    const cause = new Error("upstream");
    const err = new KeyWrappingError("wrap failed", { cause });
    expect(err.cause).toBe(cause);
  });
});

describe("PermitCheckUnavailableError", () => {
  test("has correct code and name, keeps the backend error as cause, and is not retryable", () => {
    const cause = new Error("backend offline");
    const err = new PermitCheckUnavailableError("cannot check", { cause });
    expect(err).toBeInstanceOf(ZamaError);
    expect(err.code).toBe(ZamaErrorCode.PermitCheckUnavailable);
    expect(err.name).toBe("PermitCheckUnavailableError");
    expect(err.cause).toBe(cause);
    expect(isRetryable(err)).toBe(false);
  });
});

describe("RelayerRequestFailedError", () => {
  test("is instanceof ZamaError", () => {
    const err = new RelayerRequestFailedError("request failed", 500);
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(RelayerRequestFailedError);
  });

  test("has correct code, name, and statusCode", () => {
    const err = new RelayerRequestFailedError("request failed", 502);
    expect(err.code).toBe(ZamaErrorCode.RelayerRequestFailed);
    expect(err.name).toBe("RelayerRequestFailedError");
    expect(err.statusCode).toBe(502);
  });

  test("statusCode is undefined when not provided", () => {
    const err = new RelayerRequestFailedError("request failed");
    expect(err.statusCode).toBeUndefined();
  });

  test("supports ErrorOptions cause", () => {
    const cause = new Error("upstream");
    const err = new RelayerRequestFailedError("request failed", 500, { cause });
    expect(err.cause).toBe(cause);
  });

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
  test("defaults to false for a terminal cause", () => {
    const err = new NoCiphertextError("no ciphertext");
    expect(err.retryable).toBe(false);
    expect(isRetryable(err)).toBe(false);
  });

  test("is true for RpcRateLimitError", () => {
    const err = new RpcRateLimitError("throttled");
    expect(err.retryable).toBe(true);
    expect(isRetryable(err)).toBe(true);
  });

  test("is true for DelegationNotPropagatedError", () => {
    const err = new DelegationNotPropagatedError("not synced");
    expect(err.retryable).toBe(true);
    expect(isRetryable(err)).toBe(true);
  });

  test("is true for DelegationCooldownError: a next-block retry resolves it", () => {
    const err = new DelegationCooldownError("cooldown");
    expect(err.retryable).toBe(true);
    expect(isRetryable(err)).toBe(true);
  });

  test("is true for WalletAccountNotReadyError: wallet account discovery is still resolving", () => {
    const err = new WalletAccountNotReadyError("decrypt");
    expect(err.retryable).toBe(true);
    expect(isRetryable(err)).toBe(true);
  });

  test("is true for HcuBlockLimitExceededError: the block budget resets next block", () => {
    const err = new HcuBlockLimitExceededError("block budget spent");
    expect(err.retryable).toBe(true);
    expect(isRetryable(err)).toBe(true);
  });

  test("is false for HcuTransactionLimitExceededError: the transaction costs the same HCU every time", () => {
    const err = new HcuTransactionLimitExceededError("too much HCU");
    expect(err.retryable).toBe(false);
    expect(isRetryable(err)).toBe(false);
  });

  test("tracks statusCode for RelayerRequestFailedError (true only on 429)", () => {
    expect(isRetryable(new RelayerRequestFailedError("rate limited", 429))).toBe(true);
    expect(isRetryable(new RelayerRequestFailedError("server error", 503))).toBe(false);
  });

  test("is false for a non-ZamaError, without an instanceof check by the caller", () => {
    expect(isRetryable(new Error("plain"))).toBe(false);
    expect(isRetryable("not an error")).toBe(false);
    expect(isRetryable(null)).toBe(false);
    expect(isRetryable(undefined)).toBe(false);
  });

  test("NotEntitledError stays non-retryable: an ACL denial should never be busy-looped", () => {
    const err = new NotEntitledError({
      encryptedValue: `0x${"12".repeat(32)}`,
      contractAddress: `0x${"20".repeat(20)}`,
      account: `0x${"10".repeat(20)}`,
    });
    expect(isRetryable(err)).toBe(false);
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
    expect(retryAfterSeconds(new NoCiphertextError("missing"))).toBeUndefined();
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

// --- Delegation errors ---

describe("DelegationSelfNotAllowedError", () => {
  test("is instanceof ZamaError", () => {
    const err = new DelegationSelfNotAllowedError("self");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(DelegationSelfNotAllowedError);
  });

  test("has correct code and name", () => {
    const err = new DelegationSelfNotAllowedError("self");
    expect(err.code).toBe(ZamaErrorCode.DelegationSelfNotAllowed);
    expect(err.name).toBe("DelegationSelfNotAllowedError");
    expect(err.message).toBe("self");
  });
});

describe("DelegationCooldownError", () => {
  test("is instanceof ZamaError", () => {
    const err = new DelegationCooldownError("cooldown");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(DelegationCooldownError);
  });

  test("has correct code and name", () => {
    const err = new DelegationCooldownError("cooldown");
    expect(err.code).toBe(ZamaErrorCode.DelegationCooldown);
    expect(err.name).toBe("DelegationCooldownError");
    expect(err.message).toBe("cooldown");
  });
});

describe("DelegationNotFoundError", () => {
  test("is instanceof ZamaError", () => {
    const err = new DelegationNotFoundError("not found");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(DelegationNotFoundError);
  });

  test("has correct code and name", () => {
    const err = new DelegationNotFoundError("not found");
    expect(err.code).toBe(ZamaErrorCode.DelegationNotFound);
    expect(err.name).toBe("DelegationNotFoundError");
    expect(err.message).toBe("not found");
  });
});

describe("DelegationExpiredError", () => {
  test("is instanceof ZamaError", () => {
    const err = new DelegationExpiredError("expired");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(DelegationExpiredError);
  });

  test("has correct code and name", () => {
    const err = new DelegationExpiredError("expired");
    expect(err.code).toBe(ZamaErrorCode.DelegationExpired);
    expect(err.name).toBe("DelegationExpiredError");
    expect(err.message).toBe("expired");
  });
});

describe("DelegationNotPropagatedError", () => {
  test("is instanceof ZamaError", () => {
    const err = new DelegationNotPropagatedError("not synced");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(DelegationNotPropagatedError);
  });

  test("has correct code and name", () => {
    const err = new DelegationNotPropagatedError("not synced");
    expect(err.code).toBe(ZamaErrorCode.DelegationNotPropagated);
    expect(err.name).toBe("DelegationNotPropagatedError");
    expect(err.message).toBe("not synced");
  });
});

describe("DelegationExpiryUnchangedError", () => {
  test("is instanceof ZamaError", () => {
    const err = new DelegationExpiryUnchangedError("same expiry");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(DelegationExpiryUnchangedError);
  });

  test("has correct code and name", () => {
    const err = new DelegationExpiryUnchangedError("same expiry");
    expect(err.code).toBe(ZamaErrorCode.DelegationExpiryUnchanged);
    expect(err.name).toBe("DelegationExpiryUnchangedError");
    expect(err.message).toBe("same expiry");
  });
});

describe("DelegationDelegateEqualsContractError", () => {
  test("is instanceof ZamaError", () => {
    const err = new DelegationDelegateEqualsContractError("delegate is contract");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(DelegationDelegateEqualsContractError);
  });

  test("has correct code and name", () => {
    const err = new DelegationDelegateEqualsContractError("delegate is contract");
    expect(err.code).toBe(ZamaErrorCode.DelegationDelegateEqualsContract);
    expect(err.name).toBe("DelegationDelegateEqualsContractError");
    expect(err.message).toBe("delegate is contract");
  });
});

describe("DelegationDelegateCannotBeWildcardError", () => {
  test("is instanceof ZamaError", () => {
    const err = new DelegationDelegateCannotBeWildcardError("delegate is wildcard");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(DelegationDelegateCannotBeWildcardError);
  });

  test("has correct code and name", () => {
    const err = new DelegationDelegateCannotBeWildcardError("delegate is wildcard");
    expect(err.code).toBe(ZamaErrorCode.DelegationDelegateCannotBeWildcard);
    expect(err.name).toBe("DelegationDelegateCannotBeWildcardError");
    expect(err.message).toBe("delegate is wildcard");
  });
});

describe("DelegationContractIsSelfError", () => {
  test("is instanceof ZamaError", () => {
    const err = new DelegationContractIsSelfError("contract is caller");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(DelegationContractIsSelfError);
  });

  test("has correct code and name", () => {
    const err = new DelegationContractIsSelfError("contract is caller");
    expect(err.code).toBe(ZamaErrorCode.DelegationContractIsSelf);
    expect(err.name).toBe("DelegationContractIsSelfError");
    expect(err.message).toBe("contract is caller");
  });
});

describe("AclPausedError", () => {
  test("is instanceof ZamaError", () => {
    const err = new AclPausedError("paused");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(AclPausedError);
  });

  test("has correct code and name", () => {
    const err = new AclPausedError("paused");
    expect(err.code).toBe(ZamaErrorCode.AclPaused);
    expect(err.name).toBe("AclPausedError");
    expect(err.message).toBe("paused");
  });
});

describe("DelegationExpirationTooSoonError", () => {
  test("is instanceof ZamaError", () => {
    const err = new DelegationExpirationTooSoonError("too soon");
    expect(err).toBeInstanceOf(ZamaError);
    expect(err).toBeInstanceOf(DelegationExpirationTooSoonError);
  });

  test("has correct code and name", () => {
    const err = new DelegationExpirationTooSoonError("too soon");
    expect(err.code).toBe(ZamaErrorCode.DelegationExpirationTooSoon);
    expect(err.name).toBe("DelegationExpirationTooSoonError");
    expect(err.message).toBe("too soon");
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

  test("maps AlreadyDelegatedOrRevokedInSameBlock via structured viem error", () => {
    const viemError = Object.assign(new Error("revert"), {
      cause: { data: { errorName: "AlreadyDelegatedOrRevokedInSameBlock" } },
    });
    const result = matchAclRevert(viemError, viemError);
    expect(result).toBeInstanceOf(DelegationCooldownError);
  });

  test("maps SenderCannotBeDelegate via structured viem error", () => {
    const viemError = Object.assign(new Error("revert"), {
      cause: { data: { errorName: "SenderCannotBeDelegate" } },
    });
    const result = matchAclRevert(viemError, viemError);
    expect(result).toBeInstanceOf(DelegationSelfNotAllowedError);
  });

  test("maps DelegateCannotBeContractAddress via structured viem error", () => {
    const viemError = Object.assign(new Error("revert"), {
      cause: { data: { errorName: "DelegateCannotBeContractAddress" } },
    });
    const result = matchAclRevert(viemError, viemError);
    expect(result).toBeInstanceOf(DelegationDelegateEqualsContractError);
  });

  test("maps DelegateCannotBeWildcard via structured viem error", () => {
    const viemError = Object.assign(new Error("revert"), {
      cause: { data: { errorName: "DelegateCannotBeWildcard" } },
    });
    const result = matchAclRevert(viemError, viemError);
    expect(result).toBeInstanceOf(DelegationDelegateCannotBeWildcardError);
  });

  test("maps SenderCannotBeContractAddress via structured viem error", () => {
    const viemError = Object.assign(new Error("revert"), {
      cause: { data: { errorName: "SenderCannotBeContractAddress" } },
    });
    const result = matchAclRevert(viemError, viemError);
    expect(result).toBeInstanceOf(DelegationContractIsSelfError);
  });

  test("maps EnforcedPause via structured viem error", () => {
    const viemError = Object.assign(new Error("revert"), {
      cause: { data: { errorName: "EnforcedPause" } },
    });
    const result = matchAclRevert(viemError, viemError);
    expect(result).toBeInstanceOf(AclPausedError);
  });

  test("maps ExpirationDateBeforeOneHour via structured viem error", () => {
    const viemError = Object.assign(new Error("revert"), {
      cause: { data: { errorName: "ExpirationDateBeforeOneHour" } },
    });
    const result = matchAclRevert(viemError, viemError);
    expect(result).toBeInstanceOf(DelegationExpirationTooSoonError);
  });

  test("maps ExpirationDateAlreadySetToSameValue via structured viem error", () => {
    const viemError = Object.assign(new Error("revert"), {
      cause: { data: { errorName: "ExpirationDateAlreadySetToSameValue" } },
    });
    const result = matchAclRevert(viemError, viemError);
    expect(result).toBeInstanceOf(DelegationExpiryUnchangedError);
  });

  test("maps NotDelegatedYet via structured viem error", () => {
    const viemError = Object.assign(new Error("revert"), {
      cause: { data: { errorName: "NotDelegatedYet" } },
    });
    const result = matchAclRevert(viemError, viemError);
    expect(result).toBeInstanceOf(DelegationNotFoundError);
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
