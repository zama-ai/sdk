# Daemon v1beta1 contract

The canonical schema is [daemon.proto](zama/sdk/v1beta1/daemon.proto). It exposes the TypeScript SDK's encryption, decryption, permit and offline transaction methods through unary RPCs, with a bidirectional channel for external signing and transaction broadcasting. The daemon and its Go and Rust clients are experimental. The wire protocol can change between minor versions, so upgrade the daemon image and the clients together. Transport adapts arguments and results; `@zama-fhe/sdk` owns cryptography, credentials, defaults, caching, delegation checks, batching and recovery.

## SDK contexts

`CreateContext` creates an SDK instance from typed `config`, `signer_enabled`, an optional wallet account and storage bindings. Native clients provide typed configuration and manage callback attachment during construction. `CloseContext` ends that instance. `GetInfo.sdk_version` reports the bundled `@zama-fhe/sdk` version. It does not report the internal `@fhevm/sdk` dependency version or the protobuf namespace version.

A context owns its chain configuration, credentials and signer lifecycle. SDK runtime initialization is process-wide: the first SDK configuration fixes the runtime for every context in that process. The process has no fixed owner or chain. Default memory storage is independent per context. Contexts sharing a storage binding share credentials according to SDK account, chain and scope rules.

`ContextConfig.chains` contains typed chain settings. `chain_id` selects the initial chain; omission selects the first entry. Preset chains inherit SDK protocol configuration, while custom chains supply their SDK chain settings.

Each chain's `auth` selects a bearer token or API-key header. An omitted header name retains the SDK default. `permit_ttl` is in days; `transport_key_pair_ttl` and `registry_ttl` are in seconds. Omitted credential options retain SDK defaults.

## Runtime, relayers and providers

`ContextConfig.process_runtime` forwards `wasm_asset_load_mode`, `module_versions`, `single_thread`, `number_of_threads` and fallback `auth` to the SDK runtime. The first SDK configuration in the process wins, including when its runtime options are omitted. Later explicit runtime settings are ignored with an SDK warning on daemon stderr. Restart the daemon to apply another runtime configuration; creating another context does not reset it. Unsupported WASM modes, module versions and compatibility policies are rejected before runtime initialization, and the error names the rejected value and the supported values.

`ContextConfig.relayers` maps chain IDs to typed `RelayerConfig` messages. Each entry selects its backend with the `RelayerTransport` enum, `RELAYER_TRANSPORT_NODE` or `RELAYER_TRANSPORT_CLEARTEXT`; `RELAYER_TRANSPORT_UNSPECIFIED` is rejected. Omission of the whole map selects the existing SDK `node()` factory for every configured chain. `RelayerMap` wraps the protobuf map so omission remains distinct from an explicitly empty map. An explicit map must contain each configured chain; missing entries retain the SDK configuration error. Options forward `timeout`, `debug`, `batch_rpc_calls`, `module_versions` and `fhe_encryption_key`. Encryption-key material uses raw protobuf bytes. The SDK owns cleartext executor requirements, chain compatibility and relayer validation.

Each `chains` entry accepts typed HTTP `provider` settings for `headers`, `timeout`, `retry_count`, `retry_delay`, `batch` and `polling_interval`. `HttpHeaders` wraps the protobuf map so omission remains distinct from an explicitly empty header set. Timeout, retry delay, batch wait and polling interval are milliseconds. `ProviderBatch` selects either a boolean or typed batch options. These configure the daemon's public-read viem provider, independently of the application's native Ethereum provider and the relayer backend's internal RPC client. Use an RPC URL with the required access credentials for backend RPC reads; custom JavaScript `network` providers are unsupported. Omitted options retain viem/SDK defaults; explicit zero and false are forwarded.

Arbitrary JavaScript providers, relayer factory functions, fetch hooks, loggers, `onEvent` callbacks, module objects and browser/worker injection points cannot cross this protocol. Use the typed options above for native integrations and the event channel below for native event handlers. Relayer authentication can be configured per chain, with runtime auth as the SDK's process-wide fallback.

