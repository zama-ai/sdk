import { findRevertUint256, hasRevert } from "../utils/error";
import type { ZamaError } from "./base";
import {
  GlobalHcuRateLimitExceededError,
  HcuBlockLimitExceededError,
  HcuCallerNotAllowlistedError,
  HcuCarriedDepthExceededError,
  HcuTransactionLimitExceededError,
} from "./transaction";

/** HCULimit reverts whose last argument is the number of seconds to wait. */
const HCU_WAIT_REVERTS = [
  {
    selector: "0x571a520e",
    name: "GlobalHCURateLimitExceeded",
    secondsIndex: 0,
    ErrorClass: GlobalHcuRateLimitExceededError,
    message: "Global HCU rate limit reached.",
  },
  {
    selector: "0x8e17ecdc",
    name: "HCUCarriedDepthExceeded",
    secondsIndex: 1,
    ErrorClass: HcuCarriedDepthExceededError,
    message:
      "An encrypted value depends on too much unfinished FHE compute (HCU depth) from earlier transactions.",
  },
] as const;

/** HCULimit reverts that carry no wait time. */
const HCU_REVERTS = [
  {
    selector: "0x1a59b854",
    name: "CallerNotAllowlisted",
    ErrorClass: HcuCallerNotAllowlistedError,
    message: "The contract is not on the protocol's FHE compute allowlist.",
  },
  {
    selector: "0xad251174",
    name: "HCUBlockLimitExceeded",
    ErrorClass: HcuBlockLimitExceededError,
    message: "The block's FHE compute budget (HCU) is spent. Retry in the next block.",
  },
  {
    selector: "0x77e3c293",
    name: "HCUTransactionLimitExceeded",
    ErrorClass: HcuTransactionLimitExceededError,
    message: "The transaction needs more total FHE compute (HCU) than one transaction may use.",
  },
  {
    selector: "0xfc344870",
    name: "HCUTransactionDepthLimitExceeded",
    ErrorClass: HcuTransactionLimitExceededError,
    message:
      "The transaction chains more sequential FHE compute (HCU depth) than one transaction may use.",
  },
] as const;

/**
 * Map an `HCULimit` revert to its typed error, or `null` for any other failure.
 * No SDK ABI carries these errors, so the selector is matched on the raw revert data.
 * `operation` names the failing step in the message, since one flow can send several transactions.
 * @internal
 */
export function matchHcuRevert(error: unknown, operation: string): ZamaError | null {
  const wait = HCU_WAIT_REVERTS.find((revert) => hasRevert(error, revert.selector, revert.name));
  if (wait) {
    const seconds = Number(findRevertUint256(error, wait.selector, wait.secondsIndex));
    const retryAfter = Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined;
    const when = retryAfter ? `in about ${retryAfter} s` : "later";
    return new wait.ErrorClass(
      `Transaction failed during ${operation}: ${wait.message} Simulate again ${when}.`,
      { cause: error, retryAfter },
    );
  }

  const match = HCU_REVERTS.find((revert) => hasRevert(error, revert.selector, revert.name));
  return match
    ? new match.ErrorClass(`Transaction failed during ${operation}: ${match.message}`, {
        cause: error,
      })
    : null;
}
