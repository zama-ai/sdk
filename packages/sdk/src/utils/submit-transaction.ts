import type { Hex } from "viem";
import {
  ChainMismatchError,
  TransactionOutcomeUnknownError,
  TransactionRevertedError,
  ZamaError,
} from "../errors";
import { matchHcuRevert } from "../errors/hcu-revert";
import { isUserRejection, wrapSigningError } from "../errors/signing";
import type { TransactionOperation, ZamaSDKEventInput } from "../events/sdk-events";
import { transactionOperationMetadata, ZamaSDKEvents } from "../events/sdk-events";
import type {
  GenericLogger,
  GenericProvider,
  GenericSigner,
  TransactionResult,
  WalletAccount,
  WriteContractConfig,
} from "../types";
import { requireSameAccount } from "./alignment";
import { swallow } from "./swallow";
import { userOperationReceipt } from "./user-operation";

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
 * For a smart-account (ERC-4337) write, the receipt holds only the signer's
 * user operation, and a failed user operation counts as a revert.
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
    const receipt = userOperationReceipt(await provider.waitForTransactionReceipt(txHash), sender);
    if (receipt.status === "reverted") {
      throw new TransactionRevertedError(`Transaction ${txHash} reverted during ${operation}`);
    }
    // A sped-up transaction is mined under a new hash; the submitted one never gets a receipt.
    return { txHash: receipt.transactionHash ?? txHash, receipt };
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
  if (expected.address !== undefined) {
    requireSameAccount(operation, expected.address, current.address);
  }
  return current;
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
