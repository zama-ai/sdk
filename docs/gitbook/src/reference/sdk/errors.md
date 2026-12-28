---
title: Error types
description: All SDK error classes, codes, and the matchZamaError utility.
---

# Error types

All SDK errors extend `ZamaError` and carry a `.code` string you can match on. Catch them with `instanceof` or use `matchZamaError` for exhaustive handling.

## Import

```ts
import {
  ZamaError,
  matchZamaError,
  SigningRejectedError,
  SigningFailedError,
  EncryptionFailedError,
  EncryptOffloadUnavailableError,
  DecryptionFailedError,
  EncryptedValueTypeMismatchError,
  TransactionRevertedError,
  TransactionOutcomeUnknownError,
  TransactionReplacedError,
  GlobalHcuRateLimitExceededError,
  HcuCarriedDepthExceededError,
  HcuCallerNotAllowlistedError,
  HcuBlockLimitExceededError,
  HcuTransactionLimitExceededError,
  UnshieldAlreadyFinalizedError,
  UnwrapNotMinedError,
  VaultBatcherPausedError,
  VaultBatcherReadFailedError,
  VaultBatchNotDispatchedError,
  VaultJoinUnconfirmedError,
  InvalidTransportKeyPairError,
  TransportKeyPairExpiredError,
  RevokedKmsContextError,
  KeyWrappingError,
  TransportKeyPairChangedError,
  PreparedPermitChainMismatchError,
  PreparedPermitExpiredError,
  UnifiedPermitNotSupportedError,
  PermitCheckUnavailableError,
  RelayerRequestFailedError,
  NotEntitledError,
  RpcRateLimitError,
  ConfigurationError,
  InsufficientConfidentialBalanceError,
  InsufficientERC20BalanceError,
  InsufficientAllowanceError,
  BalanceCheckUnavailableError,
  ERC20ReadFailedError,
  TokenListReadFailedError,
  DelegationSelfNotAllowedError,
  DelegationDelegateEqualsContractError,
  DelegationDelegateCannotBeWildcardError,
  DelegationExpiryUnchangedError,
  DelegationNotFoundError,
  DelegationExpiredError,
  DelegationCooldownError,
  DelegationContractIsSelfError,
  DelegationExpirationTooSoonError,
  DelegationNotPropagatedError,
  SignerRequiredError,
  SignerNotConfiguredError,
  WalletNotConnectedError,
  WalletAccountNotReadyError,
  WalletAccountChangedError,
  ChainMismatchError,
  AclPausedError,
} from "@zama-fhe/sdk";
```

## matchZamaError

Pattern-match on error codes instead of chaining `instanceof` checks. Returns the handler's return value, or `undefined` if the error is not a `ZamaError` and no `_` wildcard is provided.

```ts
import { matchZamaError } from "@zama-fhe/sdk";

const message = matchZamaError(error, {
  SIGNING_REJECTED: () => "Please approve the transaction in your wallet",
  ENCRYPTION_FAILED: () => "Encryption failed. Try again.",
  TRANSACTION_REVERTED: (e) => `Transaction failed: ${e.message}`,
  RELAYER_REQUEST_FAILED: (e) => `Relayer request failed: ${e.message}`,
  INSUFFICIENT_CONFIDENTIAL_BALANCE: (e) => `Need ${e.requested}, have ${e.available}`,
  INSUFFICIENT_ERC20_BALANCE: (e) => `Need ${e.requested}, have ${e.available}`,
  BALANCE_CHECK_UNAVAILABLE: () => "Sign to verify your balance first",
  ERC20_READ_FAILED: () => "Could not read token balance -- check your connection",
  _: (e) => `Unexpected error: ${e}`,
});
```

| Parameter  | Type                                                                           | Description                             |
| ---------- | ------------------------------------------------------------------------------ | --------------------------------------- |
| `error`    | `unknown`                                                                      | The caught error                        |
| `handlers` | `{ [K in ErrorCode]?: (e: ErrorForCode[K]) => T } & { _?: (e: unknown) => T }` | Map of error codes to handler functions |

The `_` wildcard catches any `ZamaError` not explicitly handled. Each handler receives the error class for its code, so subclass fields like `InsufficientConfidentialBalanceError.available` or `RelayerRequestFailedError.statusCode` are available without a cast.

## Retryability

Every `ZamaError` declares whether it's safe to retry via a `readonly retryable: boolean` field. It usually follows the error code, though `RelayerRequestFailedError` sets it per instance from the HTTP status, and `VaultBatcherReadFailedError` from its cause. Use `isRetryable()` and `retryAfterSeconds()` instead of hardcoding a set of retryable codes yourself: they stay correct as the error taxonomy grows.

```ts
import { isRetryable, retryAfterSeconds } from "@zama-fhe/sdk";

try {
  await token.confidentialTransfer(to, amount);
} catch (error) {
  if (!isRetryable(error)) {
    throw error; // terminal: don't retry
  }
  const delaySeconds = retryAfterSeconds(error) ?? 2; // backoff when the server gives no hint
  // ... wait, then retry
}
```

