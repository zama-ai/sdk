/**
 * Framework-agnostic TanStack Query building blocks for `@zama-fhe/sdk` —
 * `*QueryOptions` and `*MutationOptions` factories, the {@link zamaQueryKeys}
 * key factory, and the `invalidateAfter*` cache helpers.
 *
 * The hooks in `@zama-fhe/react-sdk` are thin wrappers over these factories.
 * Import from `@zama-fhe/sdk/query` to build your own bindings without a
 * dependency on React.
 *
 * @packageDocumentation
 */

export { filterQueryOptions, hashFn } from "./utils";
export type { StrippedQueryOptionKeys } from "./utils";
export type { QueryFactoryOptions, MutationFactoryOptions } from "./factory-types";
export type { SignerQueryContext } from "./signer-query-context";
export { zamaQueryKeys } from "./query-keys";

export {
  invalidateAfterApproveUnderlying,
  invalidateAfterSetOperator,
  invalidateAfterShield,
  invalidateAfterTransfer,
  invalidateAfterUnwrap,
  invalidateAfterUnshield,
  invalidateAfterUnshieldError,
  invalidateAfterUnshieldSettled,
  invalidateAfterWrap,
  invalidateBalanceQueries,
  invalidateWagmiBalanceQueries,
  invalidateWalletLifecycleQueries,
} from "./invalidation";
export type { QueryClientLike, QueryFilterLike, QueryLike } from "./invalidation";

export {
  tokenMetadataQueryOptions,
  type TokenMetadata,
  type TokenMetadataQueryConfig,
} from "./token-metadata";
export {
  isConfidentialQueryOptions,
  isWrapperQueryOptions,
  type IsConfidentialQueryConfig,
} from "./is-confidential";
export { totalSupplyQueryOptions, type TotalSupplyQueryConfig } from "./total-supply";
export {
  wrapperDiscoveryQueryOptions,
  type WrapperDiscoveryQueryConfig,
} from "./wrapper-discovery";
export {
  underlyingAllowanceQueryOptions,
  type UnderlyingAllowanceQueryConfig,
} from "./underlying-allowance";
export { pendingUnshieldQueryOptions, type PendingUnshieldQueryConfig } from "./pending-unshield";
export {
  confidentialIsOperatorQueryOptions,
  type ConfidentialIsOperatorQueryConfig,
} from "./confidential-is-operator";
export {
  confidentialBalanceQueryOptions,
  type ConfidentialBalanceQueryConfig,
} from "./confidential-balance";
export {
  confidentialBalancesQueryOptions,
  type ConfidentialBalancesQueryConfig,
} from "./confidential-balances";
export {
  tokenPairsQueryOptions,
  tokenPairsLengthQueryOptions,
  tokenPairsSliceQueryOptions,
  tokenPairQueryOptions,
  confidentialTokenAddressQueryOptions,
  tokenAddressQueryOptions,
  isConfidentialTokenValidQueryOptions,
  type WrappersRegistryQueryConfig,
  type ConfidentialTokenAddressQueryConfig,
  type TokenAddressQueryConfig,
  type TokenPairsSliceQueryConfig,
  type TokenPairQueryConfig,
  type IsConfidentialTokenValidQueryConfig,
  listPairsQueryOptions,
  type ListPairsQueryConfig,
} from "./wrappers-registry";

