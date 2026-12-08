import { getAddress, isAddressEqual, type Address, type Hex } from "viem";
import {
  ChainMismatchError,
  TransactionOutcomeUnknownError,
  TransactionRevertedError,
  WalletAccountChangedError,
  ZamaError,
} from "../errors";
import { matchHcuRevert } from "../errors/hcu-revert";
import { isUserRejection, wrapSigningError } from "../errors/signing";
import { eventTopic, topicToAddress, wordToBigInt } from "../events/log-decoding";
import type { TransactionOperation, ZamaSDKEventInput } from "../events/sdk-events";
import { transactionOperationMetadata, ZamaSDKEvents } from "../events/sdk-events";
import type {
  GenericLogger,
  GenericProvider,
  GenericSigner,
  TransactionReceipt,
  TransactionResult,
  WalletAccount,
  WriteContractConfig,
} from "../types";
import { swallow } from "./swallow";

/**
 * Shared write-transaction pipeline for SDK calls that submit a transaction.
 *
 * On success: writes the tx, emits the per-operation submitted event from
 * {@link transactionOperationMetadata}, fires `onSubmitted`, awaits
 * `beforeReceipt`, waits for the receipt, and returns `{ txHash, receipt }`.
 *
 * On failure, including a mined receipt that reports a revert: emits a
 * {@link ZamaSDKEvents.TransactionError} event with the transaction-level error
 * it will throw, then throws it. Existing `ZamaError` instances are rethrown
 * as-is. Any other failure after the signer returned a hash becomes
 * `TransactionOutcomeUnknownError`, since the transaction may still be mined.
 * A failure before the signer returns a hash becomes `SigningRejectedError` if
 * the user rejected it in the wallet, else the matching HCU-limit error, else
 * `TransactionRevertedError`. The original error is the `cause`.
 *
 * A receipt from a smart-account wallet also counts as reverted when the
 * ERC-4337 EntryPoint reports that the signer's user operation failed.
 */
export async function submitTransaction(params: {
  operation: TransactionOperation;
  signer: GenericSigner;
  provider: GenericProvider;
  config: WriteContractConfig;
  /**
   * The chain the operation's checks ran on, and the account they ran for when
   * the write depends on it. The transaction is not sent if the wallet has
   * since switched.
   */
  checked: CheckedSender;
  emit: (input: ZamaSDKEventInput) => void;
  /** Not awaited. Use `beforeReceipt` for work that must finish before the receipt wait. */
  onSubmitted?: (txHash: Hex) => void;
  /** Awaited before the receipt wait; errors are logged, not thrown. */
  beforeReceipt?: (txHash: Hex) => Promise<void>;
  logger: GenericLogger;
}): Promise<TransactionResult> {
  const { operation, signer, provider, config, checked, emit, onSubmitted, beforeReceipt, logger } =
    params;
  const metadata = transactionOperationMetadata[operation];

  let sentHash: Hex | undefined;
  try {
    const { address: sender } = requireCheckedSender(operation, signer, checked);
    const txHash = await signer.writeContract(config);
    sentHash = txHash;
    emit(metadata.submittedEvent(txHash));
    void swallow(`${operation}: onSubmitted`, () => onSubmitted?.(txHash), logger);
    await swallow(`${operation}: beforeReceipt`, () => beforeReceipt?.(txHash), logger);
    const receipt = await provider.waitForTransactionReceipt(txHash);
    if (receipt.status === "reverted" || userOperationFailed(receipt, sender)) {
      throw new TransactionRevertedError(`Transaction ${txHash} reverted during ${operation}`);
    }
    return { txHash, receipt };
  } catch (error) {
    const failure = toTransactionFailure(error, operation, sentHash);

    emit({ type: ZamaSDKEvents.TransactionError, operation, error: failure });
    throw failure;
  }
}

/** A write that anyone may send, such as a finalize, gives only the chain. */
export type CheckedSender = Pick<WalletAccount, "chainId"> &
  Partial<Pick<WalletAccount, "address">>;

function requireCheckedSender(
  operation: TransactionOperation,
  signer: GenericSigner,
  expected: CheckedSender,
): WalletAccount {
  const current = signer.requireWalletAccount(operation);
  if (current.chainId !== expected.chainId) {
    throw new ChainMismatchError({
      operation,
      signerChainId: current.chainId,
      // The checks that produced `expected` ran with the provider on this chain.
      providerChainId: expected.chainId,
      targetChainId: expected.chainId,
    });
  }
  if (expected.address !== undefined && !isAddressEqual(current.address, expected.address)) {
    throw new WalletAccountChangedError({
      operation,
      expectedAddress: expected.address,
      actualAddress: current.address,
    });
  }
  return current;
}

// Same signature in EntryPoint v0.6, v0.7 and v0.8.
const USER_OPERATION_EVENT = eventTopic(
  "UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)",
);

function userOperationFailed(receipt: TransactionReceipt, sender: Address): boolean {
  const account = getAddress(sender);
  // A bundle can carry other accounts' operations, so only the signer's own count.
  return receipt.logs.some(
    ({ topics: [topic, , senderTopic], data }) =>
      topic === USER_OPERATION_EVENT &&
      senderTopic !== undefined &&
      topicToAddress(senderTopic) === account &&
      // Data words: nonce, success, actualGasCost, actualGasUsed.
      wordToBigInt(data, 1) === 0n,
  );
}

function toTransactionFailure(
  error: unknown,
  operation: TransactionOperation,
  sentHash: Hex | undefined,
): ZamaError {
  if (error instanceof ZamaError) {
    return error;
  }
  if (sentHash !== undefined) {
    return new TransactionOutcomeUnknownError(
      `Transaction ${sentHash} was sent during ${operation}, but its outcome is unknown`,
      sentHash,
      { cause: error },
    );
  }
  if (isUserRejection(error)) {
    return wrapSigningError(error, { operation });
  }
  return (
    matchHcuRevert(error, operation) ??
    new TransactionRevertedError(`Transaction failed during ${operation}`, { cause: error })
  );
}
