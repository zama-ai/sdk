import { encodeEventTopics, type Address, type Hex } from "viem";
import {
  entryPoint06Address,
  entryPoint07Address,
  entryPoint08Abi,
  entryPoint08Address,
  entryPoint09Address,
} from "viem/account-abstraction";
import { beforeExecutionLog, describe, expect, test, userOperationLog } from "../../test-fixtures";
import type { RawLog, TransactionReceipt } from "../../types/transaction";
import { userOperationReceipt } from "../user-operation";

const SIGNER = "0x1111111111111111111111111111111111111111" as Address;
const OTHER = "0x2222222222222222222222222222222222222222" as Address;
const NOT_ENTRY_POINT = "0x3333333333333333333333333333333333333333" as Address;

function appLog(tag: string): RawLog {
  return { address: "0x4444444444444444444444444444444444444444", topics: [], data: `0x${tag}` };
}

const signerOp = userOperationLog(SIGNER, true);
const otherOp = userOperationLog(OTHER, true);
const validation = appLog("01");
const execution = beforeExecutionLog();

describe("userOperationReceipt", () => {
  test("keeps only the signer's operation logs, including its UserOperationEvent", () => {
    const receipt: TransactionReceipt = {
      status: "success",
      logs: [validation, execution, appLog("aa"), otherOp, appLog("bb"), signerOp, appLog("cc")],
    };

    expect(userOperationReceipt(receipt, SIGNER)).toEqual({
      status: "success",
      logs: [appLog("bb"), signerOp],
    });
  });

  test("drops the validation-phase logs before BeforeExecution", () => {
    const receipt: TransactionReceipt = { logs: [validation, execution, appLog("bb"), signerOp] };

    expect(userOperationReceipt(receipt, SIGNER).logs).toEqual([appLog("bb"), signerOp]);
  });

  test("keeps the logs before the signer's operation when the receipt has no boundary", () => {
    const receipt: TransactionReceipt = { logs: [appLog("bb"), signerOp] };

    expect(userOperationReceipt(receipt, SIGNER).logs).toEqual([appLog("bb"), signerOp]);
  });

  test("starts a segment after a SignatureAggregatorChanged marker", () => {
    const aggregatorChanged: RawLog = {
      address: entryPoint08Address,
      topics: encodeEventTopics({
        abi: entryPoint08Abi,
        eventName: "SignatureAggregatorChanged",
        args: { aggregator: OTHER },
      }) as Hex[],
      data: "0x",
    };
    const receipt: TransactionReceipt = {
      logs: [execution, otherOp, aggregatorChanged, appLog("bb"), signerOp],
    };

    expect(userOperationReceipt(receipt, SIGNER).logs).toEqual([appLog("bb"), signerOp]);
  });

  test("concatenates the segments of several operations of the signer", () => {
    const receipt: TransactionReceipt = {
      logs: [execution, appLog("b1"), signerOp, appLog("aa"), otherOp, appLog("b2"), signerOp],
    };

    expect(userOperationReceipt(receipt, SIGNER).logs).toEqual([
      appLog("b1"),
      signerOp,
      appLog("b2"),
      signerOp,
    ]);
  });

  // Viem receipts carry lowercase log addresses.
  test.for([
    entryPoint06Address,
    entryPoint07Address,
    entryPoint08Address,
    entryPoint09Address,
    entryPoint08Address.toLowerCase() as Address,
  ])("recognizes a UserOperationEvent from the EntryPoint at %s", (entryPoint) => {
    const op = { ...userOperationLog(SIGNER, false), address: entryPoint };

    expect(userOperationReceipt({ status: "success", logs: [op] }, SIGNER).status).toBe("reverted");
  });

  test("ignores a UserOperationEvent for the signer from a non-EntryPoint address", () => {
    const forgedOp = { ...userOperationLog(SIGNER, false), address: NOT_ENTRY_POINT };
    const receipt: TransactionReceipt = {
      status: "success",
      logs: [execution, appLog("aa"), otherOp, appLog("bb"), forgedOp],
    };

    expect(userOperationReceipt(receipt, SIGNER)).toBe(receipt);
  });

  test("does not cut a segment at a boundary from a non-EntryPoint address", () => {
    const forgedExecution = { ...execution, address: NOT_ENTRY_POINT };
    const receipt: TransactionReceipt = {
      logs: [execution, appLog("b1"), forgedExecution, appLog("b2"), signerOp],
    };

    expect(userOperationReceipt(receipt, SIGNER).logs).toEqual([
      appLog("b1"),
      forgedExecution,
      appLog("b2"),
      signerOp,
    ]);
  });

  test("matches boundaries on topic alone when logs carry no emitter address", () => {
    const strip = ({ topics, data }: RawLog): RawLog => ({ topics, data });
    const receipt: TransactionReceipt = {
      logs: [validation, execution, otherOp, appLog("bb"), signerOp].map(strip),
    };

    expect(userOperationReceipt(receipt, SIGNER).logs).toEqual([appLog("bb"), signerOp].map(strip));
  });

  test("reports reverted when any operation of the signer failed", () => {
    const receipt: TransactionReceipt = {
      status: "success",
      logs: [execution, userOperationLog(SIGNER, false), signerOp],
    };

    expect(userOperationReceipt(receipt, SIGNER).status).toBe("reverted");
  });
});