export { shieldMutationOptions, type ShieldParams } from "./shield";
export { confidentialTransferMutationOptions, type ConfidentialTransferParams } from "./transfer";
export {
  confidentialTransferAndCallMutationOptions,
  type ConfidentialTransferAndCallParams,
} from "./transfer-and-call";
export {
  confidentialTransferFromMutationOptions,
  type ConfidentialTransferFromParams,
} from "./transfer-from";
export {
  confidentialTransferFromAndCallMutationOptions,
  type ConfidentialTransferFromAndCallParams,
} from "./transfer-from-and-call";
export {
  confidentialSetOperatorMutationOptions,
  type ConfidentialSetOperatorParams,
} from "./set-operator";
export {
  approveUnderlyingMutationOptions,
  type ApproveUnderlyingParams,
} from "./approve-underlying";
export { unshieldMutationOptions, type UnshieldParams } from "./unshield";
export { unshieldAllMutationOptions, type UnshieldAllParams } from "./unshield-all";
export { resumeUnshieldMutationOptions, type ResumeUnshieldParams } from "./resume-unshield";
export { unwrapMutationOptions, type UnwrapParams } from "./unwrap";
export { wrapMutationOptions, type WrapParams } from "./wrap";
export { unwrapAllMutationOptions } from "./unwrap-all";
export { finalizeUnwrapMutationOptions, type FinalizeUnwrapParams } from "./finalize-unwrap";
export { encryptMutationOptions } from "./encrypt";
export {
  delegatedDecryptValuesMutationOptions,
  type DelegatedDecryptValuesMutationParams,
} from "./delegated-decrypt";
export {
  decryptPublicValuesMutationOptions,
  decryptPublicValuesWithProofMutationOptions,
} from "./public-decrypt";
export { grantPermitMutationOptions } from "./grant-permit";
export { preparePermitMutationOptions } from "./prepare-permit";
export { batchPreparePermitsMutationOptions } from "./batch-prepare-permits";
export { registerPermitMutationOptions, type RegisterPermitParams } from "./register-permit";
export { batchRegisterPermitsMutationOptions } from "./batch-register-permits";
export type {
  PreparedPermit,
  PreparedPermitBase,
  PreparedPermitV1,
  PreparedPermitV2,
  PreparePermitRequest,
  SerializedPermitEip712,
  SignedPreparedPermit,
} from "../credentials/types";
export type { ChecksummedAddress } from "../schemas/primitives";
export { hasPermitQueryOptions, type HasPermitQueryConfig } from "./has-permit";
export { revokePermitsMutationOptions } from "./revoke-permits";
export { clearCredentialsMutationOptions } from "./clear-credentials";
export {
  delegateDecryptionMutationOptions,
  type DelegateDecryptionParams,
} from "./delegate-decryption";
export {
  decryptValuesQueryOptions,
  type DecryptResult,
  type EncryptedInput as DecryptInput,
} from "./user-decrypt";
export { decryptBalanceAsMutationOptions, type DecryptBalanceAsParams } from "./decrypt-balance-as";
export {
  batchDecryptBalancesAsMutationOptions,
  type BatchDecryptBalancesAsParams,
} from "./batch-decrypt-balances-as";
export { revokeDelegationMutationOptions, type RevokeDelegationParams } from "./revoke-delegation";
export {
  invalidateDecryptionSignaturesMutationOptions,
  type InvalidateDecryptionSignaturesParams,
} from "./invalidate-decryption-signatures";
export {
  delegationStatusQueryOptions,
  type DelegationStatus,
  type DelegationStatusQueryConfig,
} from "./delegation-status";
export type { RawLog } from "../events/onchain-events";
export type {
  ConfidentialTransferEvent,
  WrapEvent,
  UnwrapRequestedEvent,
  UnwrapFinalizedEvent,
} from "../events/onchain-events";
export type { OnChainEvent } from "../events/onchain-events";
export type {
  ClearValue,
  ClearValueOf,
  ClearValueTypeMap,
  DecryptTypeOptions,
  EncryptParams,
  EncryptResult,
  EncryptedValue,
  FheTypeName,
} from "../relayer/types";
export type { EncryptInput, EIP712TypedData } from "../relayer/types";
// Decrypt parameter/result types — aligned with the canonical Zama glossary (see main entry).
export type { DecryptPublicValuesWithProofResult } from "../relayer/types";
export type { BatchBalancesResult, BatchDecryptAsOptions } from "../token/token";
export type { Token } from "../token/token";
export type { WrappedToken } from "../token/wrapped-token";
export type { ZamaSDK, ZamaSDKOptions } from "../zama-sdk";
export type { ZamaConfig } from "../config";
export {
  WILDCARD_PERMIT,
  type SerializedTransportKeyPair,
  type WildcardPermit,
} from "../credentials";
export type {
  GenericSigner,
  GenericProvider,
  GenericStorage,
  GenericLogger,
  ApprovalStrategy,
  ShieldCallbacks,
  WalletAccount,
  WalletAccountChange,
  WalletAccountListener,
  WalletAccountStore,
  ContractAbi,
  WriteFunctionName,
  WriteContractArgs,
  WriteContractConfig,
  TransactionReceipt,
  TransactionResult,
  ShieldOptions,
  ShieldPath,
  TransferCallbacks,
  TransferOptions,
  UnshieldCallbacks,
  UnshieldOptions,
  WrapOptions,
  UnwrapResult,
} from "../types";
export type { FheChain, FheChainAuth } from "../chains/types";
export type {
  FhevmRelayerOptions,
  FhevmRuntimeConfig,
  RelayerRequestOptions,
} from "../relayer/types";
export type { FhevmClient, RelayerSDK } from "../relayer/types";
export type {
  ReadFunctionName,
  ReadContractArgs,
  ReadContractConfig,
  MulticallReturnType,
  ReadContractReturnType,
} from "../types";
export type { ZamaError, ZamaErrorCode } from "../errors";
export type {
  WrappersRegistry,
  WrappersRegistryConfig,
  ListPairsOptions,
} from "../wrappers-registry";
export type { PaginatedResult, TokenWrapperPair, TokenWrapperPairWithMetadata } from "../contracts";
export type { Permits, Delegations, Decryption, Offline } from "../namespaces";
export type {
  ApproveUnderlyingRequest,
  ConfidentialTransferFromRequest,
  ConfidentialTransferRequest,
  DelegateDecryptionRequest,
  FinalizeUnwrapRequest,
  PrepareFees,
  PrepareOptions,
  PrepareTransactionRequest,
  PreparedFor,
  PreparedTransaction,
  RevokeDelegationRequest,
  SetOperatorRequest,
  TransactionKind,
  TransferAndCallRequest,
  UnwrapAllRequest,
  UnwrapRequest,
  WrapRequest,
} from "../types";
export type {
  DelegatedDecryptOptions,
  BatchDecryptResult,
  BatchDecryptItem,
} from "../services/decryption-service";
export { ZamaSDKEvents } from "../events/sdk-events";
export type {
  SetOperatorSubmittedEvent,
  ApproveUnderlyingSubmittedEvent,
  BaseEvent,
  DecryptEndEvent,
  DecryptErrorEvent,
  DecryptStartEvent,
  EncryptEndEvent,
  EncryptErrorEvent,
  EncryptStartEvent,
  FinalizeUnwrapSubmittedEvent,
  PermitErrorEvent,
  PermitOperation,
  ShieldSubmittedEvent,
  TransactionErrorEvent,
  TransactionOperation,
  TransferFromSubmittedEvent,
  TransferSubmittedEvent,
  UnshieldPhase1SubmittedEvent,
  UnshieldPhase2StartedEvent,
  UnshieldPhase2SubmittedEvent,
  UnwrapSubmittedEvent,
  WrapSubmittedEvent,
  ZamaSDKEvent,
  ZamaSDKEventListener,
  DelegationSubmittedEvent,
  RevokeDelegationSubmittedEvent,
  InvalidateDecryptionSignaturesSubmittedEvent,
} from "../events/sdk-events";
