import { getAddress, type Address, type Hex } from "viem";
import { eventTopic, topicToAddress, wordToBigInt } from "../events/log-decoding";
import type { RawLog, TransactionReceipt } from "../types/transaction";

// EntryPoint v0.6 to v0.9 emit these with the same signatures.
const USER_OPERATION_EVENT = eventTopic(
  "UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)",
);
const OPERATION_BOUNDARIES: ReadonlySet<Hex> = new Set([
  USER_OPERATION_EVENT,
  eventTopic("BeforeExecution()"),
  eventTopic("SignatureAggregatorChanged(address)"),
]);
// EntryPoint v0.6 to v0.9 deployments, inlined because the viem peer range predates these constants.
const ENTRY_POINTS: ReadonlySet<string> = new Set(
  [
    "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789",
    "0x0000000071727De22E5E9d8BAf0edAc6f37da032",
    "0x4337084D9E255Ff0702461CF8895CE9E3b5Ff108",
    "0x433709009B8330FDa32311DF1C2AFA402eD8D009",
  ].map((address) => address.toLowerCase()),
);

/**
 * Narrows an ERC-4337 bundle receipt to the user operations of `sender`:
 * their logs only, and status `reverted` when one of them failed. A receipt
 * without a user operation of `sender` comes back unchanged.
 *
 * @internal
 */
export function userOperationReceipt(
  receipt: TransactionReceipt,
  sender: Address,
): TransactionReceipt {
  const account = getAddress(sender);
  const { logs } = receipt;
  const ownLogs: RawLog[] = [];
  let failed = false;
  let start = 0;
  logs.forEach((log, index) => {
    if (!isBoundary(log)) {
      return;
    }
    if (isUserOperationOf(log, account)) {
      ownLogs.push(...logs.slice(start, index + 1));
      // Data words: nonce, success, actualGasCost, actualGasUsed.
      failed ||= wordToBigInt(log.data, 1) === 0n;
    }
    start = index + 1;
  });
  if (ownLogs.length === 0) {
    return receipt;
  }
  return failed ? { ...receipt, logs: ownLogs, status: "reverted" } : { ...receipt, logs: ownLogs };
}

// Does not check the emitter: pass only logs that already passed isBoundary.
function isUserOperationOf(boundary: RawLog, account: Address): boolean {
  const [topic, , senderTopic] = boundary.topics;
  return (
    topic === USER_OPERATION_EVENT &&
    senderTopic !== undefined &&
    topicToAddress(senderTopic) === account
  );
}

function isBoundary(log: RawLog): boolean {
  const [topic] = log.topics;
  return topic !== undefined && OPERATION_BOUNDARIES.has(topic) && isFromEntryPoint(log);
}

// A log without an emitter address (older custom adapters) counts as an EntryPoint log.
function isFromEntryPoint(log: RawLog): boolean {
  return log.address === undefined || ENTRY_POINTS.has(log.address.toLowerCase());
}
