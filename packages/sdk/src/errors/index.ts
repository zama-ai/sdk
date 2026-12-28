export { ZamaError, ZamaErrorCode, isRetryable, retryAfterSeconds } from "./base";
export { matchZamaError, type ErrorForCode } from "./match";
export { SigningRejectedError, SigningFailedError, type SigningErrorMetadata } from "./signing";
export {
  EncryptionFailedError,
  DecryptionFailedError,
  EncryptedValueTypeMismatchError,
  EncryptOffloadUnavailableError,
} from "./encryption";
export {
  TransactionRevertedError,
  TransactionOutcomeUnknownError,
  TransactionReplacedError,
  GlobalHcuRateLimitExceededError,
  HcuCarriedDepthExceededError,
  HcuCallerNotAllowlistedError,
  HcuBlockLimitExceededError,
  HcuTransactionLimitExceededError,
} from "./transaction";
export {
  TransportKeyPairExpiredError,
  InvalidTransportKeyPairError,
  RevokedKmsContextError,
  KeyWrappingError,
  TransportKeyPairChangedError,
  PreparedPermitChainMismatchError,
  PreparedPermitExpiredError,
  UnifiedPermitNotSupportedError,
  InvalidationTimestampTooLowError,
  InvalidationTimestampInFutureError,
  PermitCheckUnavailableError,
} from "./credential";
export { RelayerRequestFailedError, ConfigurationError } from "./relayer";
export { NotEntitledError } from "./entitlement";
export { RpcRateLimitError } from "./rpc";
export { ChainMismatchError } from "./chain";
export {
  SignerRequiredError,
  SignerNotConfiguredError,
  WalletNotConnectedError,
  WalletAccountNotReadyError,
  WalletAccountChangedError,
  requireConfigured,
} from "./signer";
export {
  DelegationSelfNotAllowedError,
  DelegationCooldownError,
  DelegationNotFoundError,
  DelegationExpiredError,
  DelegationExpiryUnchangedError,
  DelegationDelegateEqualsContractError,
  DelegationDelegateCannotBeWildcardError,
  DelegationContractIsSelfError,
  AclPausedError,
  DelegationExpirationTooSoonError,
  DelegationNotPropagatedError,
} from "./delegation";
export {
  InsufficientConfidentialBalanceError,
  InsufficientERC20BalanceError,
  InsufficientAllowanceError,
  BalanceCheckUnavailableError,
  ERC20ReadFailedError,
  type BalanceErrorDetails,
} from "./balance";
export { TokenListReadFailedError } from "./registry";
export {
  UnshieldAlreadyFinalizedError,
  UnwrapNotMinedError,
  type UnshieldAlreadyFinalizedDetails,
} from "./unshield";
export {
  VaultBatcherPausedError,
  VaultBatcherReadFailedError,
  VaultBatchNotDispatchedError,
  VaultJoinUnconfirmedError,
  type VaultBatcherPausedDetails,
  type VaultBatcherReadFailedDetails,
  type VaultBatchNotDispatchedDetails,
  type VaultJoinUnconfirmedDetails,
} from "./vaults";
export { wrapDecryptError, type DecryptErrorContext } from "./decrypt";
export { wrapEncryptError } from "./encrypt";
export { isFatalBatchError } from "./fatal-batch";
