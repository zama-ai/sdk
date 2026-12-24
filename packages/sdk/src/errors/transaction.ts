import type { Hex } from "viem";
import { ZamaError, ZamaErrorCode } from "./base";

/** On-chain transaction reverted. */
export class TransactionRevertedError extends ZamaError {
  constructor(message: string, options?: ErrorOptions) {
    super(ZamaErrorCode.TransactionReverted, message, options);
    this.name = "TransactionRevertedError";
  }
}

/**
 * The transaction was sent, but its receipt could not be read (for example an
 * RPC error or a timeout during the wait). It may have been mined and
 * succeeded. Look up `txHash` before you send the operation again.
 */
export class TransactionOutcomeUnknownError extends ZamaError {
  /** Hash of the transaction whose outcome is unknown. */
  readonly txHash: Hex;

  constructor(message: string, txHash: Hex, options?: ErrorOptions) {
    super(ZamaErrorCode.TransactionOutcomeUnknown, message, options);
    this.name = "TransactionOutcomeUnknownError";
    this.txHash = txHash;
  }
}

/**
 * The sender cancelled the transaction, or replaced it with a different one at
 * the same nonce, so it never ran. A speed-up that keeps the recipient, value
 * and calldata is not a replacement.
 */
export class TransactionReplacedError extends ZamaError {
  /** Hash of the transaction that never ran. */
  readonly txHash: Hex;
  /** `"cancelled"` when the replacement is an empty transfer to the sender, `"replaced"` otherwise. */
  readonly reason: "cancelled" | "replaced";

  constructor(
    message: string,
    txHash: Hex,
    reason: "cancelled" | "replaced",
    options?: ErrorOptions,
  ) {
    super(ZamaErrorCode.TransactionReplaced, message, options);
    this.name = "TransactionReplacedError";
    this.txHash = txHash;
    this.reason = reason;
  }
}

/** The protocol's global FHE compute budget (HCU) has too little left for this operation. It recovers over time. */
export class GlobalHcuRateLimitExceededError extends ZamaError {
  /** Seconds before simulating again, if supplied. Other transactions can use the freed capacity. */
  readonly retryAfter: number | undefined;

  constructor(message: string, options?: ErrorOptions & { retryAfter?: number }) {
    super(ZamaErrorCode.GlobalHcuRateLimitExceeded, message, options);
    this.name = "GlobalHcuRateLimitExceededError";
    this.retryAfter = options?.retryAfter;
  }
}

/** Carried depth limit: an encrypted value depends on too much unfinished FHE compute (HCU) from earlier transactions. */
export class HcuCarriedDepthExceededError extends ZamaError {
  /** Seconds before simulating again, if supplied. More work on the same value makes the wait longer. */
  readonly retryAfter: number | undefined;

  constructor(message: string, options?: ErrorOptions & { retryAfter?: number }) {
    super(ZamaErrorCode.HcuCarriedDepthExceeded, message, options);
    this.name = "HcuCarriedDepthExceededError";
    this.retryAfter = options?.retryAfter;
  }
}

/** The protocol's allowlist is active and does not include the contract that requested the FHE compute. */
export class HcuCallerNotAllowlistedError extends ZamaError {
  constructor(message: string, options?: ErrorOptions) {
    super(ZamaErrorCode.HcuCallerNotAllowlisted, message, options);
    this.name = "HcuCallerNotAllowlistedError";
  }
}

/**
 * The transaction needs more FHE compute (HCU) than the current block has
 * left. The budget resets every block, so a retry in the next block can succeed.
 */
export class HcuBlockLimitExceededError extends ZamaError {
  constructor(message: string, options?: ErrorOptions) {
    super(ZamaErrorCode.HcuBlockLimitExceeded, message, options);
    this.name = "HcuBlockLimitExceededError";
  }
}

/**
 * The transaction needs more FHE compute (HCU) than one transaction may use,
 * in total or along one sequential chain of operations. Retrying does not
 * help: the transaction has to do less FHE work.
 */
export class HcuTransactionLimitExceededError extends ZamaError {
  constructor(message: string, options?: ErrorOptions) {
    super(ZamaErrorCode.HcuTransactionLimitExceeded, message, options);
    this.name = "HcuTransactionLimitExceededError";
  }
}