## Credential protection

`CreateContext.transport_key_pair_derivation_secret` is an instance option separate from the typed context configuration. Its text/bytes oneof preserves the SDK's string versus `Uint8Array` input. Omission leaves the option absent; a present message without a value requests protection with a missing secret, preserving SDK rejection. Present empty strings and empty bytes also reach SDK validation.

Go uses `SDKConfig.TransportKeyPairDerivationSecret` with `TextDerivationSecret`, `BytesDerivationSecret` or `MissingDerivationSecret`. Rust uses builder `.transport_key_pair_derivation_secret(...)` with `DerivationSecret::text`, `::bytes` or `::missing`. Neither native client implements key derivation or wrapping. The SDK validates secret length, protects transport private keys and decides credential reuse or recovery.

Secrets stay outside persisted configuration and error payloads. The SDK owns secret import and memory handling. High-level native secret wrappers redact diagnostic formatting; generated protocol messages contain the wire value and must not be logged. Secret fields carry `debug_redact` annotations, but the pinned protobuf-go runtime does not honor them in `String()` output. To reuse protected credentials after restart, retain the credential backend and provide the same secret from your application. Omitting a secret when stored credentials require it retains SDK failure behavior; it does not silently downgrade protection. Protection of transport keys does not encrypt arbitrary application storage or permit metadata.

## Account updates

`UpdateAccount` sets the connected wallet's address and chain, or disconnects the wallet when `account` is absent. A changed account cancels and drains existing operations in that context before changing the wallet snapshot. Repeating the current account leaves active operations running.

The SDK's inherited account-change credential/cache cleanup is asynchronous and outside the daemon coordinator; it can overlap another SDK instance sharing the same identity and store. Completion of `UpdateAccount` acknowledges the snapshot update, not completion of every SDK lifecycle listener. Do not use it as a barrier for credential cleanup. The SDK's `clearCredentialsOnWalletChange` opt-out is not exposed in the daemon config yet, so native clients always clear.

## Supported SDK methods

| RPC                            | SDK method                                    |
| ------------------------------ | --------------------------------------------- |
| `DecryptValues`                | `sdk.decryption.decryptValues`                |
| `DelegatedDecryptValues`       | `sdk.decryption.delegatedDecryptValues`       |
| `DecryptPublicValues`          | `sdk.decryption.decryptPublicValues`          |
| `DecryptPublicValuesWithProof` | `sdk.decryption.decryptPublicValuesWithProof` |
| `DelegatedBatchDecryptValues`  | `sdk.decryption.delegatedBatchDecryptValues`  |
| `PrepareTransaction`           | `sdk.offline.prepare`                         |
| `PreparePermit`                | `sdk.offline.preparePermit`                   |
| `RegisterPermit`               | `sdk.permits.registerPermit`                  |
| `GrantPermit`                  | `sdk.permits.grantPermit`                     |
| `GrantDelegationPermit`        | `sdk.permits.grantDelegationPermit`           |
| `HasPermit`                    | `sdk.permits.hasPermit`                       |
| `HasDelegationPermit`          | `sdk.permits.hasDelegationPermit`             |
| `RevokePermits`                | `sdk.permits.revokePermits`                   |
| `ClearPermits`                 | `sdk.permits.clear`                           |
| `WarmTransportKeyPair`         | `sdk.permits.warmTransportKeyPair`            |
| `WarmTransportKeyPairScope`    | `sdk.permits.warmTransportKeyPairScope`       |
| `RevokeTransportKeyPair`       | `sdk.permits.revokeTransportKeyPair`          |
| `Encrypt`                      | `sdk.encrypt`                                 |
| `DelegateDecryption`           | `sdk.delegations.delegateDecryption`          |
| `RevokeDelegation`             | `sdk.delegations.revokeDelegation`            |
| `IsDelegationActive`           | `sdk.delegations.isActive`                    |
| `GetDelegationExpiry`          | `sdk.delegations.getExpiry`                   |
| `GetDelegationStatus`          | `sdk.delegations.getStatus`                   |

