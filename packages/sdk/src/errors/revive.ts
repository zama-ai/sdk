import { isValidRetryAfterSeconds } from "../utils/error";
import { ZamaError, ZamaErrorCode } from "./base";
import {
  KeyWrappingError,
  PermitCheckUnavailableError,
  RevokedKmsContextError,
} from "./credential";
import { ConfigurationError } from "./relayer";
import { RpcRateLimitError } from "./rpc";
import { SigningRejectedError, SigningFailedError } from "./signing";

/** Callback errors that are rebuilt as their own class, so a revived one still aborts a batch. */
export const revivableErrors = {
  [ZamaErrorCode.SigningRejected]: SigningRejectedError,
  [ZamaErrorCode.SigningFailed]: SigningFailedError,
  [ZamaErrorCode.Configuration]: ConfigurationError,
  [ZamaErrorCode.RpcRateLimited]: RpcRateLimitError,
  [ZamaErrorCode.KeyWrappingFailed]: KeyWrappingError,
  [ZamaErrorCode.RevokedKmsContext]: RevokedKmsContextError,
  [ZamaErrorCode.PermitCheckUnavailable]: PermitCheckUnavailableError,
} satisfies Partial<Record<ZamaErrorCode, new (message: string) => ZamaError>>;

const callbackErrors: Partial<Record<ZamaErrorCode, new (message: string) => ZamaError>> =
  revivableErrors;

/** Rebuilds a callback failure, keeping the class of those in {@link revivableErrors}. */
export function reviveZamaError(
  code: ZamaErrorCode,
  message: string,
  options: { retryable: boolean; retryAfter?: number },
): ZamaError {
  const Constructor = callbackErrors[code];
  const error = Constructor
    ? new Constructor(message)
    : new ZamaError(
        code,
        message,
        code === ZamaErrorCode.RelayerRequestFailed ? { retryable: options.retryable } : undefined,
      );
  if (error.retryable && isValidRetryAfterSeconds(options.retryAfter)) {
    return Object.assign(error, { retryAfter: options.retryAfter });
  }
  return error;
}
