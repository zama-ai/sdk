---
title: Offline
description: Build unsigned transactions for out-of-process signing - the offline counterpart of the atomic Token methods.
---

# Offline

`sdk.offline` builds unsigned transactions that the caller signs and broadcasts out-of-process. It works without a configured signer.

For the workflow (handoff, custody integration, multi-transaction batches), see the [Offline signing](../../guides/offline.md) guide.

## Import

Accessed as a namespace on the `ZamaSDK` instance:

```ts
import { ZamaSDK } from "@zama-fhe/sdk";

const sdk = new ZamaSDK(config); // signer optional
const prepared = await sdk.offline.prepare(request, options);
```

## Methods

### prepare

```ts
prepare<K extends TransactionKind>(
  request: Extract<PrepareTransactionRequest, { kind: K }>,
  options?: PrepareOptions,
): Promise<PreparedFor<K>>
```

Builds the unsigned transaction for `request` without signing or broadcasting. The return type narrows to the request's `kind`.

```ts
const prepared = await sdk.offline.prepare({
  kind: "ConfidentialTransfer",
  from: "0xCustodyWallet",
  token: "0xConfidentialToken",
  to: "0xRecipient",
  amount: 1000n,
});
```

Returns a `PreparedTransaction`. All three fields are JSON-safe, so the object crosses a process boundary as-is:

| Field        | Type              | Meaning                                                         |
| ------------ | ----------------- | --------------------------------------------------------------- |
| `kind`       | `TransactionKind` | the request kind, echoed back                                   |
| `from`       | `Address`         | transaction sender; the custodian picks the signing key with it |
| `unsignedTx` | `Hex`             | RLP-encoded unsigned EIP-1559 transaction, ready to sign        |

**Throws:**