Private decryption retains SDK credential acquisition, caching, zero-value behavior and errors. Delegated calls preserve explicit delegator and optional account parameters. Public decryption returns clear values, calling the relayer only for values the SDK has not cached. Public decryption with proof always calls the relayer and also returns the ABI-encoded values and the decryption proof. Delegated batch results preserve input order, per-entry values or structured SDK errors, and fatal whole-call errors. Empty-input behavior, concurrency and propagation settings retain SDK semantics.

Offline permit preparation accepts an explicit signer and optional delegator, independently of a connected wallet. The SDK validates permit scope, duration, signature, chain, expiry and transport-key consistency. Preparation returns an opaque `prepared_permit` byte envelope and separate `typed_data_json` to sign. Registration takes the unchanged envelope and signature; applications do not parse the envelope or supply protocol extra-data constants.

Permit grants retain idempotent coverage and SDK-owned chunking, including empty-input behavior. Permit checks only look up stored coverage; they do not sign or generate keys. Registration and local revocation preserve requester-cache invalidation. Clearing credentials retains signer-level versus shared-key-scope behavior. Transport-key prewarming is a no-op without a connected wallet; explicit shared-scope prewarming and removal preserve SDK scope validation. Local revocation does not invalidate previously issued signatures on-chain.

## Encryption

`Encrypt` delegates to `sdk.encrypt`. Each input is a protobuf oneof with one arm per SDK type: `ebool` is a boolean, `euint8` to `euint32` use `uint32`, `euint64` uses `uint64`, `euint128` and `euint256` are 16 and 32 big-endian bytes, and `eaddress` is 20 bytes. The adapter checks wire encodings only: a typed arm is present and byte lengths match. The SDK owns value-range validation, including the `euint8` and `euint16` ranges.

Both `contract_address` and `user_address` are required 20-byte addresses. They bind the inputs to the target contract and producing user. The user address is explicit even in a signer-enabled context; the adapter never substitutes the wallet account. The context retains the SDK's chain selection.

`timeout_ms` is an optional uint32 in whole milliseconds. Omission keeps the SDK default. Zero is a zero-millisecond budget, not "no timeout", and reaches the SDK unchanged. The RPC deadline is independent of it; the deadline and cancellation feed the SDK abort signal through the shared operation lifecycle. Encryption does not acquire credential storage locks or request wallet signatures.

Results contain `encrypted_values`, one ordered 32-byte encrypted value per input, and opaque `input_proof` bytes. Native clients reject a response whose value count does not match the input count, and preserve these bytes without numeric conversion. Ciphertexts can differ across equivalent calls; compare their semantics, order and binding instead of byte equality.

## Offline transaction preparation

`PrepareTransaction` calls `sdk.offline.prepare(request, options?)`. It takes an explicit `from` address and needs no signer channel. Preparation reads chain state and may contact the relayer; offline refers to signing ownership, not network availability.

The transaction oneof covers every SDK kind: `ConfidentialTransfer`, `ConfidentialTransferFrom`, `SetOperator`, `Unwrap`, `UnwrapAll`, `FinalizeUnwrap`, `ApproveUnderlying`, `Wrap`, `TransferAndCall`, `DelegateDecryption` and `RevokeDelegation`. Request fields keep their SDK meaning. Each request is one transaction; native clients do not select shielding routes or reconstruct Token workflows.

Amounts and both EIP-1559 fee values are exactly 32 big-endian bytes; any other length is rejected. The gas limit is an unsigned 64-bit integer. Nonce, operator expiry (seconds) and delegation expiry (milliseconds) are unsigned 64-bit integers; values above the SDK safe integer range are rejected before reaching the SDK. An omitted options message stays omitted. Nonce and gas limit have independent presence, and the fee pair is supplied together. Explicit zero reaches SDK validation unchanged. `SetOperator.until` is required on the wire; the daemon rejects omission instead of defaulting an expiry, matching the SDK contract.

