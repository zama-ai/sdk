import {
  encodeAbiParameters,
  encodeEventTopics,
  pad,
  parseAbiParameters,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { entryPoint08Abi, entryPoint08Address } from "viem/account-abstraction";
import type { RawLog } from "../types/transaction";

/** An EntryPoint `UserOperationEvent` log for `sender`. */
export function userOperationLog(sender: Address, success: boolean): RawLog {
  return {
    address: entryPoint08Address,
    topics: encodeEventTopics({
      abi: entryPoint08Abi,
      eventName: "UserOperationEvent",
      args: { userOpHash: pad("0x01"), sender, paymaster: zeroAddress },
    }) as Hex[],
    data: encodeAbiParameters(parseAbiParameters("uint256, bool, uint256, uint256"), [
      0n,
      success,
      0n,
      0n,
    ]),
  };
}

/** The EntryPoint `BeforeExecution` log that ends the validation phase of a bundle. */
export function beforeExecutionLog(): RawLog {
  return {
    address: entryPoint08Address,
    topics: encodeEventTopics({ abi: entryPoint08Abi, eventName: "BeforeExecution" }) as Hex[],
    data: "0x",
  };
}
