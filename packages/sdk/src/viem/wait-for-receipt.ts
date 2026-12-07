import type { Hex, PublicClient, ReplacementReason } from "viem";
import { TransactionRevertedError } from "../errors";
import type { TransactionReceipt } from "../types/transaction";

/**
 * Wait for a receipt, failing when the transaction was cancelled or replaced by a
 * different one. A repriced replacement (same call, new fee) resolves with its receipt.
 *
 * @throws if the transaction was cancelled or replaced. {@link TransactionRevertedError}
 */
export async function waitForReceiptUnlessReplaced(
  client: Pick<PublicClient, "waitForTransactionReceipt">,
  hash: Hex,
  timeout?: number,
): Promise<TransactionReceipt> {
  let replacement: ReplacementReason | undefined;
  const receipt = await client.waitForTransactionReceipt({
    hash,
    timeout,
    onReplaced: ({ reason }) => {
      replacement = reason;
    },
  });
  if (replacement === "cancelled" || replacement === "replaced") {
    throw new TransactionRevertedError(`Transaction ${hash} was ${replacement} by the sender.`);
  }
  return receipt;
}