`TransferAndCall.recipient_data` distinguishes omission from empty bytes. `DelegateDecryption.expiration_date_ms` omission keeps the SDK's permanent-delegation default; the SDK validates the minimum lead time. Go accepts `*time.Time` and rejects dates outside the millisecond range its time type can represent; Rust accepts `Option<u64>` milliseconds. Neither client chooses an expiry.

The response carries the SDK's kind as a `TransactionKind` enum, with the sender and unsigned EIP-1559 bytes unchanged. Native clients reject `TRANSACTION_KIND_UNSPECIFIED`. This RPC signs nothing and broadcasts nothing. The caller verifies the sender and payload, signs with its own key or custodian, and broadcasts through its own provider. Permit preparation and registration stay separate RPCs.

Preparation uses the existing operation lifecycle and error trailers. The SDK method accepts no abort signal: cancellation ends the caller's wait, and started SDK work drains before context disposal or account changes. Requests are never replayed automatically.

## On-chain delegation

`DelegateDecryption` and `RevokeDelegation` call `sdk.delegations.delegateDecryption`/`.revokeDelegation`; both write to the ACL contract and reuse the existing signer channel. The delegator is the signer account already attached to the context, so neither request carries a delegator field. `IsDelegationActive`, `GetDelegationExpiry` and `GetDelegationStatus` call the corresponding read methods and need no signer; `DelegationQueryRequest` carries an explicit `contract_address`, `delegator_address` and `delegate_address` instead.

`DelegateDecryption.expiration_date_ms` omission requests a permanent delegation, stored on-chain as `2^64 - 1`; an explicit value is milliseconds on the wire and the SDK enforces its minimum lead time before converting it to seconds for the ACL write. `GetDelegationExpiryResponse.expiry_timestamp` and `GetDelegationStatusResponse.expiry_timestamp` report that same whole-second ACL value: `0` means no delegation, `2^64 - 1` means permanent, any other value is compared against the current chain block timestamp. `TransactionResult` mirrors the SDK's own write result: a `transaction_hash` and the mined receipt's `logs`. These RPCs added no new field, type or oneof to any existing message, and used no shared-message coordination field-number range.

This is distinct from the existing `GrantDelegationPermit`/`HasDelegationPermit` RPCs, which manage a local delegation permit (an SDK credential), not on-chain ACL state. See [manage on-chain delegation](../docs/gitbook/src/guides/delegated-decryption.md) for the full RPC-to-SDK mapping, error codes and native examples.

The ACL contract accepts one delegate or revoke per `(delegator, delegate, contract)` tuple per block; a second write to the same tuple in the same block reverts. The native examples wait for the chain to advance a block between granting and revoking.

## Storage bindings and callbacks

`CreateContext.storage` selects a fresh daemon memory store, a named persistent store, or an application backend ID. Omission selects fresh memory, matching the SDK's Node default. `permit_storage` independently selects a permit store; omission aliases the primary store.

An application backend uses `StorageChannel`, a bidirectional callback channel attached to its context. The initial attachment receives an acknowledgment. Each `StorageAction` carries a request ID, backend ID, method, key and optional operation value. Replies carry a request ID and exactly one result: `value`, `not_found`, `ack` or `error`. GET returns `value` or `not_found`; present zero-length bytes remain distinct from absence. SET and DELETE return `ack` after completing the operation. A missing result or a result incompatible with the requested method is rejected.

Storage callbacks have no SDK operation ID: the SDK also accesses storage from lifecycle listeners outside unary operations. The adapter rejects pending requests on channel loss; it does not translate disconnects into missing values or replay uncertain mutations. Applications can recreate an SDK with the same binding after connection loss. Go also exposes explicit storage-channel reattachment. Native applications can observe termination through Go `WaitChannelFailure` or Rust `wait_channel_closed`; observing a failure does not retry an SDK operation.

Native stores receive opaque values. The TypeScript codec prefixes serialized values with `ZAMA-KV` and a version byte (`1`), followed by V8 serialization. This preserves SDK value types, including binary values and bigints. Native applications store and return those bytes unchanged; the encoding is not a Rust/Go object format. Unsupported envelope versions fail explicitly. The format is an internal credential encoding, not a portable export API.

