import { ZamaError, ZamaErrorCode, retryAfterSeconds as sdkRetryAfterSeconds } from "@zama-fhe/sdk";
import { Metadata, status, type ServiceError } from "@grpc/grpc-js";
import type { SdkError } from "./generated/zama/sdk/v1beta1/daemon.js";
import { reportCode } from "./diagnostics.js";

export class DaemonError extends Error {
  constructor(
    readonly code: string,
    readonly grpcStatus: status,
    message: string,
    readonly retryable = false,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}
export class TransactionCallbackError extends DaemonError {}
export function invalidArgument(message = "Invalid request."): DaemonError {
  return new DaemonError("INVALID_ARGUMENT", status.INVALID_ARGUMENT, message);
}
export function cancelled(): DaemonError {
  return new DaemonError("CANCELLED", status.CANCELLED, "Operation cancelled.");
}
export function errorDetails(error: unknown): SdkError {
  // A plain revert fallback, or a wallet rejection the SDK read from the message, keeps the
  // native callback's code, retryable flag and message. So does a possible broadcast, which
  // must never look retryable.
  if (
    error instanceof ZamaError &&
    error.cause instanceof TransactionCallbackError &&
    (error.code === ZamaErrorCode.TransactionReverted ||
      error.code === ZamaErrorCode.SigningRejected ||
      error.cause.code === "TRANSACTION_OUTCOME_UNKNOWN")
  ) {
    return errorDetails(error.cause);
  }
  if (error instanceof ZamaError) {
    return {
      code: error.code,
      message: error.message,
      retryable: error.retryable,
      retryAfterSeconds: integerRetryDelay(sdkRetryAfterSeconds(error)),
    };
  }
  if (error instanceof DaemonError) {
    return {
      code: error.code,
      message: error.message,
      retryable: error.retryable,
      retryAfterSeconds: error.retryable ? integerRetryDelay(error.retryAfterSeconds) : undefined,
    };
  }
  return {
    code: "INTERNAL",
    message: "Operation failed.",
    retryable: false,
    retryAfterSeconds: undefined,
  };
}
/** Report an unclassified error by class name, which tells an operator what failed without its message. */
export function reportInternal(error: unknown): void {
  reportCode("INTERNAL", error instanceof Error ? error.constructor.name : typeof error);
}
export function serviceError(error: unknown): ServiceError {
  const details = errorDetails(error);
  const metadata = new Metadata();
  metadata.set("zama-error-code", details.code);
  metadata.set("zama-error-retryable", String(details.retryable));
  if (details.retryAfterSeconds !== undefined) {
    metadata.set("zama-error-retry-after-seconds", String(details.retryAfterSeconds));
  }
  let code: status;
  if (error instanceof DaemonError) {
    code = error.grpcStatus;
  } else if (error instanceof ZamaError) {
    code = status.FAILED_PRECONDITION;
  } else {
    reportInternal(error);
    code = status.INTERNAL;
  }
  return Object.assign(new Error(details.message), { code, details: details.message, metadata });
}

function integerRetryDelay(value: number | undefined): number | undefined {
  return value !== undefined && Number.isInteger(value) && value > 0 && value <= 0xffff_ffff
    ? value
    : undefined;
}
