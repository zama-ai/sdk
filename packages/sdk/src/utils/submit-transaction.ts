import { isAddressEqual, type Hex } from "viem";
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
 */
export async function submitTransaction(params: {
  operation: TransactionOperation;
  signer: GenericSigner;
  provider: GenericProvider;
  config: WriteContractConfig;
  /**
   * The account the operation's checks ran for. Nothing is sent if the wallet
   * has since switched to another account or chain.
   */
  account?: WalletAccount;
  emit: (input: ZamaSDKEventInput) => void;
  /** Not awaited. Use `beforeReceipt` for work that must finish before the receipt wait. */
  onSubmitted?: (txHash: Hex) => void;
  /** Awaited before the receipt wait; errors are logged, not thrown. */
  beforeReceipt?: (txHash: Hex) => Promise<void>;
  logger: GenericLogger;
}): Promise<TransactionResult> {
  const { operation, signer, provider, config, account, emit, onSubmitted, beforeReceipt, logger } =
    params;
  const metadata = transactionOperationMetadata[operation];

  let sentHash: Hex | undefined;
  try {
    if (account) {
      requireSameWalletAccount(operation, signer, account);
    }
    const txHash = await signer.writeContract(config);
    sentHash = txHash;
    emit(metadata.submittedEvent(txHash));
    void swallow(`${operation}: onSubmitted`, () => onSubmitted?.(txHash), logger);
    await swallow(`${operation}: beforeReceipt`, () => beforeReceipt?.(txHash), logger);
    const receipt = await provider.waitForTransactionReceipt(txHash);
    if (receipt.status === "reverted") {
      throw new TransactionRevertedError(`Transaction ${txHash} reverted during ${operation}`);
    }
    return { txHash, receipt };
  } catch (error) {
    const failure = toTransactionFailure(error, operation, sentHash);

    emit({ type: ZamaSDKEvents.TransactionError, operation, error: failure });
    throw failure;
  }
}

function requireSameWalletAccount(
  operation: TransactionOperation,
  signer: GenericSigner,
  expected: WalletAccount,
): void {
  const current = signer.requireWalletAccount(operation);
  if (current.chainId !== expected.chainId) {
    throw new ChainMismatchError({
      operation,
      signerChainId: current.chainId,
      providerChainId: expected.chainId,
    });
  }
  if (!isAddressEqual(current.address, expected.address)) {
    throw new TransactionRevertedError(
      `The wallet switched from ${expected.address} to ${current.address} during ${operation}, ` +
        "so the transaction was not sent",
    );
  }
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