Binding identity controls coordination within one daemon. Reusing a native application-storage binding shares its identity across contexts; independently created bindings are isolated. Stable named bindings identify adapters accessing the same durable namespace. They do not implement locking across different daemon processes.

## Values and optional arguments

Addresses are 20 raw bytes; encrypted values are 32 raw bytes.

`ClearValue` has one variant per FHE type. The daemon picks it from the type byte of the encrypted value, not from the JavaScript type of the clear value. `ebool` is a protobuf boolean, `euint8` to `euint32` use `uint32`, and `euint64` uses `uint64`. `euint128`, `euint256` and `eaddress` are exactly 16, 32 and 20 bytes, integers big-endian. Clients reject an out-of-range `uint8_value` or `uint16_value` and a byte field of the wrong length.

The all-zero encrypted value has no FHE type, so the daemon sends `untyped_zero`, which clients read as the zero of any type. A non-zero clear value for it, a value that does not match its type byte, or a type byte the daemon does not know fails the call. In a delegated batch the failure becomes that item's error. In a decryption event it terminates the event channel with `EVENT_ENCODING_FAILED`.

Optional scalar presence is significant. Configuration durations, timeouts, concurrency and retry delays use unsigned integers. Timeouts are milliseconds; permit durations are days; retry delays are seconds. Omitted values retain SDK defaults, and an explicit zero timeout is a zero-millisecond budget, not "no timeout". Maximum concurrency uses positive values for a limit and zero for unlimited concurrency. Explicit false propagation settings reach the SDK unchanged. Missing delegated account uses the SDK's delegator default.

`RevokePermits.contracts` is a message wrapper: absent means no argument; present with zero addresses means an explicit empty array. Go preserves this as a nil versus non-nil empty slice. Rust uses `Option`.

## Events and operation callbacks

`EventChannel` attaches to one context and acknowledges attachment before delivering frames. Each context supports one active event subscription. Go exposes `SDKConfig.Events` and `SubscribeEvents`; Rust exposes the SDK builder's `.events(handler)` method. Both clients deliver typed lifecycle events, wallet changes and progress notifications. Subscription setup is separate in the [Go example](../clients/go/examples/balance/events.go) and [Rust example](../clients/rust/examples/balance/events.rs).

`EventDelivery` includes the context ID, RPC operation ID and a monotonically increasing sequence number. Lifecycle payloads separately preserve the SDK's optional `operationId` as `sdk_operation_id`; RPC correlation never replaces it. SDK work outside a unary operation has an empty RPC operation ID. Work that continues after unary cancellation retains its RPC operation ID; correlation does not mean the RPC is still active. Sequence numbers continue across explicit reattachment, but they do not provide replay or durable resumption. After attachment, clients ignore unknown server frame types. For an unknown delivery payload, they still validate its context and sequence, then acknowledge and skip it so the delivery window stays open. Rust's protobuf decoder discards unknown fields, so an empty frame or payload follows the same skip behavior; Go rejects empty frames without unknown wire fields.

Lifecycle timestamps and measured durations use protobuf `double` to preserve the SDK's JavaScript numbers, including fractional milliseconds. The current SDK uses `Date.now()` for these measurements; the wire format does not round fractional values. This differs from integer configuration timeouts and retry delays.

Lifecycle payloads preserve timestamps, durations, token addresses, encrypted values, clear-value results, transaction hashes, operation names, shield paths, approval steps and vault operations. Errors use the existing `SdkError` conversion, including its sanitization of unclassified errors. Event kinds, operations, shield paths, approval steps and vault operations use protobuf enums with an `UNSPECIFIED` zero value; the daemon maps the SDK unions exhaustively. Native lifecycle and progress decoders preserve unknown numeric enum values so newer kinds do not terminate a subscription. Optional payload fields retain presence. Schema changes are required when the SDK adds payload fields.

