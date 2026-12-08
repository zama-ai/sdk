import { status } from "@grpc/grpc-js";
import {
  HcuBlockLimitExceededError,
  SigningFailedError,
  SigningRejectedError,
  TransactionRevertedError,
  TransportKeyPairChangedError,
} from "@zama-fhe/sdk";
import { expect, test, vi } from "vitest";
import { DaemonError, serviceError, TransactionCallbackError } from "../src/errors.js";

test("prefers the wallet's broadcast outcome only under a plain TransactionRevertedError", () => {
  const callback = new TransactionCallbackError(
    "TRANSACTION_REVERTED",
    status.FAILED_PRECONDITION,
    "Execution reverted: unrecognized error 0xad251174",
  );
  const plain = serviceError(
    new TransactionRevertedError("Transaction failed", { cause: callback }),
  );
  expect(plain.metadata.get("zama-error-code")).toEqual(["TRANSACTION_REVERTED"]);
  expect(plain.details).toBe(callback.message);

  const typed = serviceError(new HcuBlockLimitExceededError("Block budget", { cause: callback }));
  expect(typed.metadata.get("zama-error-code")).toEqual(["HCU_BLOCK_LIMIT_EXCEEDED"]);
  expect(typed.metadata.get("zama-error-retryable")).toEqual(["true"]);
});

test("keeps the native code and retryable flag when the SDK classes the message as a wallet rejection", () => {
  const callback = new TransactionCallbackError(
    "WALLET_CANCELLED",
    status.FAILED_PRECONDITION,
    "User rejected the request",
    true,
  );
  const error = serviceError(
    new SigningRejectedError("transfer: User rejected the request", { cause: callback }),
  );
  expect(error.metadata.get("zama-error-code")).toEqual(["WALLET_CANCELLED"]);
  expect(error.metadata.get("zama-error-retryable")).toEqual(["true"]);
  expect(error.details).toBe(callback.message);
});

test("keeps an uncertain broadcast terminal even when its message names an HCU revert", () => {
  const uncertain = new TransactionCallbackError(
    "TRANSACTION_OUTCOME_UNKNOWN",
    status.FAILED_PRECONDITION,
    "transaction 0xabc submission uncertain: execution reverted 0xad251174",
  );
  const error = serviceError(new HcuBlockLimitExceededError("Block budget", { cause: uncertain }));
  expect(error.metadata.get("zama-error-code")).toEqual(["TRANSACTION_OUTCOME_UNKNOWN"]);
  expect(error.metadata.get("zama-error-retryable")).toEqual(["false"]);
});

test("retains canonical SDK codes and messages without reclassifying signing failures", () => {
  const signature = serviceError(new SigningFailedError("Wallet unavailable"));
  expect(signature.code).toBe(status.FAILED_PRECONDITION);
  expect(signature.metadata.get("zama-error-code")).toEqual(["SIGNING_FAILED"]);
  expect(signature.metadata.get("zama-error-retryable")).toEqual(["false"]);
  expect(signature.details).toBe("Wallet unavailable");
  expect(
    serviceError(new TransportKeyPairChangedError("Key changed")).metadata.get("zama-error-code"),
  ).toEqual(["TRANSPORT_KEY_PAIR_CHANGED"]);
  const wrapped = new SigningFailedError("Signing failed", {
    cause: new DaemonError("TRANSPORT_FAILURE", status.UNAVAILABLE, "Disconnected"),
  });
  expect(serviceError(wrapped).metadata.get("zama-error-code")).toEqual(["SIGNING_FAILED"]);
});

test("reports unclassified errors by class name only", () => {
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    expect(serviceError(new TypeError("private implementation detail")).details).toBe(
      "Operation failed.",
    );
    serviceError(new DaemonError("CANCELLED", status.CANCELLED, "Operation cancelled."));
    serviceError(new SigningFailedError("Wallet unavailable"));
    serviceError("raw string");
    expect(stderr.mock.calls).toEqual([
      ["[zama-daemon] INTERNAL TypeError (details omitted)\n"],
      ["[zama-daemon] INTERNAL string (details omitted)\n"],
    ]);
  } finally {
    stderr.mockRestore();
  }
});

test("restores batch-fatal callback classes without overriding SDK retryability", async () => {
  const { callbackError } = await import("../src/callback-errors.js");
  const { RpcRateLimitError, InvalidTransportKeyPairError, SigningRejectedError, ZamaErrorCode } =
    await import("@zama-fhe/sdk");
  const throttled = callbackError({
    code: "RPC_RATE_LIMITED",
    message: "Try later",
    retryable: false,
    retryAfterSeconds: 7,
  });
  expect(throttled).toBeInstanceOf(RpcRateLimitError);
  expect(serviceError(throttled).metadata.get("zama-error-retry-after-seconds")).toEqual(["7"]);
  expect(serviceError(throttled).metadata.get("zama-error-retryable")).toEqual(["true"]);
  expect(
    callbackError({
      code: ZamaErrorCode.InvalidTransportKeyPair,
      message: "Rotated",
      retryable: false,
      retryAfterSeconds: undefined,
    }),
  ).not.toBeInstanceOf(InvalidTransportKeyPairError);
  expect(
    callbackError({
      code: "SIGNING_REJECTED",
      message: "Rejected",
      retryable: true,
      retryAfterSeconds: 7,
    }),
  ).toBeInstanceOf(SigningRejectedError);
});

test.each(["TRANSACTION_OUTCOME_UNKNOWN", "TRANSACTION_REPLACED"])(
  "keeps callback code %s, which needs a transaction hash, as a daemon error",
  async (code) => {
    const { callbackError } = await import("../src/callback-errors.js");
    const error = callbackError({
      code,
      message: "Wallet report",
      retryable: false,
      retryAfterSeconds: undefined,
    });
    expect(error).toBeInstanceOf(DaemonError);
    expect(serviceError(error).metadata.get("zama-error-code")).toEqual([code]);
  },
);

test.each([0, -1, 0.5, Infinity, 4294967296])(
  "invalid retry hint %s is omitted without hiding the original failure",
  (retryAfterSeconds) => {
    const error = serviceError(
      new DaemonError("STORAGE_FAILED", status.UNAVAILABLE, "Unavailable", true, retryAfterSeconds),
    );
    expect(error.details).toBe("Unavailable");
    expect(error.metadata.get("zama-error-code")).toEqual(["STORAGE_FAILED"]);
    expect(error.metadata.get("zama-error-retry-after-seconds")).toEqual([]);
  },
);
test.each([0, -1, 0.5, Infinity, 4294967296])(
  "rejects malformed incoming retry hint %s",
  async (retryAfterSeconds) => {
    const { callbackError } = await import("../src/callback-errors.js");
    expect(
      callbackError({
        code: "RPC_RATE_LIMITED",
        message: "Unavailable",
        retryable: true,
        retryAfterSeconds,
      }),
    ).toMatchObject({ code: "INVALID_ARGUMENT" });
  },
);
