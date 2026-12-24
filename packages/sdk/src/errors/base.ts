import { isValidRetryAfterSeconds } from "../utils/error";

/**
 * Typed error codes thrown by the SDK.
 * Use `error.code` or `instanceof` to programmatically handle specific failure modes.
 *
 * @example
 * ```ts
 * try {
 *   await token.confidentialTransfer("0xTo", 100n);
 * } catch (e) {
 *   if (e instanceof SigningRejectedError) {
 *     // User rejected the wallet signature
 *   }
 * }
 * ```
 */
export const ZamaErrorCode = {
  /** User rejected the request in the wallet (a signature or a transaction). */
  SigningRejected: "SIGNING_REJECTED",
  /** Wallet signature failed for a reason other than rejection. */
  SigningFailed: "SIGNING_FAILED",
  /** FHE encryption failed. */
  EncryptionFailed: "ENCRYPTION_FAILED",
  /** FHE decryption failed. */
  DecryptionFailed: "DECRYPTION_FAILED",
  /** An encrypted value is not of the FHE type the decrypt call stated. */
  EncryptedValueTypeMismatch: "ENCRYPTED_VALUE_TYPE_MISMATCH",
  /** Encryption offload was required (`offloadEncrypt: true`) but the worker is unavailable. */
  EncryptOffloadUnavailable: "ENCRYPT_OFFLOAD_UNAVAILABLE",
  /** On-chain transaction reverted. */
  TransactionReverted: "TRANSACTION_REVERTED",
  /** A transaction was sent, but its receipt could not be read. It may have been mined. */
  TransactionOutcomeUnknown: "TRANSACTION_OUTCOME_UNKNOWN",
  /** The transaction was cancelled or replaced by another at the same nonce, so it never ran. */
  TransactionReplaced: "TRANSACTION_REPLACED",
  /** The global FHE compute budget (HCU) is spent. Retryable: it recovers over time. */
  GlobalHcuRateLimitExceeded: "GLOBAL_HCU_RATE_LIMIT_EXCEEDED",
  /** An encrypted value depends on too much unfinished FHE compute (HCU) from earlier transactions. Retryable: it drains over time. */
  HcuCarriedDepthExceeded: "HCU_CARRIED_DEPTH_EXCEEDED",
  /** The contract is not on the protocol's active FHE compute allowlist. */
  HcuCallerNotAllowlisted: "HCU_CALLER_NOT_ALLOWLISTED",
  /** The block's FHE compute budget (HCU) is spent. Retryable: it resets every block. */
  HcuBlockLimitExceeded: "HCU_BLOCK_LIMIT_EXCEEDED",
  /** The transaction needs more FHE compute (HCU) than one transaction may use. */
  HcuTransactionLimitExceeded: "HCU_TRANSACTION_LIMIT_EXCEEDED",
  /** Transport key pair has expired and needs regeneration. */
  TransportKeyPairExpired: "KEYPAIR_EXPIRED",
  /** Relayer rejected transport key pair (stale, expired, or malformed). */
  InvalidTransportKeyPair: "INVALID_KEYPAIR",
  /** The permit's KMS context is no longer current; the SDK's evict-and-regrant retry also failed. */
  RevokedKmsContext: "REVOKED_KMS_CONTEXT",
  /** Relayer HTTP request failed. */
  RelayerRequestFailed: "RELAYER_REQUEST_FAILED",
  /** The configured signer/account is not entitled (ACL) to decrypt this encrypted value. Don't retry: wait for a grant. */
  NotEntitled: "NOT_ENTITLED",
  /** The consumer's RPC provider rate-limited an on-chain read (e.g. HTTP 429 / JSON-RPC -32005). Retryable. */
  RpcRateLimited: "RPC_RATE_LIMITED",
  /** SDK configuration is invalid (e.g. forbidden chain ID, unsupported type). */
  Configuration: "CONFIGURATION",
  /** Delegation cannot target self (delegate === msg.sender). */
  DelegationSelfNotAllowed: "DELEGATION_SELF_NOT_ALLOWED",
  /** Only one delegate/revoke per (delegator, delegate, contract) per block. */
  DelegationCooldown: "DELEGATION_COOLDOWN",
  /** No active delegation found for this (delegator, delegate, contract) tuple. */
  DelegationNotFound: "DELEGATION_NOT_FOUND",
  /** The delegation has expired. */
  DelegationExpired: "DELEGATION_EXPIRED",
  /** Confidential (cToken) balance is insufficient for the requested operation. */
  InsufficientConfidentialBalance: "INSUFFICIENT_CONFIDENTIAL_BALANCE",
  /** ERC-20 balance is insufficient for the requested shield amount. */
  InsufficientERC20Balance: "INSUFFICIENT_ERC20_BALANCE",
  /** ERC-20 allowance granted to the wrapper is insufficient for the requested wrap amount. */
  InsufficientAllowance: "INSUFFICIENT_ALLOWANCE",
  /** Balance validation could not be performed (no cached credentials and decryption not possible). */
  BalanceCheckUnavailable: "BALANCE_CHECK_UNAVAILABLE",
  /** Public ERC-20 read (e.g. balanceOf) failed due to a network or contract error. */
  ERC20ReadFailed: "ERC20_READ_FAILED",
  /** The chain's confidential token list could not be fetched or is not a token list. */
  TokenListReadFailed: "TOKEN_LIST_READ_FAILED",
  /** The new expiration date equals the current one, so no on-chain change is needed. */
  DelegationExpiryUnchanged: "DELEGATION_EXPIRY_UNCHANGED",
  /** Delegate address cannot be the contract address. */
  DelegationDelegateEqualsContract: "DELEGATION_DELEGATE_EQUALS_CONTRACT",
  /** Delegate address cannot be the wildcard address: it's only valid as `contractAddress`. */
  DelegationDelegateCannotBeWildcard: "DELEGATION_DELEGATE_CANNOT_BE_WILDCARD",
  /** Contract address cannot be the sender address. */
  DelegationContractIsSelf: "DELEGATION_CONTRACT_IS_SELF",
  /** The ACL contract is paused. */
  AclPaused: "ACL_PAUSED",
  /** Expiration date is too soon (must be at least 1 hour in the future). */
  DelegationExpirationTooSoon: "DELEGATION_EXPIRATION_TOO_SOON",
  /** Delegation exists on-chain but hasn't propagated to the gateway yet. */
  DelegationNotPropagated: "DELEGATION_NOT_PROPAGATED",
  /** Signer and provider are connected to different chains. */
  ChainMismatch: "CHAIN_MISMATCH",
  /** Operation requires a signer but none is configured. */
  SignerNotConfigured: "SIGNER_NOT_CONFIGURED",
  /** Operation requires a connected wallet account. */
  WalletNotConnected: "WALLET_NOT_CONNECTED",
  /** Wallet account discovery is still resolving. */
  WalletAccountNotReady: "WALLET_ACCOUNT_NOT_READY",
  /** The wallet switched to another account during an operation, so the SDK stopped it. */
  WalletAccountChanged: "WALLET_ACCOUNT_CHANGED",
  /** Wrapping or unwrapping the transport private key with `transportKeyPairDerivationSecret` failed. */
  KeyWrappingFailed: "KEY_WRAPPING_FAILED",
  /** The transport key pair changed between `preparePermit` and `registerPermit`. */
  TransportKeyPairChanged: "TRANSPORT_KEY_PAIR_CHANGED",
  /** A prepared permit's `chainId` does not match the chain `registerPermit` is running against. */
  PreparedPermitChainMismatch: "PREPARED_PERMIT_CHAIN_MISMATCH",
  /** A prepared permit's validity window elapsed before its signature was registered. */
  PreparedPermitExpired: "PREPARED_PERMIT_EXPIRED",
  /** V2 (unified) decryption permits need protocol v0.14+, which the chain is not on yet. */
  UnifiedPermitNotSupported: "UNIFIED_PERMIT_NOT_SUPPORTED",
  /** `invalidateDecryptionSignatures` was given a cutoff at or below the account's current one; the ACL only moves it forward. */
  InvalidationTimestampTooLow: "INVALIDATION_TIMESTAMP_TOO_LOW",
  /** `invalidateDecryptionSignatures` was given a cutoff in the future; the ACL only accepts now or earlier. */
  InvalidationTimestampInFuture: "INVALIDATION_TIMESTAMP_IN_FUTURE",
  /** The FHE backend could not check the stored permits; nothing was signed or removed. */
  PermitCheckUnavailable: "PERMIT_CHECK_UNAVAILABLE",
  /** The unwrap request was already finalized on-chain; there is nothing left to finalize. */
  UnshieldAlreadyFinalized: "UNSHIELD_ALREADY_FINALIZED",
  /** The unwrap behind a resumed unshield is not mined yet; its entry is kept. */
  UnwrapNotMined: "UNWRAP_NOT_MINED",
  /** No batcher of a vault is open: each one is paused or closed. */
  VaultBatcherPaused: "VAULT_BATCHER_PAUSED",
  /** A batcher of a vault could not be read, so the batch a join reaches is unknown. */
  VaultBatcherReadFailed: "VAULT_BATCHER_READ_FAILED",
  /** A batch to be finalized is not dispatched. */
  VaultBatchNotDispatched: "VAULT_BATCH_NOT_DISPATCHED",
  /** A vault join was mined, but its receipt does not confirm every leg. */
  VaultJoinUnconfirmed: "VAULT_JOIN_UNCONFIRMED",
} as const;