Wallet notifications come from `sdk.onWalletAccountChange`, after SDK chain switching and account cleanup. They preserve the order the SDK actually emits, including overlapping asynchronous account transitions. The adapter neither synthesizes an initial snapshot nor turns `UpdateAccount` into a cleanup barrier. The adapter subscribes through the typed wallet helper in the SDK internal entry point.

### Notifications and return values

Lifecycle, wallet and progress notifications do not block SDK orchestration. Native notification handlers run in delivery order and acknowledge completion. Handler errors are acknowledged without failing the SDK operation. A unary response can arrive before its notifications finish running locally. Unlike unknown notification payloads, unknown or missing reply outcomes are rejected with `INVALID_ARGUMENT` without acknowledging the delivery: the server cannot assume an unfamiliar outcome means completion. Native clients ignore stale-reply errors (`EVENT_DELIVERY_NOT_FOUND`) and terminate the subscription on other reply errors.

Progress has eight typed stages: encryption complete; transfer, approval, shield, wrap and unwrap submitted; finalizing; finalize submitted. Submitted stages normally carry transaction hashes. Clients preserve an absent optional hash, including for future progress kinds, and reject malformed hash bytes. The TypeScript [progress adapter](../packages/sdk-daemon/src/progress-callbacks.ts) is tested with callbacks passed directly into SDK operations; native Token operations are not exposed yet. It never infers progress from lifecycle events: unshield callbacks and similarly named events have different timing.

Return-valued callbacks such as batch decryption fallbacks are not part of this channel yet; they arrive with Token coverage.

### Cleanup and backpressure

The server permits at most 256 unacknowledged event deliveries; attempting another terminates the subscription with `EVENT_BACKPRESSURE`. Separately, signer, storage and event writers each allow 256 queued output frames while honoring HTTP/2 backpressure. Exceeding that output bound terminates the affected channel with `CALLBACK_BACKPRESSURE`; there is no silent event dropping or unbounded buffering. Native clients maintain bounded queues and fail on malformed correlation or queue overflow. Delivery order describes this subscription's emitted order, not a global ordering across SDK contexts.

Go `EventSubscription.Close` cancels queued and active callbacks; `SDKContext.Close` also closes the subscription. Go `SDKContext.StopEvents` also stops a subscription installed through `SDKConfig.Events`. Rust closes the channel and drops callback futures when the managed SDK closes or drops. Observe termination through Go `WaitChannelFailure(ctx, EventChannel)` or Rust `wait_channel_closed(CallbackChannel::Events)`. Go supports explicit reattachment; replacing a closed or failed subscription retries `EVENT_ATTACHED` for up to roughly one second while the server observes the old stream closing. An active subscription retains exclusive ownership; retries do not displace it. The caller's cancellation still applies. Rust applications build a new managed SDK. Neither client automatically replays operations or callbacks. Events emitted before attachment or while disconnected are not retained.

An event-channel failure clears pending notifications but does not cancel independent SDK work. Notification callbacks that ignore cancellation can delay their own cleanup in Go. Go recovers a handler panic as `CALLBACK_FAILED`; a Rust handler panic terminates the subscription. Avoid awaiting an operation that needs the same serialized notification handler from inside that handler.

Event transport errors include `EVENT_ATTACHED` for a duplicate attachment, `EVENT_ATTACH_TIMEOUT` when no context is attached in time, `EVENT_BACKPRESSURE` when the unacknowledged delivery bound is exceeded, `CALLBACK_BACKPRESSURE` when the output queue is full, `EVENT_ENCODING_FAILED` when an SDK notification cannot be encoded, and `EVENT_DELIVERY_NOT_FOUND` for a stale reply. Encoding failures terminate the channel with a safe message so listeners can detect lost delivery.

### Diagnostics

Subscriptions are opt-in and do not enable a logger. The native examples select event kinds and progress stages for diagnostics; they never log complete event objects. Decryption events contain plaintext results. Raw error messages, token/account addresses and arbitrary SDK logger metadata can also reveal application data.