| Function            | Signature                                                      | Description                                                                                                                                                 |
| ------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isRetryable`       | `(error: unknown) => error is ZamaError & { retryable: true }` | `true` only for a `ZamaError` instance whose `.retryable` is `true`; `false` for anything else, including non-SDK errors.                                   |
| `retryAfterSeconds` | `(error: unknown) => number \| undefined`                      | Reads the error's own `retryAfter` field when the error is retryable and carries one. For retryable errors without a suggested delay, use your own backoff. |

These errors can be retried with backoff: `RpcRateLimitError`, `RelayerRequestFailedError` (only on an HTTP 429 or an `@fhevm/sdk` relayer timeout), `DelegationNotPropagatedError`, `DelegationCooldownError`, `WalletAccountNotReadyError`, `GlobalHcuRateLimitExceededError`, `HcuCarriedDepthExceededError`, `HcuBlockLimitExceededError`, and `UnwrapNotMinedError`. `VaultBatcherReadFailedError` is retryable for some instances: see [VaultBatcherReadFailedError](#vaultbatcherreadfailederror). See [Retry transient failures](../../guides/handle-errors.md#8-retry-transient-failures) for the full guide, including React Query integration.

## Error summary

| Error class                               | Code                                     | Description                                                                                                                               |
| ----------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `SigningRejectedError`                    | `SIGNING_REJECTED`                       | User rejected a wallet signature or transaction                                                                                           |
| `SigningFailedError`                      | `SIGNING_FAILED`                         | Wallet signature failed (connectivity, firmware)                                                                                          |
| `EncryptionFailedError`                   | `ENCRYPTION_FAILED`                      | FHE encryption failed in the WASM runtime                                                                                                 |
| `EncryptOffloadUnavailableError`          | `ENCRYPT_OFFLOAD_UNAVAILABLE`            | `offloadEncrypt: true` required the encrypt worker, which is unavailable                                                                  |
| `DecryptionFailedError`                   | `DECRYPTION_FAILED`                      | FHE decryption failed                                                                                                                     |
| `EncryptedValueTypeMismatchError`         | `ENCRYPTED_VALUE_TYPE_MISMATCH`          | An encrypted value is not of the FHE `type` the decrypt call stated; nothing was decrypted                                                |
| `TransactionRevertedError`                | `TRANSACTION_REVERTED`                   | On-chain transaction reverted (includes failed ERC-20 approvals during shield)                                                            |
| `TransactionOutcomeUnknownError`          | `TRANSACTION_OUTCOME_UNKNOWN`            | The transaction was sent, but its receipt could not be read. It may have been mined. Carries `txHash`                                     |
| `TransactionReplacedError`                | `TRANSACTION_REPLACED`                   | The sender cancelled the transaction or replaced it with a different one, so it never ran. Carries `txHash` and `reason`                  |
| `GlobalHcuRateLimitExceededError`         | `GLOBAL_HCU_RATE_LIMIT_EXCEEDED`         | The global FHE compute budget needs time to recover (retryable)                                                                           |
| `HcuCarriedDepthExceededError`            | `HCU_CARRIED_DEPTH_EXCEEDED`             | An encrypted value depends on too much unfinished FHE compute (HCU) from earlier transactions (retryable)                                 |
| `HcuCallerNotAllowlistedError`            | `HCU_CALLER_NOT_ALLOWLISTED`             | The contract is not on the protocol's active FHE compute allowlist                                                                        |
| `HcuBlockLimitExceededError`              | `HCU_BLOCK_LIMIT_EXCEEDED`               | Gas estimation found too little FHE compute (HCU) left in the block; retry in the next block (retryable)                                  |
| `HcuTransactionLimitExceededError`        | `HCU_TRANSACTION_LIMIT_EXCEEDED`         | The transaction needs more FHE compute (HCU), in total or in one sequential chain, than one transaction may use                           |
| `UnshieldAlreadyFinalizedError`           | `UNSHIELD_ALREADY_FINALIZED`             | The unwrap request was already finalized (by another tab or account, or by an earlier attempt): funds delivered, nothing left to finalize |
| `InvalidationTimestampTooLowError`        | `INVALIDATION_TIMESTAMP_TOO_LOW`         | Invalidation cutoff was not strictly later than the account's current one                                                                 |
| `InvalidationTimestampInFutureError`      | `INVALIDATION_TIMESTAMP_IN_FUTURE`       | Invalidation cutoff was in the future                                                                                                     |
| `UnwrapNotMinedError`                     | `UNWRAP_NOT_MINED`                       | The unwrap behind a resumed unshield is not mined yet; its entry is kept (retryable)                                                      |
| `VaultBatcherPausedError`                 | `VAULT_BATCHER_PAUSED`                   | Every batcher of the chosen vault is paused or closed, so the join would revert                                                           |
| `VaultBatcherReadFailedError`             | `VAULT_BATCHER_READ_FAILED`              | A batcher of a vault could not be read, so the SDK cannot tell which batch a join reaches                                                 |
| `VaultBatchNotDispatchedError`            | `VAULT_BATCH_NOT_DISPATCHED`             | A vault batch cannot be finalized because it is not dispatched: it is still pending, or it was already finalized or canceled              |
| `VaultJoinUnconfirmedError`               | `VAULT_JOIN_UNCONFIRMED`                 | A vault join was mined, but its receipt has no matching `Joined` event for at least one leg                                               |
| `InvalidTransportKeyPairError`            | `INVALID_KEYPAIR`                        | Relayer rejected transport key pair (stale or malformed)                                                                                  |
| `TransportKeyPairExpiredError`            | `KEYPAIR_EXPIRED`                        | Transport key pair expired; user must re-sign                                                                                             |
| `RevokedKmsContextError`                  | `REVOKED_KMS_CONTEXT`                    | Permit's KMS context is no longer current; the automatic recovery could not restore a usable permit                                       |
| `KeyWrappingError`                        | `KEY_WRAPPING_FAILED`                    | At-rest encryption or decryption of the transport private key failed (`transportKeyPairDerivationSecret`)                                 |
| `TransportKeyPairChangedError`            | `TRANSPORT_KEY_PAIR_CHANGED`             | Transport key pair changed between `preparePermit` and `registerPermit`                                                                   |
| `PreparedPermitChainMismatchError`        | `PREPARED_PERMIT_CHAIN_MISMATCH`         | The chain embedded in `prepared.eip712` doesn't match the chain `registerPermit` is running against                                       |
| `PreparedPermitExpiredError`              | `PREPARED_PERMIT_EXPIRED`                | A prepared permit's validity window elapsed before its signature was registered                                                           |
| `UnifiedPermitNotSupportedError`          | `UNIFIED_PERMIT_NOT_SUPPORTED`           | A V2 (unified) permit can't be signed: the chain isn't on protocol v0.14+                                                                 |
| `PermitCheckUnavailableError`             | `PERMIT_CHECK_UNAVAILABLE`               | The FHE backend could not check the stored permits; nothing was signed or removed                                                         |
| `RelayerRequestFailedError`               | `RELAYER_REQUEST_FAILED`                 | Relayer HTTP request failed                                                                                                               |
| `NotEntitledError`                        | `NOT_ENTITLED`                           | Direct signer lacks ACL permission to decrypt this encrypted value (don't retry; delegated path → `DelegationNotPropagatedError`)         |
| `RpcRateLimitError`                       | `RPC_RATE_LIMITED`                       | Consumer's RPC provider rate-limited an on-chain read (HTTP 429 / -32005; retry)                                                          |
| `ConfigurationError`                      | `CONFIGURATION`                          | Invalid SDK configuration or FHE runtime failed to initialize                                                                             |
| `InsufficientConfidentialBalanceError`    | `INSUFFICIENT_CONFIDENTIAL_BALANCE`      | Confidential balance too low for transfer or unshield                                                                                     |
| `InsufficientERC20BalanceError`           | `INSUFFICIENT_ERC20_BALANCE`             | ERC-20 balance too low for shield                                                                                                         |
| `InsufficientAllowanceError`              | `INSUFFICIENT_ALLOWANCE`                 | ERC-20 allowance too low for a manual `wrap` (approve first)                                                                              |
| `BalanceCheckUnavailableError`            | `BALANCE_CHECK_UNAVAILABLE`              | Balance validation impossible (no stored permits)                                                                                         |
| `ERC20ReadFailedError`                    | `ERC20_READ_FAILED`                      | Public ERC-20 read failed (network or contract error)                                                                                     |
| `TokenListReadFailedError`                | `TOKEN_LIST_READ_FAILED`                 | The chain's token list could not be fetched or is not a token list                                                                        |
| `DelegationSelfNotAllowedError`           | `DELEGATION_SELF_NOT_ALLOWED`            | Delegate equals connected wallet                                                                                                          |
| `DelegationDelegateEqualsContractError`   | `DELEGATION_DELEGATE_EQUALS_CONTRACT`    | Delegate equals contract address                                                                                                          |
| `DelegationDelegateCannotBeWildcardError` | `DELEGATION_DELEGATE_CANNOT_BE_WILDCARD` | Delegate address is the wildcard address                                                                                                  |
| `DelegationExpiryUnchangedError`          | `DELEGATION_EXPIRY_UNCHANGED`            | New expiry matches the current value                                                                                                      |
| `DelegationNotFoundError`                 | `DELEGATION_NOT_FOUND`                   | No active delegation exists                                                                                                               |
| `DelegationExpiredError`                  | `DELEGATION_EXPIRED`                     | Delegation has expired                                                                                                                    |
| `DelegationCooldownError`                 | `DELEGATION_COOLDOWN`                    | Same-block delegate/revoke not allowed                                                                                                    |
| `DelegationContractIsSelfError`           | `DELEGATION_CONTRACT_IS_SELF`            | Contract address equals caller                                                                                                            |
| `DelegationExpirationTooSoonError`        | `DELEGATION_EXPIRATION_TOO_SOON`         | Expiration date less than 1 hour in the future                                                                                            |
| `DelegationNotPropagatedError`            | `DELEGATION_NOT_PROPAGATED`              | Delegated decrypt failed transiently (gateway not synced yet, or delegator ACL read stale); retry                                         |
| `SignerNotConfiguredError`                | `SIGNER_NOT_CONFIGURED`                  | SDK operation needs a signer but none is configured                                                                                       |
| `WalletNotConnectedError`                 | `WALLET_NOT_CONNECTED`                   | Signer exists but has no connected wallet account                                                                                         |
| `WalletAccountNotReadyError`              | `WALLET_ACCOUNT_NOT_READY`               | Async signer adapter has not resolved its account yet                                                                                     |
| `WalletAccountChangedError`               | `WALLET_ACCOUNT_CHANGED`                 | The wallet switched accounts during a write, a decrypt or a permit grant; the SDK stopped before acting for the new account               |
| `ChainMismatchError`                      | `CHAIN_MISMATCH`                         | Signer and provider are on different chains, or the signer is not on the vault group's or batch's `chainId`                               |
| `AclPausedError`                          | `ACL_PAUSED`                             | ACL contract is paused                                                                                                                    |

## Error details

### SignerNotConfiguredError

**Code:** `SIGNER_NOT_CONFIGURED`

Thrown when a write, sign, or decrypt operation is called on an SDK instance configured without a signer. The error carries the `operation` name that was attempted.

```ts
import { SignerNotConfiguredError } from "@zama-fhe/sdk";