- [`ConfigurationError`](errors.md#configurationerror) - invalid request, the provider's chain differs from the configured chain, or the provider's prepared transaction does not match the requested call (chain ID, target, calldata or value)
- [`EncryptionFailedError`](errors.md#encryptionfailederror) - encryption produced no result (encrypting kinds)
- [`DecryptionFailedError`](errors.md#decryptionfailederror) - fallback for an unclassified public-decryption failure (`FinalizeUnwrap`); classified failures preserve their specific [SDK error](./errors.md)
- [`DelegationExpirationTooSoonError`](errors.md#delegationexpirationtoosoonerror) / [`DelegationSelfNotAllowedError`](errors.md#delegationselfnotallowederror) / [`DelegationDelegateEqualsContractError`](errors.md#delegationdelegateequalscontracterror) - delegation guards (`DelegateDecryption`)
- [`TransactionRevertedError`](errors.md#transactionrevertederror) - gas estimation reverted, for example when `Wrap` is prepared before its approval mines
- [`GlobalHcuRateLimitExceededError`](errors.md#globalhcuratelimitexceedederror) / [`HcuCarriedDepthExceededError`](errors.md#hcucarrieddepthexceedederror) / [`HcuCallerNotAllowlistedError`](errors.md#hcucallernotallowlistederror) / [`HcuBlockLimitExceededError`](errors.md#hcublocklimitexceedederror) / [`HcuTransactionLimitExceededError`](errors.md#hcutransactionlimitexceedederror) - gas estimation hit the protocol's FHE compute (HCU) limits or allowlist

### preparePermit

```ts
preparePermit(request: PreparePermitRequest): Promise<PreparedPermit>
```

Builds the unsigned EIP-712 typed data for a decryption permit, without signing it — the offline counterpart to [`permits.grantPermit`](./ZamaSDK.md#permits-grantpermit). Hand `prepared.eip712` to an out-of-process signer for `eth_signTypedData_v4`, then pass the returned signature to [`permits.registerPermit`](./ZamaSDK.md#permits-registerpermit).

A permit is not a transaction: nothing is broadcast, and registering the signature is a local operation, not a relayer round-trip — so this is its own method rather than a `prepare()` request kind.

```ts
const prepared = await sdk.offline.preparePermit({
  signer: "0xCustodyWallet",
  contracts: ["0xConfidentialToken"],
});
```

`request` fields:

| Field          | Type        | Default                                       | Meaning                                        |
| -------------- | ----------- | --------------------------------------------- | ---------------------------------------------- |
| `signer`       | `Address`   | required                                      | address expected to sign the returned `eip712` |
| `contracts`    | `Address[]` | required, max 10 (see `batchPreparePermits`)  | contract addresses to authorize                |
| `delegator`    | `Address`   | none (self permit); must differ from `signer` | delegator address, for a delegated permit      |
| `durationDays` | `number`    | the SDK's configured `permitTTL`, max 365     | permit validity window in days                 |

Signer-optional, like `prepare`: `request.signer` is an explicit address, not a connected wallet account — resolving the transport key pair needs no configured signer. It is signer-offline, not network-offline: building the typed data still reads the chain's KMS signers context on-chain, so the provider must be reachable.

Returns a `PreparedPermit`. Every field is JSON-safe, so the object crosses a process boundary as-is:

| Field              | Type                     | Meaning                                                     |
| ------------------ | ------------------------ | ----------------------------------------------------------- |
| `version`          | `2`                      | permit format version (V2, unified)                         |
| `eip712`           | `SerializedPermitEip712` | the EIP-712 typed data to sign with `eth_signTypedData_v4`  |
| `signerAddress`    | `Address`                | checksummed `request.signer`                                |
| `delegatorAddress` | `Address \| undefined`   | delegator, for a delegated permit; absent for a self permit |

**Throws:**

- [`ConfigurationError`](errors.md#configurationerror) - `request.contracts` is empty or exceeds 10 addresses, `request.delegator` equals `request.signer` (self-delegation), or `request.durationDays` exceeds the permit maximum of 365 days
- [`KeyWrappingError`](errors.md#keywrappingerror) - the transport key pair could not be wrapped or unwrapped
- [`TransportKeyPairChangedError`](errors.md#transportkeypairchangederror) - a concurrent `permits.revokeTransportKeyPair()` rotated the transport key pair while this call was generating one

See [`permits.registerPermit`](./ZamaSDK.md#permits-registerpermit) for the second phase and its typed errors, and the [Offline signing guide](../../guides/offline.md#offline-permits) for the full workflow.

### batchPreparePermits

```ts
batchPreparePermits(request: PreparePermitRequest): Promise<PreparedPermit[]>
```

[`preparePermit`](#preparepermit) for any number of contracts. A permit holds at most 10, so the result has one `PreparedPermit` per chunk of 10 (a single element for 10 or fewer). Every element needs its own `eth_signTypedData_v4` signature; pass the `{ prepared, signature }` pairs to [`permits.batchRegisterPermits`](./ZamaSDK.md#permits-batchregisterpermits). Same `request` fields, guarantees, and errors as `preparePermit`, minus the 10-address limit.

```ts
const prepared = await sdk.offline.batchPreparePermits({
  signer: "0xCustodyWallet",
  contracts: tokenAddresses, // any length
});
```

## Parse a prepared permit

```ts
import { parsePreparedPermit } from "@zama-fhe/sdk";

const prepared = parsePreparedPermit(JSON.parse(serializedPermit));
```

`parsePreparedPermit(value: unknown): PreparedPermit` validates a decoded payload against the SDK's prepared-permit schema and normalizes its signer address. It also accepts V1 payloads (`version: 1`) prepared by an earlier SDK version. It throws `ConfigurationError` for an invalid shape.

This validates the payload's structure. Signature verification, expiration, chain matching, and transport-key checks happen during [`permits.registerPermit`](./ZamaSDK.md#permits-registerpermit).

## Request kinds

Each request is a discriminated union member on `kind`. `from` is always the transaction sender.

### Transfers and operators

- `{ kind: "ConfidentialTransfer"; from; token; to; amount: bigint }`
- `{ kind: "ConfidentialTransferFrom"; from; token; owner; to; amount: bigint }`
- `{ kind: "SetOperator"; from; token; operator; until: number }`

Amounts are cleartext; encryption happens during `prepare`. `ConfidentialTransferFrom` debits `owner` and requires `from` to be an approved operator. `SetOperator.until` is a required Unix timestamp: the offline payload is signed later, so no relative default is applied; pass a past value to revoke.

### Shield

- `{ kind: "TransferAndCall"; from; underlying; wrapper; amount: bigint; recipientData?: Hex }`
- `{ kind: "ApproveUnderlying"; from; underlying; spender; amount: bigint }`
- `{ kind: "Wrap"; from; wrapper; to; amount: bigint }`

`TransferAndCall` is the single-transaction shield for ERC-1363 underlyings; `recipientData` is the recipient as 20 raw bytes (not ABI-encoded), or `"0x"`/omitted to self-shield. `ApproveUnderlying` + `Wrap` is the two-transaction path; on this path, some underlyings such as USDT require an `amount: 0n` reset first when a non-zero allowance exists.

### Unshield

- `{ kind: "Unwrap"; from; token; to; amount: bigint }`
- `{ kind: "UnwrapAll"; from; token; to }`
- `{ kind: "FinalizeUnwrap"; from; wrapper; unwrapRequestIdOrAmount: Hex }`

`Unwrap` encrypts the amount; `UnwrapAll` uses the on-chain confidential balance instead. `FinalizeUnwrap` runs the public decryption during `prepare`; `unwrapRequestIdOrAmount` comes from the phase-1 receipt's `UnwrapRequested` event (`findUnwrapRequested`, see [Event decoders](./event-decoders.md)).

### Delegation

- `{ kind: "DelegateDecryption"; from; contractAddress; delegateAddress; expirationDate?: Date }`
- `{ kind: "RevokeDelegation"; from; contractAddress; delegateAddress }`

`expirationDate` must be at least 1 hour in the future; omit for permanent.

## PrepareOptions

Omitted fields fall back to live chain state:

| Field      | Type                                                     | Default                   |
| ---------- | -------------------------------------------------------- | ------------------------- |
| `nonce`    | `number`                                                 | pending transaction count |
| `gasLimit` | `bigint`                                                 | estimated                 |
| `fees`     | `{ maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }` | estimated                 |

`fees` carries both values in one object so they can only be pinned as a pair. Dependent transactions prepared before their predecessor mines must pin `nonce` and `gasLimit`; see the [batching warning](../../guides/offline.md#multi-transaction-flows) in the guide.

## Related

- [Offline signing guide](../../guides/offline.md) - the full workflow, including [offline permits](../../guides/offline.md#offline-permits)
- [GenericProvider](./GenericProvider.md) - `prepareTransaction`, the provider hook behind `prepare`
- [Event decoders](./event-decoders.md) - `findUnwrapRequested` and friends
- [WrappedToken](./WrappedToken.md) - the atomic shield/unshield counterparts
- [ZamaSDK](./ZamaSDK.md#permits-registerpermit) - `permits.registerPermit`, the second phase of the offline permit flow