/** Union of all {@link ZamaErrorCode} string values. */
export type ZamaErrorCode = (typeof ZamaErrorCode)[keyof typeof ZamaErrorCode];

/** Identity type that fails to instantiate unless `T` maps every {@link ZamaErrorCode} to a `boolean`. */
type Complete<T extends Record<ZamaErrorCode, boolean>> = T;

/**
 * Default retryability for each {@link ZamaErrorCode}. `Complete` fails the build
 * if a new code is added without an entry here (the same exhaustiveness guard
 * `matchZamaError`'s `ErrorForCode` map uses, see `match.ts`), so a new
 * transient (or terminal) cause can't silently default to the wrong signal.
 *
 * {@link RelayerRequestFailedError} and `VaultBatcherReadFailedError` are the
 * exceptions. The first depends on the HTTP status (only a 429 is retryable),
 * the second on its cause, so both override this default via the constructor's
 * `retryable` option instead of being read from here.
 */
const RETRYABLE_BY_CODE: Complete<Record<ZamaErrorCode, boolean>> = {
  [ZamaErrorCode.SigningRejected]: false,
  [ZamaErrorCode.SigningFailed]: false,
  [ZamaErrorCode.EncryptionFailed]: false,
  [ZamaErrorCode.DecryptionFailed]: false,
  [ZamaErrorCode.EncryptedValueTypeMismatch]: false, // the handle's type never changes
  [ZamaErrorCode.EncryptOffloadUnavailable]: false, // the worker realm is unusable for this page; a retry hits the same environment
  [ZamaErrorCode.TransactionReverted]: false,
  [ZamaErrorCode.TransactionOutcomeUnknown]: false, // the transaction may be mined; a retry could submit it twice
  [ZamaErrorCode.TransactionReplaced]: false, // the sender chose to cancel or replace it
  [ZamaErrorCode.GlobalHcuRateLimitExceeded]: true,
  [ZamaErrorCode.HcuCarriedDepthExceeded]: true,
  [ZamaErrorCode.HcuCallerNotAllowlisted]: false, // only a protocol operator can add the contract
  [ZamaErrorCode.HcuBlockLimitExceeded]: true, // the block budget resets every block
  [ZamaErrorCode.HcuTransactionLimitExceeded]: false, // the same transaction costs the same HCU on every retry
  [ZamaErrorCode.TransportKeyPairExpired]: false,
  [ZamaErrorCode.InvalidTransportKeyPair]: false,
  [ZamaErrorCode.RevokedKmsContext]: false, // the SDK already re-granted and retried
  [ZamaErrorCode.RelayerRequestFailed]: false, // conditional: see doc above
  [ZamaErrorCode.NotEntitled]: false,
  [ZamaErrorCode.RpcRateLimited]: true,
  [ZamaErrorCode.Configuration]: false,
  [ZamaErrorCode.DelegationSelfNotAllowed]: false,
  [ZamaErrorCode.DelegationCooldown]: true, // per-block timing gate, resolves on next-block retry
  [ZamaErrorCode.DelegationNotFound]: false,
  [ZamaErrorCode.DelegationExpired]: false,
  [ZamaErrorCode.InsufficientConfidentialBalance]: false,
  [ZamaErrorCode.InsufficientERC20Balance]: false,
  [ZamaErrorCode.InsufficientAllowance]: false, // terminal: caller must approve a larger allowance
  [ZamaErrorCode.BalanceCheckUnavailable]: false,
  [ZamaErrorCode.ERC20ReadFailed]: false, // conservative: conflates network (transient) and contract (terminal) faults, see class doc
  [ZamaErrorCode.TokenListReadFailed]: false, // conservative: conflates network (transient) and content (terminal) faults
  [ZamaErrorCode.DelegationExpiryUnchanged]: false,
  [ZamaErrorCode.DelegationDelegateEqualsContract]: false,
  [ZamaErrorCode.DelegationDelegateCannotBeWildcard]: false,
  [ZamaErrorCode.DelegationContractIsSelf]: false,
  [ZamaErrorCode.AclPaused]: false,
  [ZamaErrorCode.DelegationExpirationTooSoon]: false,
  [ZamaErrorCode.DelegationNotPropagated]: true,
  [ZamaErrorCode.ChainMismatch]: false,
  [ZamaErrorCode.SignerNotConfigured]: false,
  [ZamaErrorCode.WalletNotConnected]: false,
  [ZamaErrorCode.WalletAccountNotReady]: true, // async wallet-account discovery still resolving
  [ZamaErrorCode.WalletAccountChanged]: false, // a blind retry would act for the new account, so the user must choose
  [ZamaErrorCode.KeyWrappingFailed]: false, // a transportKeyPairDerivationSecret mismatch or environment capability issue, not transient
  [ZamaErrorCode.TransportKeyPairChanged]: false, // caller must prepare the permit again against the current key pair
  [ZamaErrorCode.PreparedPermitChainMismatch]: false, // caller must register against the chain the permit was prepared for
  [ZamaErrorCode.PreparedPermitExpired]: false, // caller must prepare the permit again for a fresh validity window
  [ZamaErrorCode.UnifiedPermitNotSupported]: false, // resolves only once the chain upgrades to protocol v0.14+
  [ZamaErrorCode.InvalidationTimestampTooLow]: false, // the caller must pass a strictly later cutoff; retrying the same one always reverts
  [ZamaErrorCode.InvalidationTimestampInFuture]: false, // the caller must pass a cutoff no later than now
  [ZamaErrorCode.PermitCheckUnavailable]: false, // conservative: the backend may be offline (transient) or unable to start here (terminal)
  [ZamaErrorCode.UnshieldAlreadyFinalized]: false, // the funds already arrived; nothing is left to finalize
  [ZamaErrorCode.UnwrapNotMined]: true, // a pending unwrap may still be mined
  [ZamaErrorCode.VaultBatcherPaused]: false, // stays paused until the batcher is unpaused, not on retry
  [ZamaErrorCode.VaultBatcherReadFailed]: false, // conditional: see doc above
  [ZamaErrorCode.VaultBatchNotDispatched]: false, // a settled batch stays settled; a pending one waits for its dispatch
  [ZamaErrorCode.VaultJoinUnconfirmed]: false, // the transaction is mined; a retry would submit another
};