try {
  await wrappedToken.shield(1000n);
} catch (error) {
  if (error instanceof SignerNotConfiguredError) {
    showConfigurationError("Configure a signer to perform this action");
  }
}
```

**How to handle:** Reconfigure the SDK with a signer.

### WalletNotConnectedError

**Code:** `WALLET_NOT_CONNECTED`

Thrown when a signer adapter is configured but does not currently have a connected wallet account.

**How to handle:** Prompt the user to connect or unlock their wallet.

### WalletAccountNotReadyError

**Code:** `WALLET_ACCOUNT_NOT_READY`

Thrown when an async signer adapter has not resolved its wallet account yet. The error carries the `operation` name that was attempted.

**How to handle:** Retry once the account resolves. The error is retryable, so `isRetryable(error)` is `true`.

### WalletAccountChangedError

**Code:** `WALLET_ACCOUNT_CHANGED`

Thrown when the wallet switches to another account while an operation runs for the previous one:

- **Write:** the SDK does not send the next transaction. Transactions it already sent in the same call, such as an approval, stay on chain. A switch during the balance check before a write reports `operation` as `decryptValues` or `grantPermit`, or as `batchBalancesOf` for a vault join. A chain switch throws [`ChainMismatchError`](#chainmismatcherror) instead.
- **Decrypt, direct or delegated:** the SDK stops before it signs or loads a permit, and returns no value. `Token.balanceOf`, `Token.batchBalancesOf`, and query refetches for the previous account (`useDecryptValues`, `useConfidentialBalance`, `useConfidentialBalances`) stop before they decrypt or read a cached value.
- **Permit grant:** the SDK stops before the next signature prompt. Permits it already signed stay stored.

The error carries `operation`, `expectedAddress` (the account the operation started for) and `actualAddress` (the wallet's account when the SDK checked it again). On a decrypt, `operation` names the step that caught the switch: `decryptValues`, `batchBalancesOf`, `grantPermit` or `grantDelegationPermit`.

```ts
matchZamaError(error, {
  WALLET_ACCOUNT_CHANGED: (e) => showError(`Switch back to ${e.expectedAddress} and retry.`),
});
```

**How to handle:** Ask the user to switch back to `expectedAddress`, or start the operation again from the new account.

### ChainMismatchError

**Code:** `CHAIN_MISMATCH`

Thrown when the signer and provider resolve to different chains during an operation, or when a vault action is sent while the signer is not on the chain of the vault group or batch it acts on. It is also thrown when the wallet switches chains during a write, after the SDK's checks ran; `providerChainId` and `targetChainId` are then both the chain the checks ran on. The error carries `operation`, `signerChainId`, `providerChainId`, and `targetChainId` (the group's or batch's chain, or `undefined`).

```ts
matchZamaError(error, {
  CHAIN_MISMATCH: () => showError("Wallet is on the wrong network. Switch and retry."),
});
```

**How to handle:** Prompt the user to switch their wallet to the chain the operation targets, then retry.

### SigningRejectedError

**Code:** `SIGNING_REJECTED`

Thrown when the user clicks "Reject" in their wallet popup, either on an EIP-712 signature request (transport key pair generation or session signing) or on a transaction such as `shield` or `confidentialTransfer`. The error carries `operation` (the SDK operation that was signing, e.g. `"grantPermit"` for a signature or `"transfer"` for a transaction), and, when the wallet/provider's raw error exposes them, `rpcCode` and `walletErrorName`.

```ts
try {
  await token.balanceOf(address);
} catch (error) {
  if (error instanceof SigningRejectedError) {
    showPrompt("Approve the signature to decrypt your balance");
  }
}
```

**How to handle:** Re-prompt the user. The operation can be retried immediately.

### SigningFailedError

**Code:** `SIGNING_FAILED`

The wallet attempted to sign but failed for a reason other than user rejection, such as network issues, hardware wallet firmware problems, or RPC timeouts. Like `SigningRejectedError`, it carries `operation`, and, when recoverable from the wallet/provider's raw error, `rpcCode` (its JSON-RPC / EIP-1193 numeric error code) and `walletErrorName` (the error class name the wallet/provider library threw, e.g. viem's `InvalidParamsRpcError`). Use them for grouping and alerting on structured fields instead of parsing `message`. `grantPermit`, `grantDelegationPermit`, and `registerPermit` failures also emit a `ZamaSDKEvents.PermitError` event carrying the same error before throwing; see [`onEvent`](ZamaSDK.md#onevent).

```ts
matchZamaError(error, { SIGNING_FAILED: (e) => console.error("Wallet signing error:", e.message) });
```

**How to handle:** Check wallet connectivity and firmware version. Retry after the underlying issue is resolved.

### EncryptionFailedError

**Code:** `ENCRYPTION_FAILED`

FHE encryption failed inside the WASM runtime. Usually caused by missing WASM support or restrictive CSP headers.

```ts
matchZamaError(error, {
  ENCRYPTION_FAILED: () => showError("Encryption failed. Check browser compatibility."),
});
```

**How to handle:** Verify your Content Security Policy includes `wasm-unsafe-eval`. Check that the browser supports WebAssembly.

### EncryptOffloadUnavailableError

**Code:** `ENCRYPT_OFFLOAD_UNAVAILABLE`

Thrown only under [`web({ offloadEncrypt: true })`](./RelayerWeb.md#offloadencrypt): encryption was required to run in a Web Worker, but the worker could not spawn, missed a lifecycle deadline, or crashed. The strict mode rejects rather than finishing the work on the main thread. The `.cause` carries the underlying failure.

```ts
matchZamaError(error, {
  ENCRYPT_OFFLOAD_UNAVAILABLE: (e) => showError(`Encryption offload unavailable: ${e.message}`),
});
```

**How to handle:** Fix the deployment, not the call: see the [CSP requirement](./RelayerWeb.md#csp-requirement) and [`offloadWorker`](./RelayerWeb.md#offloadworker) for the usual causes. Switch to `offloadEncrypt: "auto"` to fall back to main-thread encryption instead.

### DecryptionFailedError

**Code:** `DECRYPTION_FAILED`

FHE decryption failed. Can occur after an interrupted unshield or when the transport key pair state is corrupted.

```ts
matchZamaError(error, { DECRYPTION_FAILED: () => showError("Decryption failed. Try refreshing.") });
```

**How to handle:** If this happens after a page reload during unshield, use `getPendingUnshield()` and `resumeUnshield()` to recover. Otherwise, calling `sdk.permits.clear()` and retrying forces a fresh transport key pair.

### EncryptedValueTypeMismatchError

**Code:** `ENCRYPTED_VALUE_TYPE_MISMATCH`

A decrypt call stated a `type` (see [Expected FHE type](ZamaSDK.md#expected-fhe-type)), and an encrypted value is of another FHE type, or its type is unknown. The SDK throws it before any cache read or relayer call. In `delegatedBatchDecryptValues`, `Token.batchBalancesOf` and `Token.batchDecryptBalancesAs`, it fails only that entry. Not retryable: an encrypted value's type never changes.

The error carries `encryptedValue`, `expected`, and `actual` (`undefined` when the type is unknown).

```ts
matchZamaError(error, {
  ENCRYPTED_VALUE_TYPE_MISMATCH: (e) =>
    reportBug(`${e.encryptedValue} is ${e.actual}, not ${e.expected}`),
});
```

**How to handle:** Check that the encrypted value comes from the contract field you expect, and pass the type declared for that field in Solidity.

### TransactionRevertedError

**Code:** `TRANSACTION_REVERTED`

An on-chain transaction reverted, either before submission or in the block it was mined in. The error `.message` includes the revert reason when available; a receipt reports no reason, only the transaction hash.

With a smart-account (ERC-4337) wallet, it is also thrown when the account's user operation failed, even though the bundle transaction that carried it succeeded.

```ts
matchZamaError(error, {
  TRANSACTION_REVERTED: (e) => showError(`Transaction reverted: ${e.message}`),
});
```

A failure after the transaction was sent, such as an RPC error or a timeout while waiting for the receipt, throws `TransactionOutcomeUnknownError` instead.

A transaction that the sender cancelled or replaced throws `TransactionReplacedError` instead.

A transaction the user rejects in the wallet throws [`SigningRejectedError`](#signingrejectederror) instead.

**How to handle:** Inspect the revert reason. Common causes: insufficient balance or an expired operator approval. Finalizing an already-finalized unwrap through `unshield()`, `unshieldAll()`, `resumeUnshield()` or `finalizeUnwrap()` throws the more specific `UnshieldAlreadyFinalizedError` instead. `finalizeUnwrap()` still throws the finalize's own error, usually `TransactionRevertedError`, when it cannot confirm the id belongs to this wrapper: an id from another wrapper, or a failed ACL read. When the provider identifies an FHE compute limit before broadcast, the SDK throws `GlobalHcuRateLimitExceededError`, `HcuCarriedDepthExceededError`, `HcuCallerNotAllowlistedError`, `HcuBlockLimitExceededError`, or `HcuTransactionLimitExceededError`.

### InvalidationTimestampTooLowError

**Code:** `INVALIDATION_TIMESTAMP_TOO_LOW`

Thrown by `invalidateDecryptionSignatures()` when the requested cutoff is not strictly later than the account's current invalidation cutoff. The ACL only ever moves the cutoff forward, so re-sending the same timestamp (or an older one) reverts.

```ts
matchZamaError(error, {
  INVALIDATION_TIMESTAMP_TOO_LOW: () =>
    toast("Signatures are already invalidated up to that point."),
});
```

**How to handle:** Pass a later timestamp, or omit it entirely to use the current block timestamp. Do not retry with the same value.

### InvalidationTimestampInFutureError

**Code:** `INVALIDATION_TIMESTAMP_IN_FUTURE`

Thrown by `invalidateDecryptionSignatures()` when the requested cutoff lies in the future. The ACL refuses to invalidate signatures that have not been produced yet.

```ts
matchZamaError(error, {
  INVALIDATION_TIMESTAMP_IN_FUTURE: () => toast("Pick a time no later than now."),
});
```

**How to handle:** Pass a timestamp no later than now, or omit it to let the chain resolve the cutoff from the current block timestamp, which also sidesteps client clock skew.

### TransactionOutcomeUnknownError

**Code:** `TRANSACTION_OUTCOME_UNKNOWN`

The transaction was sent, but the SDK could not read its receipt: for example, the RPC rate-limited or dropped the request, or the wait timed out. The transaction may still be pending, or it may have been mined and succeeded. The error carries `txHash`, and `cause` holds the underlying error.

```ts
matchZamaError(error, { TRANSACTION_OUTCOME_UNKNOWN: (e) => markPending(e.txHash) });
```

**How to handle:** Do not send the operation again until you know the outcome: a retry can move funds twice. Look up `txHash` on the chain or a block explorer. If it was mined, read its `status`. If it was never mined, check the account's pending nonce before you send again. In a flow with two transactions, such as `shield()` through `approve` and `wrap`, `txHash` is the transaction that failed.

### TransactionReplacedError

**Code:** `TRANSACTION_REPLACED`

Thrown by `ViemProvider` and `WagmiProvider` when the sender cancelled the transaction, or replaced it with a different one at the same nonce, usually from the wallet. The original call never ran. `reason` is `"cancelled"` when the replacement is an empty transfer to the sender's own address, the usual way wallets cancel, and `"replaced"` otherwise. The error carries `txHash`, the hash that never ran. A speed-up that keeps the recipient, value and calldata is not a replacement: it succeeds with the new receipt.

```ts
matchZamaError(error, { TRANSACTION_REPLACED: () => showNotice("Transaction cancelled.") });
```

**How to handle:** Treat it like a rejected signature: the user chose to stop the operation. Nothing was sent to the contract, so send the operation again only if the user asks. An unwrap that `unshield` or `unshieldAll` was waiting for leaves no pending entry.

### GlobalHcuRateLimitExceededError

**Code:** `GLOBAL_HCU_RATE_LIMIT_EXCEEDED`

The shared FHE compute budget recovers over time. If the provider returns the full revert data, `retryAfterSeconds(error)` gives the estimated wait in seconds for the operation that failed. Otherwise, use your own backoff.

**How to handle:** Wait, then simulate the whole transaction again. Other transactions can use the freed capacity, and a later operation in your transaction may need more.

If the transaction reverts after broadcast, the failed receipt alone gives no reason. The SDK reports `TransactionRevertedError` without a retry hint.

### HcuCarriedDepthExceededError

**Code:** `HCU_CARRIED_DEPTH_EXCEEDED`

Each operation on an encrypted value, such as a balance, waits for the earlier ones to be computed. The protocol limits how much unfinished computation one value can depend on across transactions, called its carried depth. A value in this transaction is over the limit. The error does not say which one: in a transfer, it can be the recipient's balance.

```ts
matchZamaError(error, {
  HCU_CARRIED_DEPTH_EXCEEDED: (e) => {
    const seconds = retryAfterSeconds(e);
    const when = seconds ? `in about ${seconds} seconds` : "shortly";
    showError(
      `This action depends on earlier transactions that may still be processing. Try again ${when}.`,
    );
  },
});
```

**How to handle:** Wait, then simulate the whole transaction again. If the provider returns the full revert data, `retryAfterSeconds(error)` gives the estimated wait in seconds. Otherwise, use your own backoff. More transactions on the same value make the wait longer; transactions on other values may still go through.

### HcuCallerNotAllowlistedError

**Code:** `HCU_CALLER_NOT_ALLOWLISTED`

The protocol can restrict FHE compute to an allowlist of contracts. The allowlist is active, and a contract in the transaction is not on it.

**How to handle:** Do not retry until the contract is on the allowlist.

### HcuBlockLimitExceededError

**Code:** `HCU_BLOCK_LIMIT_EXCEEDED`

The protocol caps the FHE compute, measured in HCU, that a block can use. Gas estimation found too little left in the current block for this transaction. The cap is checked again when the transaction is mined, so a transaction that passed estimation can still revert in the block it lands in; that case surfaces as `TransactionRevertedError`.

```ts
matchZamaError(error, {
  HCU_BLOCK_LIMIT_EXCEEDED: () => showError("The network is busy. Retrying in the next block…"),
});
```

**How to handle:** Retry in the next block. The error is retryable, so `isRetryable(error)` is `true`; `retryAfterSeconds(error)` is `undefined`, so use your own backoff of about one block time.

### HcuTransactionLimitExceededError

**Code:** `HCU_TRANSACTION_LIMIT_EXCEEDED`

The protocol caps the FHE compute, measured in HCU, that one transaction can use: a total, and a limit on one sequential chain of operations (depth). The transaction needs more than that; the `.message` says which cap was hit.

```ts
matchZamaError(error, {
  HCU_TRANSACTION_LIMIT_EXCEEDED: () =>
    showError("This operation is too large for one transaction"),
});
```

**How to handle:** Do not retry: the same transaction costs the same HCU every time. Do less FHE work per transaction.

### UnshieldAlreadyFinalizedError

**Code:** `UNSHIELD_ALREADY_FINALIZED`

Thrown by `resumeUnshield()` when the unwrap request no longer exists on-chain: it was already finalized, so the underlying ERC-20 tokens were delivered. `unshield()` and `unshieldAll()` throw it too when the unwrap request was already finalized, for example by another tab or account. The SDK clears the matching entry before throwing, so `getPendingUnshield()` no longer returns this `unwrapTxHash`. `finalizeUnwrap()` throws it when the request was already finalized, for example by another tab or account or by an earlier attempt. The error always carries `unwrapRequestId`. It also carries `unwrapTxHash`, except when `finalizeUnwrap()` throws it: that method does not know the unwrap transaction hash, so the field is `undefined`.

```ts
matchZamaError(error, {
  UNSHIELD_ALREADY_FINALIZED: () => markUnshieldComplete(), // the funds already arrived
});
```

**How to handle:** Treat it as completion, not a failure: show the unshield as complete (or dismiss the resume prompt) and refresh balances. `useUnshield`, `useUnshieldAll`, `useResumeUnshield` and `useFinalizeUnwrap` invalidate the affected queries automatically. Do not retry; nothing is left to finalize.

### UnwrapNotMinedError

**Code:** `UNWRAP_NOT_MINED`

Thrown by `resumeUnshield()` when the unwrap has no receipt: it is still pending, or it was dropped or replaced so this hash is never mined. The SDK does not wait for it and keeps the matching entry. The error carries `unwrapTxHash`.

**How to handle:** Retryable. Tell the user the unwrap is not confirmed yet and offer the resume again later. A dropped unwrap is never mined, so its entry stays, and `getPendingUnshield()` returns it whenever no other entry is verified open. If the same `unwrapTxHash` keeps failing, show it as unconfirmed with a link to a block explorer instead of offering the resume again.

### VaultBatcherPausedError

**Code:** `VAULT_BATCHER_PAUSED`

Thrown by `VaultClient.deposit()`, `redeem()`, `prepareDeposit()` and `prepareRedeem()` when no batcher of the chosen vault is open (each one is paused or closed), before anything is sent. A group member in that state is left out of the join instead. `readOpenBatches()` also throws it when every batcher of a vault on its own, or of every vault of a group, is closed. The error carries one paused or closed `batcher` of that vault and the `vaultId`.

**How to handle:** Not retryable until a batcher of the vault is unpaused. A closed batcher never reopens, so a vault whose batchers are all closed takes no joins until you list a new batcher for it. Claims and quits still work. Show which vault takes no joins. See [Paused batchers](../../guides/vaults/advanced.md#paused-batchers).

### VaultBatcherReadFailedError

**Code:** `VAULT_BATCHER_READ_FAILED`

Thrown by `VaultClient.deposit()`, `redeem()`, `prepareDeposit()`, `prepareRedeem()` and `readOpenBatches()` when a batcher of a vault cannot be read, before anything is sent. The error carries the `batcher`, the `vaultId`, and the read error as `cause`. It is also thrown when the RPC returns reads from different blocks, so a batcher looks closed while its `closed()` is not true.

**How to handle:** Check `isRetryable(error)`. It is retryable when the cause is an RPC rate limit or another retryable SDK error, and when the reads came from different blocks. Otherwise check that the vault config lists the right batcher address on the right chain.

### VaultBatchNotDispatchedError

**Code:** `VAULT_BATCH_NOT_DISPATCHED`

Thrown by `VaultClient.finalize()` and `VaultClient.prepareFinalize()` when the batch is not dispatched, before the public decryption. The error carries the `batcher`, the `batchId`, and the batch's `state` instead: `"pending"`, `"finalized"` or `"canceled"`.

```ts
matchZamaError(error, {
  VAULT_BATCH_NOT_DISPATCHED: (e) => (e.state === "pending" ? waitForDispatch() : refreshBatch()),
});
```

**How to handle:** Not retryable as is. A `"finalized"` or `"canceled"` batch was usually settled by a keeper first: read the batch again with `readBatch` and offer the actions in its `actions`. A `"pending"` batch must be dispatched first.

### VaultJoinUnconfirmedError

**Code:** `VAULT_JOIN_UNCONFIRMED`

Thrown by `VaultClient.deposit()` and `VaultClient.redeem()` when the join was mined but the SDK could not match a `Joined` event in its receipt to every leg, so it cannot return every batch. The error carries the `txHash`, the `receipt`, and `unconfirmedVaultIds`: the vaults whose log the SDK could not match. It does not mean those legs did not join.

```ts
matchZamaError(error, {
  VAULT_JOIN_UNCONFIRMED: (e) => showUnconfirmedJoin(e.txHash, e.unconfirmedVaultIds),
});
```

**How to handle:** Do not resubmit. A join is all-or-nothing, and a reverted transaction throws `TransactionRevertedError` instead, so every leg most likely joined. Resubmitting would deposit twice. Show the user `txHash` and look the transaction up. Read the batch ids from the `Joined` events in `receipt` or from your indexer.

### InvalidTransportKeyPairError

**Code:** `INVALID_KEYPAIR`

The transport key pair was rejected. This happens when the key pair is malformed, was generated for a different chain, or can no longer be used after a KMS key rotation. When `grantPermit`, `grantDelegationPermit` or a decrypt throws it, the SDK has already evicted the key pair. `hasPermit` and `hasDelegationPermit` don't throw it: they evict the key pair and return `false`.

```ts
matchZamaError(error, {
  INVALID_KEYPAIR: () => showPrompt("Transport key pair rejected: sign again to continue"),
});
```

**How to handle:** Prompt the user to sign again. The next operation generates a fresh transport key pair, and `hasPermit` returns `false` until a new permit is signed for it.

### RevokedKmsContextError

**Code:** `REVOKED_KMS_CONTEXT`

The KMS context the permit was signed under is no longer current, so the permit is permanently unusable. The SDK recovers automatically: it evicts the dead permit, re-grants under the current context (one wallet prompt), and retries the decrypt once. This error surfaces in two cases: the retry failed the same way (for example because the RPC node had not seen the context switch yet), or the re-grant itself failed because the configured signer cannot sign (the signing failure is attached as `cause`).

```ts
matchZamaError(error, {
  REVOKED_KMS_CONTEXT: () => showError("Decryption key context was rotated. Retry later."),
});
```

**How to handle:** `cause` is always present, check its type to tell the two cases apart. If `cause` is a `SigningFailedError`, the re-grant failed: establish a new permit before retrying; the other permits of the scope were kept. In a session whose signer cannot sign, that means re-running the [offline permit flow](../../guides/offline.md#offline-permits): `preparePermit`, sign out-of-process, `registerPermit`. Otherwise trigger the decrypt again later: the SDK re-runs the recovery on the next call. No manual credential cleanup is needed, the dead permit was already evicted.

### TransportKeyPairExpiredError

**Code:** `KEYPAIR_EXPIRED`

The transport key pair exceeded its TTL (default: 30 days). The user needs to sign again to generate a new one.

```ts
matchZamaError(error, {
  KEYPAIR_EXPIRED: () => showPrompt("Transport key pair expired. Sign to refresh."),
});
```

**How to handle:** Prompt the user to re-sign. Adjust `transportKeyPairTTL` in the SDK constructor if the default TTL of 30 days is not appropriate.

### KeyWrappingError

**Code:** `KEY_WRAPPING_FAILED`

At-rest encryption or decryption of the transport private key failed. This is the key-protection feature behind `transportKeyPairDerivationSecret`, unrelated to token wrapping (`shield`/`unshield`).

Thrown by `grantPermit`, `grantDelegationPermit`, `warmTransportKeyPair`, and `warmTransportKeyPairScope`, and by any operation that resolves credentials under the hood (`decryptValues`, `token.balanceOf`). `hasPermit` and `hasDelegationPermit` never throw it: they return `false`, so a permit check stays a safe read (see [Permit Model](../../concepts/permit-model.md)).

```ts
matchZamaError(error, {
  KEY_WRAPPING_FAILED: () =>
    showError("Credential storage misconfigured, check transportKeyPairDerivationSecret"),
});
```

**How to handle:** A wrong secret without a scope never throws: the SDK treats it as a cache miss and regenerates. So without a `transportKeyPairScope`, the cause is one of:

- An encrypted entry was read with no `transportKeyPairDerivationSecret` configured. Restore the secret, or call `sdk.permits.clear()` to downgrade to plaintext deliberately.
- The entry was written by a newer wrapping scheme version. Upgrade the SDK, or call `sdk.permits.clear()` to discard the entry deliberately.
- `crypto.subtle` is unavailable in the environment.

With a `transportKeyPairScope`, no mismatch self-heals: regenerating would clobber the entry every other signer in the scope reads. Verify that every instance sharing the scope is configured with the same `transportKeyPairDerivationSecret`, and that none is missing it. See [Security Model](../../concepts/security-model.md#wrapped-at-rest-transportkeypairderivationsecret) for the mechanism and migration steps.

### TransportKeyPairChangedError

**Code:** `TRANSPORT_KEY_PAIR_CHANGED`

Thrown by [`registerPermit`](./ZamaSDK.md#permits-registerpermit) when the transport key pair changed between `preparePermit` and `registerPermit`, because a TTL expiry or eviction happened in between. The prepared EIP-712 payload is signed against the old key pair's public key; registering it under a different one would bind the permit to the wrong key.

```ts
matchZamaError(error, {
  TRANSPORT_KEY_PAIR_CHANGED: () => showError("Offline permit expired. Restart the request."),
});
```

**How to handle:** Call `preparePermit` again to rebind the request to the current key pair, then repeat the external signing step.

### PreparedPermitChainMismatchError

**Code:** `PREPARED_PERMIT_CHAIN_MISMATCH`

Thrown by [`registerPermit`](./ZamaSDK.md#permits-registerpermit) when the chain embedded in `prepared.eip712` doesn't match the chain the SDK is currently configured for. The error carries `preparedChainId` and `activeChainId`.

```ts
matchZamaError(error, {
  PREPARED_PERMIT_CHAIN_MISMATCH: (e) =>
    showError(`Switch to chain ${e.preparedChainId} to register this permit`),
});
```

**How to handle:** Register the permit while the SDK is configured for the chain it was prepared for, or call `preparePermit` again against the currently active chain.

### PreparedPermitExpiredError

**Code:** `PREPARED_PERMIT_EXPIRED`

A prepared permit's validity window (`startTimestamp` + `durationSeconds`, or `durationDays` for a V1 permit) elapsed before its signature was registered: the out-of-process signing ceremony took longer than the permit's lifetime.

```ts
matchZamaError(error, {
  PREPARED_PERMIT_EXPIRED: () => showError("Offline permit expired before it was registered"),
});
```

**How to handle:** Call `preparePermit` again for a fresh validity window. Consider a longer `durationDays` (up to 365) if approval routinely takes this long.

### UnifiedPermitNotSupportedError

**Code:** `UNIFIED_PERMIT_NOT_SUPPORTED`

Thrown by `grantPermit`, `grantDelegationPermit`, `preparePermit` and `batchPreparePermits`, and by decrypts that need a new permit, such as `decryptValues` and `Token.balanceOf`, when a V2 (unified) permit can't be signed because the chain isn't on protocol v0.14+. It fails before any wallet prompt.

```ts
matchZamaError(error, {
  UNIFIED_PERMIT_NOT_SUPPORTED: () => showError("This network doesn't support V2 permits yet"),
});
```

**How to handle:** Retry once the chain upgrades to protocol v0.14+.

### PermitCheckUnavailableError

**Code:** `PERMIT_CHECK_UNAVAILABLE`

The FHE backend could not check the signatures of the stored permits, so the SDK cannot tell whether one already covers the request. Common causes: the backend failed to initialize (it reads the chain's protocol context and loads the decryption WASM module), or it runs on a different chain than the stored permits. Nothing was signed or removed, and `cause` holds the backend error, when there is one.

It is thrown by `grantPermit`, `grantDelegationPermit`, `hasPermit`, `hasDelegationPermit`, and by decrypts that need the relayer (values that are not cached and not zero), when stored permits exist for the scope. The grant methods also emit a `ZamaSDKEvents.PermitError` event carrying it.

```ts
matchZamaError(error, {
  PERMIT_CHECK_UNAVAILABLE: () => showError("Could not check your permits. Try again."),
});
```

**How to handle:** Don't prompt for a new permit: granting fails the same way while the check cannot run. Show the error with a retry action. The check may succeed on a later attempt, for example once the backend is reachable again, but the error is not marked retryable because the backend may also be unable to start in this environment. Retry on a user action, not in an automatic loop.

### RelayerRequestFailedError

**Code:** `RELAYER_REQUEST_FAILED`

The HTTP request to the relayer failed. The error exposes `.statusCode` for further diagnosis. A 400 means the relayer rejected the request: the error message and `cause` say why. On rate-limited responses (HTTP 429) it also surfaces the relayer's back-pressure: `.retryable` is `true`, and `.retryAfter` carries the server's suggested delay in **seconds** when the response included a `Retry-After` header (otherwise `undefined`).

```ts
matchZamaError(error, {
  RELAYER_REQUEST_FAILED: async (e) => {
    if (e.statusCode === 401) {
      showError("Authentication failed");
    } else if (e.statusCode === 400) {
      console.error("Relayer rejected request:", e.message);
      showError("Request could not be processed.");
    } else if (e.retryable) {
      // Honour the server's delay (seconds) when provided; fall back to your own backoff.
      await sleep((e.retryAfter ?? 1) * 1000);
      retry();
    } else {
      showError("Relayer unavailable. Try again later.");
    }
  },
});
```

**How to handle:** For a 429, wait `.retryAfter` seconds (when present) before retrying instead of inventing a backoff. For a 400, don't retry: inspect the error message. Otherwise, check `relayerUrl` in your transport config, verify the `auth` option if using API key authentication, and check relayer service health.

> **Browser note:** back-pressure is reliable server-side. In the browser, the relayer's 429 is served cross-origin without CORS headers, so `.retryAfter` (and sometimes `.statusCode`) may be unavailable. Fall back to your own backoff.

### NotEntitledError

**Code:** `NOT_ENTITLED`

The configured signer is not entitled to decrypt the encrypted value: the relayer's ACL check (`persistAllowed`) denied it. This is a **terminal, non-retryable** condition: the account needs an on-chain ACL grant (`FHE.allow`) before it can decrypt. It is distinct from a transient infrastructure failure, so entitlement-aware consumers (e.g. server-side indexers) can branch deterministically instead of pre-checking on-chain out of band or string-matching messages.

The SDK derives this typed error from the relayer's own authoritative ACL check. It adds no extra on-chain reads.

> **Scope:** `NotEntitledError` covers the **direct signer** (user-decrypt path) not being entitled. The rarer "the dapp contract itself is not authorized for this encrypted value" case is a dapp misconfiguration and currently surfaces as `DecryptionFailedError`, so retry-aware consumers should not treat every `DecryptionFailedError` as transient.

> **Delegated path:** on a _delegated_ decrypt, a "not entitled" verdict comes from the **delegator's** `persistAllowed` L1 read, which returns `false` transiently while a just-granted delegation propagates or when the RPC serves a stale block. That case is **not** terminal: it surfaces as the retryable [`DelegationNotPropagatedError`](#delegationnotpropagatederror) instead, mirroring the delegated-500 handling.

The error carries `encryptedValue`, `contractAddress`, and `account`.

```ts
import { NotEntitledError } from "@zama-fhe/sdk";