Use the typed notification handler as your SDK diagnostics sink and select only the metadata your application needs. The default daemon writes SDK warn and error messages to stderr verbatim and never writes their structured data; info and debug messages are dropped. See the [event integration guide](../docs/gitbook/src/native/guides/observe-events.md).

## Signing and operation lifecycle

Every SDK operation has a context ID and a client-generated operation ID. Clients can submit concurrent calls; the runtime coordinates credential operations sharing a storage identity and signer or key scope. There is no process-wide busy rejection.

`SignerChannel` attaches to a signer-enabled context and acknowledges attachment before delivering actions. Each action includes operation/action IDs, the wallet account and exactly one `request`: SDK EIP-712 typed data or a `contract_write`. Replies require exactly one `result`: signature bytes, a 32-byte `transaction_hash`, an `execution_revert` (field 141; fields 140-159 are allocated to transactions) or a structured error; `SIGNING_REJECTED` represents wallet rejection. `typed_data_json` kept field 4 when it joined the `request` union, so existing frames decode unchanged; a native client that sets both variants now loses one on the wire instead of producing an ambiguous action.

`execution_revert` reports that the node rejected a simulated contract write before broadcast: nothing was sent. It carries the raw revert return data, which may be empty, and the adapter's own message. Native adapters never decode this data; the daemon decodes it against the request ABI. This is a certain failure like a structured error, not an uncertain one: no hash exists to reconcile.

Contract writes carry the destination, canonical calldata, ABI/function/arguments and optional value (32 big-endian bytes of wei) and gas (`uint64`). TypeScript encodes calldata; native wallets sign and broadcast it, then return the hash. The SDK owns receipt waiting and workflow continuation. Bigint arguments in JSON use decimal strings interpreted through the ABI; optional value/gas retain absence and explicit zero. See [native transaction setup and failure behavior](../docs/gitbook/src/native/guides/attach-wallet.md).

Cancellation frames stop pending wallet callbacks. Cancellation cannot undo a broadcast. An outstanding write whose channel disappears has an uncertain outcome; the bridge reports nonretryable `TRANSACTION_OUTCOME_UNKNOWN`. A reply whose result variant does not match the requested action reports the same uncertainty for writes and a signing failure for typed data. Account changes cancel old callbacks before publishing a new snapshot. Native adapters report an uncertain submission with its hash and do not block later writes, so reconcile the account before retrying. Unknown or stale replies receive an action-scoped error and do not cancel unrelated work. Clients do not automatically replay signing requests after reconnection.

A disconnected signer channel aborts operations waiting for its outstanding signing actions. The SDK context remains available for independent work. Go supports explicit signer reattachment; Rust applications recreate their managed SDK with the same storage binding. Closing the context ends its operations and SDK instance. Operation IDs do not provide durable resumption or exactly-once submission.

Cancellation does not roll back completed SDK storage changes. SDK work that cannot be interrupted may continue until it settles; credential mutation coordination remains held during that work. Go callers provide a cancellable context. Rust callers can cancel by dropping the operation future and can configure a deadline.

## Errors and transport limits

SDK errors retain their code, message, retryability and optional integer retry delay in seconds. Callback errors use the SDK's canonical retryability for fixed error codes; relayer-request failures retain per-instance retryability. Contract-write callback errors outside the SDK taxonomy, and `TRANSACTION_OUTCOME_UNKNOWN` from a wallet callback, survive the SDK's transaction error wrapper so native callers still see the broadcast outcome. The SDK also raises `TRANSACTION_OUTCOME_UNKNOWN` itself when it cannot read the receipt of a sent transaction. Unary RPCs carry these in `zama-error-code`, `zama-error-retryable` and `zama-error-retry-after-seconds` trailers. Batch items and signer messages use the corresponding `SdkError` fields. Use the SDK code for application decisions; gRPC status also represents transport failures.

Go exposes `RPCError` and preserves `status.Code`. Rust returns `ClientError`: `kind()` is derived from the gRPC status code, `sdk_error()` carries the `zama-error-*` trailer values, and the cause chain keeps the `tonic::Status`. Neither client retries SDK operations or signing requests automatically.

