import { extractRpcErrorCode, extractWalletErrorName } from "../utils/error";
import { ZamaError, ZamaErrorCode } from "./base";

/**
 * Diagnostic metadata attached to a signing-failure error, on top of the
 * inherited `cause`. All optional and best-effort: `operation` comes from the
 * caller, `rpcCode`/`walletErrorName` are extracted from the wallet's raw error.
 */
export interface SigningErrorMetadata {
  /** Name of the SDK operation that the wallet/provider failed or the user rejected (e.g. "grantPermit", "transfer"). */
  operation?: string;
  /** JSON-RPC / EIP-1193 numeric error code found in the failure's cause chain, if any. */
  rpcCode?: number;
  /** `name` of the error class the wallet/provider library threw (e.g. viem's `InvalidParamsRpcError`). */
  walletErrorName?: string;
}

/** User rejected the request in the wallet (a signature or a transaction). */
export class SigningRejectedError extends ZamaError {
  /** Name of the SDK operation the user rejected in the wallet. */
  readonly operation: string | undefined;
  /** JSON-RPC / EIP-1193 numeric error code found in the failure's cause chain, if any. */
  readonly rpcCode: number | undefined;
  /** `name` of the error class the wallet/provider library threw. */
  readonly walletErrorName: string | undefined;

  constructor(message: string, options?: ErrorOptions & SigningErrorMetadata) {
    const { operation, rpcCode, walletErrorName, ...errorOptions } = options ?? {};
    super(ZamaErrorCode.SigningRejected, message, errorOptions);
    this.name = "SigningRejectedError";
    this.operation = operation;
    this.rpcCode = rpcCode;
    this.walletErrorName = walletErrorName;
  }
}

/** Wallet signature failed for a reason other than rejection. */
export class SigningFailedError extends ZamaError {
  /** Name of the SDK operation that was signing when the wallet/provider failed. */
  readonly operation: string | undefined;
  /** JSON-RPC / EIP-1193 numeric error code found in the failure's cause chain, if any. */
  readonly rpcCode: number | undefined;
  /** `name` of the error class the wallet/provider library threw. */
  readonly walletErrorName: string | undefined;

  constructor(message: string, options?: ErrorOptions & SigningErrorMetadata) {
    const { operation, rpcCode, walletErrorName, ...errorOptions } = options ?? {};
    super(ZamaErrorCode.SigningFailed, message, errorOptions);
    this.name = "SigningFailedError";
    this.operation = operation;
    this.rpcCode = rpcCode;
    this.walletErrorName = walletErrorName;
  }
}

/** Whether the wallet reported that the user rejected the request: EIP-1193 code 4001, or a "user rejected"/"user denied" message. */
export function isUserRejection(error: unknown): boolean {
  if (typeof error === "object" && error !== null && "code" in error && error.code === 4001) {
    return true;
  }
  const lowerMsg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return lowerMsg.includes("user rejected") || lowerMsg.includes("user denied");
}

/**
 * Classify a caught signing error into {@link SigningRejectedError} or
 * {@link SigningFailedError} and return it rather than throw (mirroring {@link wrapDecryptError}/
 * {@link wrapEncryptError}), so a caller can emit an observability event
 * carrying the classified error before throwing it themselves. Enriches the
 * result with `rpcCode`/`walletErrorName` extracted from `error`'s cause
 * chain, and passes an already-typed `ZamaError` through unchanged.
 */
export function wrapSigningError(error: unknown, context: { operation: string }): ZamaError {
  if (error instanceof ZamaError) {
    return error;
  }
  const { operation } = context;
  const originalMsg = error instanceof Error ? error.message : String(error);
  const fullMessage = `${operation}: ${originalMsg}`;
  const options = {
    cause: error,
    operation,
    rpcCode: extractRpcErrorCode(error),
    walletErrorName: extractWalletErrorName(error),
  };
  return isUserRejection(error)
    ? new SigningRejectedError(fullMessage, options)
    : new SigningFailedError(fullMessage, options);
}