try {
  await sdk.decryption.decryptValues([{ encryptedValue, contractAddress }]);
} catch (error) {
  if (error instanceof NotEntitledError) {
    // Don't retry: wait for an ACL grant / backfill, then re-attempt.
    markPendingGrant(error.encryptedValue, error.contractAddress);
  }
}
```

**How to handle:** Do not retry the same request. Wait until the encrypted value is granted to the account on-chain (e.g. a later block / backfill), then decrypt again.

### RpcRateLimitError

**Code:** `RPC_RATE_LIMITED`

The consumer's **RPC provider** rate-limited an on-chain read the SDK performs during decryption (e.g. the ACL check), surfaced as HTTP 429 or the JSON-RPC `-32005` ("limit exceeded") code. This is an RPC-endpoint problem, **not** a decryption or entitlement failure, and the operation is safe to **retry** (ideally with backoff). It is separate from the relayer's own back-pressure, which remains a `RelayerRequestFailedError`. The error exposes `retryAfter` (seconds) when the provider supplies a hint: a numeric value or a `Retry-After` header (e.g. viem's `HttpRequestError`).

```ts
import { RpcRateLimitError } from "@zama-fhe/sdk";

try {
  await sdk.decryption.decryptValues([{ encryptedValue, contractAddress }]);
} catch (error) {
  if (error instanceof RpcRateLimitError) {
    await backoff(error.retryAfter); // seconds; then retry
  }
}
```

**How to handle:** Back off and retry. If it persists, raise your RPC provider's rate limit or switch to a higher-throughput endpoint.

### ConfigurationError

**Code:** `CONFIGURATION`

Thrown when the SDK configuration is invalid (e.g. forbidden chain ID, unsupported signer type) or when the FHE runtime fails to initialize (e.g. missing WASM support, terminated relayer).

```ts
matchZamaError(error, { CONFIGURATION: (e) => console.error("Configuration error:", e.message) });
```

**How to handle:** Check your transport config, CSP headers, and that the relayer has not been terminated. If the error mentions runtime initialization, verify WASM support and `wasm-unsafe-eval` in your CSP.

`ViemSigner` also throws it when its `WalletClient` holds a local or smart account and the wallet reports a different account. Rebuild the `WalletClient` for the new account.

### InsufficientConfidentialBalanceError

**Code:** `INSUFFICIENT_CONFIDENTIAL_BALANCE`

The decrypted confidential balance is less than the requested amount. Thrown by `confidentialTransfer()` and `unshield()` before submitting the transaction. Exposes structured details for UI display.

| Property    | Type      | Description                                |
| ----------- | --------- | ------------------------------------------ |
| `requested` | `bigint`  | Amount the caller requested                |
| `available` | `bigint`  | Decrypted balance at the time of the check |
| `token`     | `Address` | Token contract address                     |

```ts
import { InsufficientConfidentialBalanceError } from "@zama-fhe/sdk";