/**
 * Base error thrown by all SDK operations.
 * Carries a {@link ZamaErrorCode} for programmatic error handling.
 * Prefer catching specific subclasses (e.g. {@link EncryptionFailedError}).
 */
export class ZamaError extends Error {
  /** Machine-readable error code. */
  readonly code: ZamaErrorCode;

  /**
   * Whether the operation that threw this error is safe to retry. Defaults to
   * {@link RETRYABLE_BY_CODE}'s entry for `code`; {@link RelayerRequestFailedError}
   * and `VaultBatcherReadFailedError` override it per instance.
   * Prefer {@link isRetryable} over reading this directly, so a new `unknown`
   * caught value doesn't need an `instanceof ZamaError` check first.
   */
  readonly retryable: boolean;

  constructor(
    code: ZamaErrorCode,
    message: string,
    options?: ErrorOptions & { retryable?: boolean },
  ) {
    super(message, options);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = "ZamaError";
    this.code = code;
    this.retryable = options?.retryable ?? RETRYABLE_BY_CODE[code];
  }
}

/**
 * True if `error` is a {@link ZamaError} whose failure is transient and safe to
 * retry (rate-limited, back-pressured, a delegation still propagating or in
 * its per-block cooldown, or a wallet account still resolving).
 * Compiler-guaranteed to stay in sync with the
 * taxonomy: every {@link ZamaError} subclass declares its own retryability via
 * {@link ZamaError.retryable}, so a consumer never has to hardcode a set of
 * retryable codes.
 *
 * @example
 * ```ts
 * try {
 *   await sdk.decryption.decryptValues([{ encryptedValue, contractAddress }]);
 * } catch (e) {
 *   if (isRetryable(e)) {
 *     // back off and retry (see retryAfterSeconds for a suggested delay)
 *   } else {
 *     throw e; // terminal: surface it
 *   }
 * }
 * ```
 */
export function isRetryable(error: unknown): error is ZamaError & { retryable: true } {
  return error instanceof ZamaError && error.retryable;
}

/**
 * The retry delay in seconds suggested by the relayer, RPC provider or HCU limits.
 * `undefined` when the error isn't retryable, or is retryable but carries no
 * suggested delay (e.g. {@link DelegationNotPropagatedError}: retry that
 * with your own backoff).
 */
export function retryAfterSeconds(error: unknown): number | undefined {
  if (!isRetryable(error) || !("retryAfter" in error)) {
    return undefined;
  }
  const retryAfter = (error as ZamaError & { retryAfter?: unknown }).retryAfter;
  return isValidRetryAfterSeconds(retryAfter) ? retryAfter : undefined;
}
