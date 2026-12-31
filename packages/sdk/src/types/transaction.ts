import type { Hex } from "viem";

/** Framework-agnostic log shape compatible with any Ethereum provider. */
export interface RawLog {
  /** Address of the contract that emitted the log. Optional for adapter compatibility. */
  readonly address?: Hex;
  /** Indexed event topics (topic[0] is the event signature hash). */
  readonly topics: readonly Hex[];
  /** ABI-encoded non-indexed event data. */
  readonly data: Hex;
}

/** Framework-agnostic transaction receipt (only the fields the SDK needs). */
export interface TransactionReceipt {
  /** Event logs emitted during the transaction. */
  readonly logs: readonly RawLog[];
  /** A provider that cannot report this omits it, and the SDK then assumes the transaction succeeded. */
  readonly status?: "success" | "reverted";
  /**
   * Hash of the mined transaction. It differs from the hash waited for when the sender sped the
   * transaction up. The SDK returns it as `txHash` and resumes an unshield from it, so
   * `getTransactionReceipt` must accept it. A provider that cannot report this omits it.
   */
  readonly transactionHash?: Hex;
}

/** Result of a write operation: the tx hash and its mined receipt. */
export interface TransactionResult {
  /** Hash of the mined transaction if the receipt reports it, else the hash the wallet returned. */
  txHash: Hex;
  /**
   * The mined transaction receipt. For a smart-account (ERC-4337) write,
   * `logs` holds only the logs of the signer's user operation.
   */
  receipt: TransactionReceipt;
}