try {
  await token.confidentialTransfer("0xRecipient", 1000n);
} catch (error) {
  if (error instanceof InsufficientConfidentialBalanceError) {
    showError(`Insufficient balance: you have ${error.available}, need ${error.requested}`);
  }
}
```

**How to handle:** Show the user their current balance and the shortfall. No retry will help until the balance increases (via shielding or receiving a transfer).

### InsufficientERC20BalanceError

**Code:** `INSUFFICIENT_ERC20_BALANCE`

The public ERC-20 balance is less than the requested shield amount. Thrown by `shield()` before submitting the transaction. This is a public read with no signing requirement, so it works for all wallet types.

| Property    | Type      | Description                              |
| ----------- | --------- | ---------------------------------------- |
| `requested` | `bigint`  | Amount the caller requested to shield    |
| `available` | `bigint`  | ERC-20 balance at the time of the check  |
| `token`     | `Address` | Underlying ERC-20 token contract address |

```ts
import { InsufficientERC20BalanceError } from "@zama-fhe/sdk";

try {
  await wrappedToken.shield(1000n);
} catch (error) {
  if (error instanceof InsufficientERC20BalanceError) {
    showError(`Not enough tokens: you have ${error.available}, need ${error.requested}`);
  }
}
```

**How to handle:** Show the user their public token balance and the shortfall. They need to acquire more tokens before shielding.

### InsufficientAllowanceError

**Code:** `INSUFFICIENT_ALLOWANCE`

The ERC-20 allowance granted to the wrapper is less than the requested `wrap` amount. Thrown by `wrap()` before submitting the transaction, when you drive the manual `approve` + `wrap` flow yourself. `shield()` never throws this: it manages approval internally.

| Property    | Type      | Description                                     |
| ----------- | --------- | ----------------------------------------------- |
| `requested` | `bigint`  | Amount the caller requested to wrap             |
| `available` | `bigint`  | Allowance approved to the wrapper at check time |
| `token`     | `Address` | Underlying ERC-20 token contract address        |

```ts
import { InsufficientAllowanceError } from "@zama-fhe/sdk";