The server and both clients default to 4 MiB messages. Large batches and prefetched FHE encryption keys require a higher limit at both endpoints; prefetched keys are commonly about 50 MiB. Set `ZAMA_SDK_DAEMON_MAX_MESSAGE_BYTES` on the server and the matching Go `DialOptions.MaxMessageBytes` or Rust `Client::with_message_limit` above the encoded request size. Concurrent-stream, context and operation ceilings are optional deployment settings; there is no fixed 16-stream limit. Signer, storage and event channels each occupy an HTTP/2 stream. Writers honor stream backpressure rather than treating a temporarily full output buffer as failure.

RPC deadlines are independent of SDK relayer timeouts. Storage failures do not prevent unrelated metadata or public-decryption calls.

## Remaining API coverage

Token/WrappedToken operations and registry access are not exposed. SDK event subscriptions use the separate event channel. Executed on-chain delegation transactions are exposed through `DelegateDecryption`/`RevokeDelegation`; `PrepareTransaction`'s `delegate_decryption`/`revoke_delegation` kinds remain available separately for offline-prepared, self-signed delegation transactions. Injection of arbitrary JavaScript providers, loggers and SDK event callbacks remains outside this wire API. Native storage implementations are supported through the storage bridge. This is partial SDK coverage; the methods above delegate their SDK behavior rather than reconstructing token flows.

The native balance examples perform Ethereum contract reads in Alloy/go-ethereum and pass the resulting encrypted value to general decryption. The shared setup now accepts runtime/provider options, storage selection and optional credential protection before the encryption and balance steps, and its wallets include transaction adapters, now exercised by a real delegation grant/revoke step. Integration with `Token.balanceOf` and other token lifecycle steps remains deferred until those public native APIs are exposed. SDK-backed tests exercise credential reuse, restart behavior and the transaction callback meanwhile.

## Equivalence verification

Shared scenarios compare direct SDK calls with daemon calls using deterministic provider and relayer fixtures and real SDK credential/decryption logic. They compare values, errors and signer interactions across signerless calls, multiple contexts/accounts, direct and delegated permits, on-chain delegation grants and revocations, omitted options, acquisition/reuse/recovery, public proofs, batch failures, cancellation and concurrent reads.

Go and Rust wire tests cover typed values, callback correlation, rejection and deadlines. Native recovery tests use the production context factory and retain application-owned credentials across daemon runtime replacement. Daemon CI runs these checks without live wallet or RPC configuration. Live examples read encrypted balances using native Ethereum libraries, invoke general decryption, prepare and locally sign an operator revocation without broadcasting, then grant and revoke an on-chain delegation with two broadcast transactions; persistent reuse and restart scenarios remain in tests. Offline equivalence tests compare every preparation kind, omitted and explicit options, malformed encodings and provider failures against the direct SDK.

Encryption equivalence tests compare direct SDK calls and wire calls across input types, explicit binding addresses, timeout presence, SDK failures and cancellation. Native tests use the real SDK with a synthetic relayer that returns randomized encrypted values and a fixture proof. The relayer URL path of each test context selects its fixture scenario, and the TypeScript driver asserts the SDK-side inputs, addresses and timeout presence of every recorded call. Separate canonical backend checks exercise numeric rejection errors before network access. These fixtures do not verify live cryptographic proofs.

## Compatibility check

On pull requests that change the schema, CI runs `buf breaking` against the base branch. Findings are reported as a warning and in the job summary without failing the check; schema or tool errors fail it. A package move shows up only as a deleted file, so diff the moved file by hand.

## Regenerate bindings

Generated bindings ship with both clients. From the repository root:

```sh
pnpm daemon:generate
sh clients/go/generate.sh
cargo run --manifest-path clients/rust/Cargo.toml -p zama-sdk-codegen --locked
```

Use the [daemon contributor workflow](../CONTRIBUTING.md#daemon-and-native-clients) for build, generation, and test commands.