try {
  await wrappedToken.wrap(1000n);
} catch (error) {
  if (error instanceof InsufficientAllowanceError) {
    // Approve the wrapper first, then retry the wrap.
    await wrappedToken.approveUnderlying(1000n);
    await wrappedToken.wrap(1000n);
  }
}
```

**How to handle:** Call `approveUnderlying()` (or `useApproveUnderlying`) for at least the wrap amount before calling `wrap()`. Most apps avoid this entirely by using `shield()`, which approves and wraps in one call.

### BalanceCheckUnavailableError

**Code:** `BALANCE_CHECK_UNAVAILABLE`

Balance validation could not be performed. For confidential operations (`confidentialTransfer`, `unshield`), this means no stored permits exist and the SDK cannot decrypt the balance without prompting a wallet signature. For `shield`, this means the ERC-20 balance read failed.

```ts
matchZamaError(error, {
  BALANCE_CHECK_UNAVAILABLE: () =>
    showPrompt("Sign to verify your balance, or use skipBalanceCheck"),
});
```

**How to handle:** Either call `sdk.permits.grantPermit([token.address])` first to sign permits, or pass `skipBalanceCheck: true` to bypass validation (useful for smart wallets that cannot produce EIP-712 signatures).

### ERC20ReadFailedError

**Code:** `ERC20_READ_FAILED`

A public ERC-20 read (e.g. `balanceOf`) failed due to a network or contract error. Thrown by `shield()` when the pre-flight balance check cannot read the underlying token balance. This is distinct from `BalanceCheckUnavailableError`, which indicates missing credentials for confidential balance decryption.

```ts
matchZamaError(error, {
  ERC20_READ_FAILED: () => showError("Could not read token balance -- check your connection"),
});
```

**How to handle:** Check network connectivity and RPC endpoint health. The underlying ERC-20 contract may also be paused or unreachable. Retry the shield operation.

### TokenListReadFailedError

**Code:** `TOKEN_LIST_READ_FAILED`

The chain's token list could not be fetched or is not a token list. Thrown by `WrappersRegistry.listPairs` and `useListPairs`. Lookups of a single token do not use the list, so they keep working.

```ts
matchZamaError(error, {
  TOKEN_LIST_READ_FAILED: () => showError("Could not load the token list -- check your connection"),
});
```

**How to handle:** Check network connectivity. If your app sets a Content Security Policy, allow `https://registry.zama.org` in `connect-src`. To serve the list yourself, pass `tokenListUrls` to the registry or set `tokenListUrl` on the chain.

### DelegationSelfNotAllowedError

**Code:** `DELEGATION_SELF_NOT_ALLOWED`

Thrown when attempting to delegate decryption to your own address. The ACL contract rejects `delegate === msg.sender`.

```ts
matchZamaError(error, {
  DELEGATION_SELF_NOT_ALLOWED: () => showError("Cannot delegate to yourself"),
});
```

**How to handle:** Use a different delegate address.

### DelegationCooldownError

**Code:** `DELEGATION_COOLDOWN`

Only one delegate or revoke operation is allowed per `(delegator, delegate, contract)` tuple per block.

```ts
matchZamaError(error, {
  DELEGATION_COOLDOWN: () => showError("Please wait for the next block before retrying"),
});
```

**How to handle:** Wait for the next block before retrying the operation.

### DelegationNotFoundError

**Code:** `DELEGATION_NOT_FOUND`

No active delegation exists for the given `(delegator, delegate, contract)` tuple. Thrown when attempting to revoke a non-existent delegation, and by `decryptBalanceAs` (including on cache hits) when the delegation is missing or has been revoked. `batchDecryptBalancesAs` reports it per token in `errors`.

```ts
matchZamaError(error, { DELEGATION_NOT_FOUND: () => showError("No active delegation found") });
```

**How to handle:** Verify the delegator, delegate, and contract addresses are correct.

### DelegationExpiredError

**Code:** `DELEGATION_EXPIRED`

The delegation has expired and can no longer be used for decryption.

```ts
matchZamaError(error, {
  DELEGATION_EXPIRED: () => showPrompt("Delegation expired. Create a new one."),
});
```

**How to handle:** Create a new delegation.

### DelegationExpirationTooSoonError

**Code:** `DELEGATION_EXPIRATION_TOO_SOON`

Thrown client-side before submitting a `delegateDecryption` transaction when the expiration date is less than 1 hour in the future. This mirrors the on-chain `ExpirationDateBeforeOneHour` revert in the ACL contract.

```ts
matchZamaError(error, {
  DELEGATION_EXPIRATION_TOO_SOON: () =>
    showError("Expiration must be at least 1 hour in the future"),
});
```

**How to handle:** Choose a later expiration date (at least 1 hour from now) or omit it for a permanent delegation.

### DelegationDelegateEqualsContractError

**Code:** `DELEGATION_DELEGATE_EQUALS_CONTRACT`

Thrown client-side before submitting a `delegateDecryption` transaction when the delegate address equals the token contract address.

```ts
matchZamaError(error, {
  DELEGATION_DELEGATE_EQUALS_CONTRACT: () => showError("Cannot delegate to the contract itself"),
});
```

**How to handle:** Use a different delegate address.

### DelegationDelegateCannotBeWildcardError

**Code:** `DELEGATION_DELEGATE_CANNOT_BE_WILDCARD`

Thrown client-side before submitting a `delegateDecryption` transaction when the delegate address is the wildcard address (`WILDCARD_CONTRACT`). The wildcard is only valid as `contractAddress`; a delegate can't be the wildcard itself. This mirrors the on-chain check in the ACL contract.

```ts
matchZamaError(error, {
  DELEGATION_DELEGATE_CANNOT_BE_WILDCARD: () =>
    showError("Delegate cannot be the wildcard address"),
});
```

**How to handle:** Use a real delegate address, not the wildcard address.

### DelegationExpiryUnchangedError

**Code:** `DELEGATION_EXPIRY_UNCHANGED`

Thrown client-side (after an RPC read) when the new expiration date matches the current on-chain value. Saves gas by skipping a no-op transaction.

```ts
matchZamaError(error, {
  DELEGATION_EXPIRY_UNCHANGED: () => showInfo("Delegation already has this expiration date"),
});
```

**How to handle:** No action needed: the delegation is already configured as requested.

### DelegationContractIsSelfError

**Code:** `DELEGATION_CONTRACT_IS_SELF`

Caught from the on-chain `SenderCannotBeContractAddress` revert. The contract address passed to the delegation call equals the caller address.

```ts
matchZamaError(error, {
  DELEGATION_CONTRACT_IS_SELF: () => showError("Contract address cannot be the caller address"),
});
```

**How to handle:** Verify the contract address parameter is the token contract, not the caller's address.

### DelegationNotPropagatedError

**Code:** `DELEGATION_NOT_PROPAGATED`

Thrown on a delegated decrypt when either (a) the relayer returns an HTTP 500, or (b) the delegator fails the on-chain ACL check (`persistAllowed` returns `false`). The most likely cause in both cases is that the delegation was recently granted on L1 but hasn't propagated to the gateway (on Arbitrum) yet (cross-chain sync usually completes within ~10 blocks, a few seconds), or the consumer's RPC is serving a stale block. Because it is a timing window rather than a permanent denial, it is **retryable** (unlike the terminal [`NotEntitledError`](#notentitlederror) on the direct user-decrypt path).

The delegated-decrypt path rides out this window with a bounded internal retry (~30s), so you rarely see this error. It surfaces only when propagation outlasts the retry budget, or when you opt out with `waitForPropagation: false`.

```ts
matchZamaError(error, {
  DELEGATION_NOT_PROPAGATED: () => showInfo("Delegation is still syncing. Retry shortly."),
});
```

**How to handle:** Retry shortly: propagation normally completes within seconds. If the error persists, the gateway or relayer may be experiencing an unrelated issue.

### AclPausedError

**Code:** `ACL_PAUSED`

Caught from the on-chain `EnforcedPause` revert. The ACL contract is paused, temporarily disabling all delegation operations.

```ts
matchZamaError(error, { ACL_PAUSED: () => showError("Delegation is temporarily disabled") });
```

**How to handle:** Wait for the ACL contract to be unpaused. This is an operator-level action: contact the protocol team if this persists.

{% hint style="info" %}
The SDK automatically maps known ACL Solidity revert reasons to typed `ZamaError` subclasses on `delegateDecryption` and `revokeDelegation`. Unmapped reverts fall through to `TransactionRevertedError`. See the [delegation method reference](./delegation.md#methods) for the full mapping.
{% endhint %}

## Common problems

| Symptom                                     | Cause                                                                                 | Fix                                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `SigningRejectedError` on every decrypt     | Wallet rejects EIP-712 signature                                                      | Verify wallet supports `eth_signTypedData_v4`. Hardware wallets may need firmware updates.  |
| Balance always `undefined`                  | The query is disabled: no `account`, no connected wallet account, or `enabled: false` | Pass `account` and connect a wallet. An account with no balance yet reads as `0n`.          |
| `ConfigurationError` on first operation     | FHE runtime failed to initialize                                                      | Check CSP headers (`wasm-unsafe-eval`), transport config, and WASM support.                 |
| `EncryptionFailedError`                     | FHE encryption failed during an operation                                             | Add `wasm-unsafe-eval` to your CSP headers.                                                 |
| `DecryptionFailedError` after page reload   | Unshield was interrupted mid-flow                                                     | Call `getPendingUnshield()` on mount, then `resumeUnshield()` to complete.                  |
| `UnshieldAlreadyFinalizedError` on finalize | Another tab or account, or an earlier attempt, finalized the unwrap first             | The funds arrived. Treat it as completion.                                                  |
| `RelayerRequestFailedError`                 | Wrong relayer URL, missing auth, or request rejected (HTTP 400)                       | On a 400, don't retry: inspect the error message. Otherwise verify `relayerUrl` and `auth`. |
| `NotEntitledError` on decrypt               | Account lacks ACL grant for the value                                                 | Don't retry. Wait for an on-chain `FHE.allow` grant / backfill, then decrypt again.         |
| `RpcRateLimitError` on decrypt              | Consumer RPC provider throttled (429/-32005)                                          | Back off and retry. Raise your RPC rate limit or use a higher-throughput endpoint.          |
| `InsufficientConfidentialBalanceError`      | Confidential balance < requested amount                                               | Show the user their balance and the shortfall. Wait for incoming transfers or shield more.  |
| `InsufficientERC20BalanceError`             | ERC-20 balance < requested shield amount                                              | Show the user their public token balance. They need to acquire more tokens.                 |
| `BalanceCheckUnavailableError`              | No stored permits for balance check                                                   | Call `sdk.permits.grantPermit([token.address])` first, or pass `skipBalanceCheck: true`.    |
| `ERC20ReadFailedError`                      | ERC-20 balanceOf read failed                                                          | Check network connectivity and RPC endpoint. Retry the shield.                              |
| `TokenListReadFailedError`                  | Token list unreachable                                                                | Check connectivity and that your CSP allows `registry.zama.org`, or set `tokenListUrls`.    |

## Related

- [Error handling guide](../../guides/handle-errors.md): practical patterns for catching and displaying errors
- [ZamaSDK](./ZamaSDK.md): SDK constructor and permit management
