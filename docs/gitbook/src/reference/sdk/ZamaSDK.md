---
title: ZamaSDK
description: Entry point for all confidential contract operations.
---

# ZamaSDK

Entry point for all confidential contract operations: creates tokens, manages permits, and coordinates the relayer and signer.

## Import

```ts
import { ZamaSDK } from "@zama-fhe/sdk";
```

## Usage

{% tabs %}
{% tab title="viem" %}

```ts
import { createConfig } from "@zama-fhe/sdk/viem";
import { ZamaSDK } from "@zama-fhe/sdk";
import { web } from "@zama-fhe/sdk/web";
import { sepolia, mainnet } from "@zama-fhe/sdk/chains";

const config = createConfig({
  chains: [sepolia, mainnet],
  publicClient,
  walletClient,
  relayers: { [sepolia.id]: web(), [mainnet.id]: web() },
});

const sdk = new ZamaSDK(config);
```

{% endtab %}
{% tab title="custom signer" %}

```ts
import { createConfig, ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { node } from "@zama-fhe/sdk/node";
import { sepolia } from "@zama-fhe/sdk/chains";

const config = createConfig({
  chains: [sepolia],
  signer: myCustomSigner, // GenericSigner
  provider: myCustomProvider, // GenericProvider
  storage: memoryStorage,
  relayers: { [sepolia.id]: node() },
});

const sdk = new ZamaSDK(config);
```

{% endtab %}
{% endtabs %}

{% hint style="warning" %}
`ZamaConfig` is a branded type: always obtain it via `createConfig()` (or an adapter-specific factory like `createConfig` from `@zama-fhe/sdk/viem`). Do not construct the config object by hand.
{% endhint %}

## createConfig options

All options below are passed to `createConfig()`, which validates them and returns a `ZamaConfig` for the `ZamaSDK` constructor.

### chains

`readonly FheChain[]`

FHE chain configurations. At least one chain is required. Use built-in presets from `@zama-fhe/sdk/chains`.

```ts
import { sepolia, mainnet } from "@zama-fhe/sdk/chains";

const config = createConfig({
  chains: [sepolia, mainnet],
  // ...
});
```

### relayers

`Record<number, RelayerConfig>`, one entry per chain in `chains`, keyed by chain id

Per-chain relayer factories. A chain in `chains` without an entry fails `createConfig` with a `ConfigurationError`. An entry whose chain is not in `chains` is unused: `createConfig` warns through your `logger` and ignores it.

```ts
import { web } from "@zama-fhe/sdk/web";

const config = createConfig({
  chains: [sepolia],
  relayers: { [sepolia.id]: web() },
  // ...
});
```

### provider / signer

Created automatically by adapter-specific `createConfig` (viem, ethers, wagmi). For the generic `createConfig` from `@zama-fhe/sdk`, pass a `GenericProvider` and optionally a `GenericSigner`. Omit the signer for read-only usage (indexers, SSR). Signer-dependent operations throw `SignerNotConfiguredError` when invoked without a signer.

### storage

`GenericStorage | undefined`

Persists the encrypted transport key pair across sessions. Use `indexedDBStorage` (browser), `memoryStorage` (tests), or `asyncLocalStorage` (Node.js servers). Defaults to `indexedDBStorage` in browsers, `memoryStorage` elsewhere.

### permitStorage

`GenericStorage | undefined`

Optional dedicated storage for permits. Defaults to `storage`. Use this to keep permits out of long-lived storage (e.g. IndexedDB for transport key pair, memory for permits) for high-security flows.

### transportKeyPairTTL

`number | undefined`

Transport key pair validity duration in seconds. Default: `2592000` (30 days). Must be a positive integer. After expiry, the next decrypt prompts a wallet signature to regenerate the key pair.

### permitTTL

`number | undefined`

Permit lifetime in days. Default: `30`. Controls how long each signed EIP-712 permit remains valid.

### clearCredentialsOnWalletChange

`boolean | undefined`

Wipe the previous account's transport key pair, permits, and decrypt cache whenever the connected account changes or disconnects (account switch, empty account list, disconnect). Default: `true`. Set to `false` to keep them: credentials are stored per signer address, so a user switching A → B → A then reuses A's permits and cached decrypts without signing again. Permits expire after `permitTTL` and transport key pairs after `transportKeyPairTTL`; cached decrypts stay until [`permits.clear`](#permits-clear) or [`permits.revokePermits`](#permits-revokepermits) runs. With the option off, call [`permits.clear`](#permits-clear) in your sign-out flow while the wallet is still connected.

```ts
const config = createConfig({
  chains: [sepolia],
  walletClient,
  relayers: { [sepolia.id]: web() },
  clearCredentialsOnWalletChange: false, // keep permits across account switches
});
```

### transportKeyPairScope

`string | undefined`

Opt-in shared-tenant scope for Wallet-as-a-Service / B2B2C operators managing many end-user wallets from one operator-controlled key store. An opaque identifier (typically a tenant ID): every signer configured with the same scope shares one transport key pair instead of one per signer. Permits stay per-signer regardless of scope. Default: `undefined` (one transport key pair per signer).

```ts
const config = createConfig({
  chains: [sepolia],
  publicClient,
  walletClient,
  relayers: { [sepolia.id]: web() },
  transportKeyPairScope: "tenant-123", // opaque identifier, e.g. your tenant ID
  storage: myPersistentStorage, // must be shared across every signer in this scope
});
```

Sharing only works when every signer in the scope reads and writes the same storage instance. See [Security Model](../../concepts/security-model.md#shared-tenant-scope-b2b2c-waas-operators) for the tradeoff, and [`permits.warmTransportKeyPairScope`](#permits-warmtransportkeypairscope) / [`permits.revokeTransportKeyPair`](#permits-revoketransportkeypair) for the scope's lifecycle.

### registryTTL

`number | undefined`

How long cached registry results remain valid, in seconds. Default: `86400` (24 hours). Must be a non-negative integer.

### onEvent

`ZamaSDKEventListener | undefined`

Lifecycle event callback for debugging and telemetry. Events never carry private keys, permit signatures, or ZK proofs, but `DecryptEnd`/`DecryptError` do carry decrypted cleartext values (see below), so avoid logging full event payloads for those two if your logging pipeline isn't already trusted with plaintext.

```ts
const config = createConfig({
  chains: [sepolia],
  publicClient,
  walletClient,
  relayers: { [sepolia.id]: web() },
  onEvent: ({ type, tokenAddress, ...rest }) => {
    console.debug(`[zama] ${type}`, rest);
  },
});
```

#### Events

Every event extends a common shape (an optional `tokenAddress`, a `timestamp`, and, for multi-phase operations like unshield, a shared `operationId`), plus fields specific to its `type`:

| Event                                                                                                                                                                                | Fires when                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EncryptStart` / `EncryptEnd` / `EncryptError`                                                                                                                                       | An FHE encryption begins, succeeds, or fails.                                                                                                                                                                                                                                                                                                                                                  |
| `DecryptStart` / `DecryptEnd` / `DecryptError`                                                                                                                                       | A decryption begins, succeeds, or fails: `DecryptEnd`/`DecryptError` carry decrypted cleartext values; see [`decryption.decryptValues`](#decryption-decryptvalues) for the full walkthrough and code samples.                                                                                                                                                                                  |
| `PermitError`                                                                                                                                                                        | `grantPermit`, `grantDelegationPermit`, or `registerPermit` fails, but not every failure of these methods: transport-key-pair issues (`TransportKeyPairChangedError`, `KeyWrappingError`) are deliberately excluded from this event.                                                                                                                                                           |
| `TransactionError`                                                                                                                                                                   | `submitTransaction` itself rejects: before broadcast (estimation, validation, or a wallet that switched account or chain since the checks), while waiting for the receipt, or when the mined receipt reports a revert (`receipt.status === "reverted"`). `error` is a `SigningRejectedError` when the user rejects the transaction in the wallet.                                              |
| `ShieldSubmitted`, `TransferSubmitted`, `TransferFromSubmitted`, `SetOperatorSubmitted`, `ApproveUnderlyingSubmitted`, `WrapSubmitted`, `UnwrapSubmitted`, `FinalizeUnwrapSubmitted` | The corresponding write transaction is submitted: each carries the transaction's `txHash`.                                                                                                                                                                                                                                                                                                     |
| `VaultSubmitted`                                                                                                                                                                     | A vault write is submitted: carries the `txHash`, the address of the contract the transaction calls as `tokenAddress` (the batcher, the router, or the token for a join sent as a token transfer), and `vaultOperation` (`join`, `quit`, `claim`, `dispatchBatch`, `finalize`, or `routerJoin` for a multi-vault join). See [Vault deposits and redemptions](../../guides/vaults/deposits.md). |
| `DelegationSubmitted` / `RevokeDelegationSubmitted`                                                                                                                                  | A delegation grant or revoke transaction is submitted: see [Delegation events](./delegation.md#events).                                                                                                                                                                                                                                                                                        |
| `UnshieldPhase1Submitted` / `UnshieldPhase2Started` / `UnshieldPhase2Submitted`                                                                                                      | The two-phase unshield flow's request and finalize steps progress.                                                                                                                                                                                                                                                                                                                             |

`TransactionError` and `PermitError` usually carry the same classified error your `await` also throws or rejects with, so you can wire similar handling into telemetry, but don't assume they always match exactly. One documented exception: the unwrap request was already finalized, for example by another tab or account. The SDK then emits `TransactionError` with the raw `TransactionRevertedError` or `TransactionOutcomeUnknownError` from the failed finalize. `unshield()`, `unshieldAll()`, `resumeUnshield()` and `finalizeUnwrap()` translate it into the more specific [`UnshieldAlreadyFinalizedError`](./errors.md#unshieldalreadyfinalizederror) before it reaches your `await`.

```ts
import { ZamaSDKEvents, type TransactionErrorEvent, type PermitErrorEvent } from "@zama-fhe/sdk";

const config = createConfig({
  chains: [sepolia],
  publicClient,
  walletClient,
  relayers: { [sepolia.id]: web() },
  onEvent: (event) => {
    if (event.type === ZamaSDKEvents.TransactionError) {
      const { operation, error } = event as TransactionErrorEvent;
      console.error(`[zama] ${operation} failed:`, error);
    }
    if (event.type === ZamaSDKEvents.PermitError) {
      const { operation, error } = event as PermitErrorEvent;
      console.error(`[zama] ${operation} failed:`, error);
    }
  },
});
```

`TransactionError.operation` is one of the write operations (`transfer`, `wrap`, `unwrap`, `finalizeUnwrap`, `delegateDecryption`, and others); `PermitError.operation` is `grantPermit`, `grantDelegationPermit`, or `registerPermit`. See [`SigningRejectedError`](./errors.md#signingrejectederror) and [`SigningFailedError`](./errors.md#signingfailederror) for the shapes `PermitError.error` most commonly carries.

### telemetry

`"header" | "query" | "off" | boolean | undefined`

How the SDK usage labels (SDK version, package layer, runtime, adapter, and high-level operation) travel on relayer requests. `"header"` (default) sends them as `x-zama-sdk-*` headers. `"query"` sends them as `zama_sdk_*` query parameters instead, for proxies that rebuild the request headers. `"off"` sends nothing. `true` and `false` are still accepted and mean `"header"` and `"off"`. The labels carry no end-user data; a self-hosted relayer simply ignores them. See [SDK usage telemetry](../../guides/telemetry.md) for exactly what is sent.

```ts
const config = createConfig({
  chains: [sepolia],
  publicClient,
  walletClient,
  relayers: { [sepolia.id]: web() },
  telemetry: "query",
});
```

### runtime

`FhevmRuntimeConfig | undefined`

Global `@fhevm/sdk` runtime config: WASM asset loading, threading, module versions, and a process-wide fallback relayer `auth`. See [Configuration: tune FHE runtime performance and behavior](../../guides/configuration.md#8-optional-tune-fhe-runtime-performance-and-behavior) for the full field-by-field walkthrough and defaults.

{% hint style="warning" %}
**Applied once per process.** The underlying `@fhevm/sdk` runtime is a process-wide singleton, set by the first `createConfig` call. A later `createConfig` in the same process cannot reconfigure it: the original configuration stays in effect and a warning is logged instead.
{% endhint %}

`runtime.logger` is not forwarded: pass your logger via `createConfig`'s top-level [`logger`](#logger) instead. `runtime.auth` is a process-wide fallback relayer authentication, forwarded to `@fhevm/sdk` as-is; see [Authentication](../../guides/authentication.md) for the auth methods.

### logger

`GenericLogger | undefined`

Optional logger for SDK diagnostics: a minimal four-level interface (`error`/`warn`/`info`/`debug`) that `console` and common logging libraries (pino, winston, an OpenTelemetry `DiagLogger`) satisfy directly. The SDK is silent by default and never bundles a logging library. See [Configuration: supply a logger](../../guides/configuration.md#7-optional-supply-a-logger) for level conventions.

```ts
const config = createConfig({
  chains: [sepolia],
  publicClient,
  walletClient,
  relayers: { [sepolia.id]: web() },
  logger: console,
});
```

## Constructor options

The `ZamaSDK` constructor takes the resolved `ZamaConfig` plus an optional second argument for options that apply to the SDK instance rather than the shared config:

```ts
const sdk = new ZamaSDK(config, {
  transportKeyPairDerivationSecret: process.env.ZAMA_DERIVATION_SECRET,
});
```

### transportKeyPairDerivationSecret

`string | Uint8Array | undefined`

Encrypts the transport private key before every write, for headless environments with no secure storage backend to delegate to (a CLI tool, an agent, a bare-metal box). Default: `undefined`: the transport key pair is stored in plaintext, and at-rest security is delegated to the `storage` backend. Rejected outside a headless environment (a browser or React Native constructor throws `ConfigurationError`), since those already have a secure default (IndexedDB, a platform keychain) that this option would only weaken.

See [Configuration: wrap the transport key pair at rest](../../guides/configuration.md#10-optional-wrap-the-transport-key-pair-at-rest-headless-environments) for environment-by-environment guidance and [Security Model](../../concepts/security-model.md#wrapped-at-rest-transportkeypairderivationsecret) for the mechanism and entropy requirements.

## Properties

### registry

`WrappersRegistry` (readonly)

Auto-configured wrappers registry instance. Shares the SDK's provider, the chains' registry addresses and token lists, and `registryTTL`. Prefer this over `createWrappersRegistry()` to benefit from a single shared cache.

```ts
const pairs = await sdk.registry.listPairs({ page: 1 });
const result = await sdk.registry.getConfidentialToken(erc20Address);
```

## Methods

### createToken

`(address: Address) => Token`

Creates a [`Token`](Token.md) instance for an ERC-7984 confidential token. Supports balance reads, encrypted transfers, operator approvals, and delegated decryption.

```ts
const token = sdk.createToken("0xConfidentialToken");
```

### createWrappedToken

`(address: Address) => WrappedToken`

Creates a [`WrappedToken`](WrappedToken.md) instance for an ERC-7984 ERC-20 wrapper. Adds wrapper-specific operations (shield, unshield, allowance) on top of the base `Token` API. The address is the wrapper contract itself: the wrapper IS the confidential token.

```ts
const wrappedToken = sdk.createWrappedToken("0xWrapper");
```

### createWrappersRegistry

`(registryAddresses?: Record<number, Address>) => WrappersRegistry`

Creates a wrappers registry instance for listing and looking up confidential token pairs. Registry addresses come from built-in defaults, configured chain definitions, and optional overrides passed to this method. Token list URLs come from the configured chains.

```ts
// Mainnet / Sepolia: resolved automatically
const registry = sdk.createWrappersRegistry();

// Hardhat or custom chain: override per chain for this registry instance
const registry = sdk.createWrappersRegistry({ [31337]: "0xYourRegistry" });

const confidentialToken = await registry.getConfidentialToken(usdcAddress);
```

### permits.grantPermit

`(contractAddresses: Address[]) => Promise<void>`

Pre-authorize contract addresses for decryption. Signs permits only for contracts not already covered by existing permits. Subsequent [`decryption.decryptValues`](#decryption-decryptvalues) calls whose encrypted values span the covered set proceed without a wallet prompt. Stored permits are checked first, the same way as in [`hasPermit`](#permits-haspermit). When that check cannot run, the call throws a [`PermitCheckUnavailableError`](errors.md#permitcheckunavailableerror) and signs nothing. When the transport key pair is invalid, the SDK evicts it and throws an [`InvalidTransportKeyPairError`](errors.md#invalidtransportkeypairerror); the next call generates a new key pair. When the wallet switches to another account before a signature prompt, the call throws a [`WalletAccountChangedError`](errors.md#walletaccountchangederror); permits already signed stay stored.

```ts
// Sign once for three tokens, then decrypt individually
await sdk.permits.grantPermit([cUSDT, cDAI, cWETH]);
const a = await sdk.decryption.decryptValues([{ encryptedValue: h1, contractAddress: cUSDT }]);
const b = await sdk.decryption.decryptValues([{ encryptedValue: h2, contractAddress: cDAI }]);
```

### permits.hasPermit

`(contractAddresses: Address[] | WildcardPermit) => Promise<boolean>`

Checks whether the current signer already has stored permits covering every requested contract address. Pass `WILDCARD_PERMIT` instead of a list to check whether a usable [wildcard permit](../../concepts/permit-model.md#wildcard-v2-permits) is stored: contract-scoped permits never satisfy it, however many contracts they cover. The SDK checks each stored permit's signature locally and removes the ones that are expired or fail the check. The first check initializes the FHE backend. It does not prompt the wallet. It returns `false` when the SDK has no signer, no usable permit covers the addresses, or the transport key pair is invalid. The SDK evicts an invalid key pair, so the next grant generates a new one. It rejects with a [`PermitCheckUnavailableError`](errors.md#permitcheckunavailableerror) when the check cannot run, and then removes nothing.

```ts
const hasPermit = await sdk.permits.hasPermit([cUSDT, cDAI]);
if (!hasPermit) {
  showAuthorizeButton();
}
```

```ts
import { WILDCARD_PERMIT } from "@zama-fhe/sdk";

const hasWildcard = await sdk.permits.hasPermit(WILDCARD_PERMIT);
```

Use this for UI state. `sdk.permits.grantPermit()` is already idempotent and skips the wallet prompt when a covering permit exists.

### permits.grantDelegationPermit

`(delegator: Address, contractAddresses: Address[]) => Promise<void>`

Signs and stores a delegated-decryption permit for contracts that the connected signer will decrypt on behalf of `delegator`. The on-chain delegation must already exist and have propagated before delegated decryption succeeds. Stored permits are checked first and failures are thrown the same way as in [`grantPermit`](#permits-grantpermit): a [`PermitCheckUnavailableError`](errors.md#permitcheckunavailableerror) when the check cannot run (nothing is signed), an [`InvalidTransportKeyPairError`](errors.md#invalidtransportkeypairerror) when the transport key pair is invalid (it is evicted), and a [`WalletAccountChangedError`](errors.md#walletaccountchangederror) when the wallet switches to another account before a signature prompt.

```ts
await sdk.permits.grantDelegationPermit(delegator, [cUSDT]);
```

### permits.hasDelegationPermit

`(delegator: Address, contractAddresses: Address[] | WildcardPermit) => Promise<boolean>`

Checks whether the current signer has stored delegated-decryption permits for `delegator` and every requested contract. Pass `WILDCARD_PERMIT` to check for a usable wildcard delegation permit for `delegator`. It runs the same check as `permits.hasPermit`: it returns `false` for an invalid transport key pair, which it evicts, and rejects with the same errors. It checks only the stored permit, not the on-chain delegation.

```ts
const ready = await sdk.permits.hasDelegationPermit(delegator, [cUSDT]);
const readyForAll = await sdk.permits.hasDelegationPermit(delegator, WILDCARD_PERMIT);
```

### permits.registerPermit

`(prepared: PreparedPermit, signature: Hex) => Promise<void>`

Verify and persist the signature an out-of-process signer produced for an [`offline.preparePermit`](#offline-preparepermit) payload, the second phase of the offline permit flow. No wallet account required: the permit is scoped by `prepared.signerAddress` and, for a delegated permit, the delegator address embedded in the signature-verified `eip712`, not a connected signer. Idempotent: registering the same `(prepared, signature)` pair more than once (e.g. a retried webhook delivery) replaces the stored entry instead of duplicating it.

```ts
const prepared = await sdk.offline.preparePermit({ signer: custodyAddress, contracts: [cUSDT] });
const signature = await custody.signTypedData(prepared.eip712);
await sdk.permits.registerPermit(prepared, signature);
```

**Throws:**

- [`ConfigurationError`](errors.md#configurationerror) - `prepared` doesn't match the `PreparedPermit` shape (e.g. it crossed a process boundary and was corrupted)
- [`PreparedPermitChainMismatchError`](errors.md#preparedpermitchainmismatcherror) - the chain embedded in `prepared.eip712` doesn't match the currently active chain
- [`PreparedPermitExpiredError`](errors.md#preparedpermitexpirederror) - the permit's validity window has already elapsed
- [`TransportKeyPairChangedError`](errors.md#transportkeypairchangederror) - no transport key pair is stored for `prepared.signerAddress`, or it no longer matches the public key `prepared.eip712` was built against (e.g. a TTL expiry or eviction in between); call `preparePermit` again
- [`SigningFailedError`](errors.md#signingfailederror) - the signature is invalid or malformed

See the [Offline reference](./Offline.md#preparepermit) for `preparePermit`'s request/response shape and the [Offline signing guide](../../guides/offline.md#offline-permits) for the full workflow.

### permits.batchRegisterPermits

`(permits: SignedPreparedPermit[]) => Promise<void>`

[`registerPermit`](#permits-registerpermit) for every [`offline.batchPreparePermits`](#offline-batchpreparepermits) payload, each paired with its `signature`. Every permit is verified before any is stored, so a permit that fails verification leaves the store untouched. Storing stays best-effort, like `registerPermit`: a failed store write is logged, not thrown. Throws `ConfigurationError` for an empty list, and otherwise whatever `registerPermit` throws for the first failing permit; with more than one permit, the error message is prefixed with that permit's position (`permits[i]: …`).

```ts
const prepared = await sdk.offline.batchPreparePermits({
  signer: custodyAddress,
  contracts: tokenAddresses,
});
const signed = await Promise.all(
  prepared.map(async (p) => ({ prepared: p, signature: await custody.signTypedData(p.eip712) })),
);
await sdk.permits.batchRegisterPermits(signed);
```

### decryption.decryptValues

`(inputs: DecryptInput[], options?: RelayerRequestOptions & { type?: FheTypeName }) => Promise<Record<EncryptedValue, ClearValue>>`

{% hint style="info" %}
Renamed from `decryption.userDecrypt` (then briefly `decryptValuesFromPairs`) to align with the Zama glossary and the SDK's single-entrypoint design (prerelease rename). If you were on an old name, update call sites to `decryptValues`.
{% endhint %}

Decrypt one or more FHE encrypted values. Returns cached values when available, only calling the relayer for uncached inputs. Results are written through the SDK's internal CachingService so subsequent calls for the same inputs return instantly.

Inputs from different contracts can be mixed: they are grouped by `contractAddress`, and each group is sent to the relayer as one or more requests (up to 5 concurrently): a group is automatically split into multiple chunked requests when its cumulative cleartext-bit cost would exceed the KMS gateway's per-request budget, so an oversized batch for one contract still succeeds instead of being rejected. Zero encrypted values (32 zero bytes) resolve to `0n`, or the zero of `type` (see [Expected FHE type](#expected-fhe-type)), without hitting the relayer.

When the relayer is actually called, permits are resolved from the contract addresses of the full input set (including cached and zero entries), ensuring a stable permit scope regardless of which entries happen to be cached. If every entry is zero or already cached, no permits are needed and no wallet prompt is shown.

```ts
const values = await sdk.decryption.decryptValues([
  { encryptedValue: balance, contractAddress: cUSDT },
  { encryptedValue: flag, contractAddress: myContract },
]);
console.log(values[balance]); // 1000n
```

#### Expected FHE type

Pass `type` to state the FHE type every input must have. The result is then typed for it, so you don't check the clear values yourself:

```ts
const values = await sdk.decryption.decryptValues(
  [{ encryptedValue: balance, contractAddress: cUSDT }],
  { type: "euint64" },
);
const amount: bigint = values[balance];
```

| `type`                                  | Clear value type        | Zero encrypted value                         |
| --------------------------------------- | ----------------------- | -------------------------------------------- |
| `"ebool"`                               | `boolean`               | `false`                                      |
| `"euint8"`, `"euint16"`, `"euint32"`    | `number`                | `0`                                          |
| `"euint64"`, `"euint128"`, `"euint256"` | `bigint`                | `0n`                                         |
| `"eaddress"`                            | `Address` (checksummed) | `0x0000000000000000000000000000000000000000` |

The SDK reads each encrypted value's FHE type from the value itself, before any cache read or relayer call. If one is of another type, the call throws [`EncryptedValueTypeMismatchError`](errors.md#encryptedvaluetypemismatcherror) and decrypts nothing. Without `type`, the result stays `ClearValue` and zero encrypted values resolve to `0n`. One `type` applies to every input of the call: decrypt values of different types in separate calls.

To observe decryption lifecycle, subscribe to SDK events (`DecryptStart`, `DecryptEnd`, `DecryptError`) via the `onEvent` config. Events fire only when the relayer is actually called: the all-zero and fully-cached paths return silently.

The `onEvent` callback is a single function, so for multi-listener observability you can bridge it into a standard event bus. Pick whichever matches your runtime:

{% tabs %}
{% tab title="Browser (CustomEvent)" %}

```ts
import {
  ZamaSDK,
  ZamaSDKEvents,
  type DecryptEndEvent,
  type DecryptErrorEvent,
} from "@zama-fhe/sdk";

const config = createConfig({
  chains: [sepolia],
  publicClient,
  walletClient,
  relayers: { [sepolia.id]: web() },
  onEvent: (event) => {
    window.dispatchEvent(new CustomEvent(event.type, { detail: event }));
  },
});
const sdk = new ZamaSDK(config);

window.addEventListener(ZamaSDKEvents.DecryptEnd, (e: CustomEvent<DecryptEndEvent>) => {
  const { durationMs, encryptedValues, result } = e.detail;
  console.log(`Decrypted ${encryptedValues.length} value(s) in ${durationMs}ms`);
  // result is Record<EncryptedValue, ClearValue>: look up a specific value
  for (const v of encryptedValues) {
    console.log(`${v} → ${result[v]}`);
  }
});

window.addEventListener(ZamaSDKEvents.DecryptError, (e: CustomEvent<DecryptErrorEvent>) => {
  const { error, durationMs, encryptedValues } = e.detail;
  console.error(
    `Decryption failed after ${durationMs}ms for ${encryptedValues.length} value(s):`,
    error,
  );
});
```

{% endtab %}

{% tab title="Node (EventEmitter)" %}

```ts
import { EventEmitter } from "node:events";
import {
  ZamaSDK,
  ZamaSDKEvents,
  type DecryptEndEvent,
  type DecryptErrorEvent,
} from "@zama-fhe/sdk";

const emitter = new EventEmitter();

const config = createConfig({
  chains: [sepolia],
  publicClient,
  walletClient,
  relayers: { [sepolia.id]: node() },
  onEvent: (event) => emitter.emit(event.type, event),
});
const sdk = new ZamaSDK(config);

emitter.on(ZamaSDKEvents.DecryptEnd, ({ durationMs, encryptedValues, result }: DecryptEndEvent) => {
  console.log(`Decrypted ${encryptedValues.length} value(s) in ${durationMs}ms`);
  // result is Record<EncryptedValue, ClearValue>: look up a specific value
  for (const v of encryptedValues) {
    console.log(`${v} → ${result[v]}`);
  }
});

emitter.on(
  ZamaSDKEvents.DecryptError,
  ({ error, durationMs, encryptedValues }: DecryptErrorEvent) => {
    console.error(
      `Decryption failed after ${durationMs}ms for ${encryptedValues.length} value(s):`,
      error,
    );
  },
);
```

{% endtab %}
{% endtabs %}

{% hint style="info" %}
This is the SDK-level entry point for user decryption: a single method that takes a list of value/contract **pairs** and decrypts them with the connected wallet's credentials (the Zama glossary splits this into `decryptValue`/`decryptValues`/`decryptValuesFromPairs`; the SDK intentionally exposes just one). It is distinct from [`decryptPublicValues`](#decryption-decryptpublicvalues) (public decryption of values marked publicly decryptable, with no user authentication). In React, use [`useDecryptValues`](../react/useDecryptValues.md) which wraps `sdk.decryption.decryptValues` with TanStack Query semantics.
{% endhint %}

### decryption.decryptPublicValues

`(encryptedValues: EncryptedValue[], options?: RelayerRequestOptions & { type?: FheTypeName }) => Promise<Record<EncryptedValue, ClearValue>>`

Decrypt one or more FHE encrypted values marked publicly decryptable on-chain. No signer, transport key pair, or permit is required.

Returns cached values from `storage` when available and only calls the relayer for uncached values. Zero encrypted values (32 zero bytes) resolve to `0n`, or the zero of `type` (see [Expected FHE type](#expected-fhe-type)), without hitting the relayer. If you need a KMS proof to pass to a contract, call [`decryptPublicValuesWithProof`](#decryption-decryptpublicvalueswithproof) instead.

`options` accepts a per-call `signal` and `timeout`, and an optional `type` that checks and types the values as described in [Expected FHE type](#expected-fhe-type). Throws [`RelayerRequestFailedError`](errors.md#relayerrequestfailederror) if the relayer rejects the request, and [`DecryptionFailedError`](errors.md#decryptionfailederror) if decryption fails, `signal` is already aborted, or the relayer returns a different number of clear values than requested.

```ts
const values = await sdk.decryption.decryptPublicValues([totalSupply]);
console.log(values[totalSupply]); // 1000000n
```

### decryption.decryptPublicValuesWithProof

`(encryptedValues: EncryptedValue[], options?: RelayerRequestOptions) => Promise<DecryptPublicValuesWithProofResult>`

Decrypt one or more FHE encrypted values marked publicly decryptable on-chain and return the KMS decryption proof for on-chain verification (for example `finalizeUnwrap`). No signer, transport key pair, or permit is required.

Because a proof only verifies for the exact list of values it was issued for, this method never reads the cache and calls the relayer for every non-empty list. It still writes each decrypted clear value to `storage` for later [`decryptPublicValues`](#decryption-decryptpublicvalues) calls.

Returns `{ clearValues, abiEncodedClearValues, decryptionProof }`. `options` accepts a per-call `signal` and `timeout`. Throws [`RelayerRequestFailedError`](errors.md#relayerrequestfailederror) if the relayer rejects the request, and [`DecryptionFailedError`](errors.md#decryptionfailederror) if decryption fails or the response does not match the requested encrypted values.

```ts
const { clearValues, abiEncodedClearValues, decryptionProof } =
  await sdk.decryption.decryptPublicValuesWithProof([encryptedValue]);
```

### onWalletAccountChange

`(listener: (change: WalletAccountChange) => void) => () => void`

Subscribe to wallet account transitions (connect, disconnect, account change, chain change). Returns an unsubscribe function. Each transition carries `previous` and `next` wallet account objects (`{ address, chainId }`).

```ts
const unsubscribe = sdk.onWalletAccountChange(({ previous, next }) => {
  if (!next) console.log("Wallet disconnected");
  else console.log(`Switched to ${next.address} on chain ${next.chainId}`);
});
```

### permits.revokePermits

`(contracts?: Address[]) => Promise<void>`

Remove signed permits for the current signer. With a contract list, removes permits on the current chain whose payload touches any listed address. Without arguments, removes all permits across all chains and delegators. The transport key pair is not affected.

```ts
await sdk.permits.revokePermits(["0xTokenA"]); // current chain only
await sdk.permits.revokePermits(); // all permits, all chains
```

### permits.clear

`() => Promise<void>`

Wipe the transport key pair **and** cascade-delete every permit for the current signer. Use for "log out" flows.

```ts
await sdk.permits.clear();
```

### permits.warmTransportKeyPair

`() => Promise<void>`

Best-effort transport key pair prefetch for the connected signer: an optional latency optimization. Decrypt and permit flows remain correct without it, since they lazily create the transport key pair when needed. Silently no-ops when no signer is configured or no wallet account is connected yet.

```ts
await sdk.permits.warmTransportKeyPair();
```

Not for pre-warming a shared `transportKeyPairScope`: this method's wallet-account precondition doesn't apply to a scope-wide key, and would silently no-op exactly when an operator is most likely calling it (no end-user connected yet). Use [`permits.warmTransportKeyPairScope`](#permits-warmtransportkeypairscope) instead.

### permits.warmTransportKeyPairScope

`(scopeId: string) => Promise<void>`

Pre-warm the shared transport key pair for a [`transportKeyPairScope`](../../concepts/security-model.md#shared-tenant-scope-b2b2c-waas-operators). Storage-only, operator-level action: no wallet account or signer needs to be connected, unlike `permits.warmTransportKeyPair()`.

```ts
await sdk.permits.warmTransportKeyPairScope("tenant-123");
```

`scopeId` must match the configured `transportKeyPairScope`, guarding against warming the wrong scope by mistake; throws `ConfigurationError` otherwise.

### permits.revokeTransportKeyPair

`(scopeId: string) => Promise<void>`

Revoke the shared transport key pair for a `transportKeyPairScope`: the operator-level counterpart to [`permits.warmTransportKeyPairScope`](#permits-warmtransportkeypairscope), for use on suspected key compromise. Deletes the shared key pair; every permit in the scope embeds its public key, so they're all treated as stale on next access.

```ts
await sdk.permits.revokeTransportKeyPair("tenant-123");
```

This does not revoke any permit already issued under the key: a permit is a self-contained, bearer-style EIP-712 signature the relayer accepts independently of this call, and one exfiltrated alongside the key remains usable until its own `permitTTL` expiry regardless of this call. `scopeId` must match the configured scope; throws `ConfigurationError` otherwise. Signer-level [`permits.clear`](#permits-clear) never touches the shared key pair: it only ever wipes the calling signer's own permits.

### permits.invalidateDecryptionSignatures

`(timestamp?: Date) => Promise<TransactionResult>`

Invalidate every decryption signature the connected signer has signed for the current chain before `timestamp`, via `ACL.invalidateDecryptionSignaturesBefore`. Call it on each chain you use. Any decryption request whose permit predates the new cutoff is rejected by the KMS Connector afterward: the recourse when a permissive/wildcard permit or its signing key is compromised, or on a multisig (ERC-1271/Safe) owner rotation. Call this on every multisig signer rotation and on suspected signing-key compromise.

```ts
await sdk.permits.invalidateDecryptionSignatures(); // invalidate everything up to now
await sdk.permits.invalidateDecryptionSignatures(new Date("2026-01-01")); // invalidate up to a specific time
```

On success, this signer's locally-stored permits for the current chain are cleared automatically — they would now only fail against the KMS Connector, so there's nothing to gain by keeping them cached.

This is a different mechanism from [ACL delegation revocation](./delegation.md#revokedelegation) (revoking a _delegate's_ access) and from the KMS-context-revocation recovery the decrypt path self-heals from automatically (a _protocol-side_ rotation). This is the caller invalidating their own past signatures. Throws `InvalidationTimestampTooLowError` if the timestamp is not later than the account's current cutoff, and `InvalidationTimestampInFutureError` if it is in the future.

### delegations

`sdk.delegations` manages on-chain decryption delegation through the ACL contract:

- `delegateDecryption({ contractAddress, delegateAddress, expirationDate? })`
- `revokeDelegation({ contractAddress, delegateAddress })`
- `isActive({ contractAddress, delegatorAddress, delegateAddress })`
- `getExpiry({ contractAddress, delegatorAddress, delegateAddress })`

See the [Delegations reference](./delegation.md) for the full API and propagation notes.

### offline.prepare

`sdk.offline.prepare(request, options?)`

Builds an unsigned transaction that the caller signs and broadcasts out-of-process (institutional custody, HSMs). Works without a configured signer.

See the [Offline reference](./Offline.md) for the request kinds and options, and the [Offline signing guide](../../guides/offline.md) for the workflow.

### offline.preparePermit

`sdk.offline.preparePermit(request)`

Builds the unsigned EIP-712 typed data for a decryption permit, without signing it: the offline counterpart to [`permits.grantPermit`](#permits-grantpermit). Hand the result to an out-of-process signer, then pass the returned signature to [`permits.registerPermit`](#permits-registerpermit). Works without a configured signer.

See the [Offline reference](./Offline.md#preparepermit) for the request/response shape and typed errors, and the [Offline signing guide](../../guides/offline.md#offline-permits) for the workflow.

### offline.batchPreparePermits

`sdk.offline.batchPreparePermits(request)`

[`preparePermit`](#offline-preparepermit) for any number of contracts: returns one `PreparedPermit` per 10 contracts, each needing its own signature. Pass the signed pairs to [`permits.batchRegisterPermits`](#permits-batchregisterpermits). See the [Offline reference](./Offline.md#batchpreparepermits).

### dispose

`() => void`

Releases the SDK-owned resources: unsubscribes from signer lifecycle events (disconnect, account change, chain change) and releases the relayer backends' resources (an encrypt worker, if one is running). Work already in flight finishes, and the instance remains usable: a later operation re-acquires what it needs, respawning the encrypt worker on the next encryption.

```ts
sdk.dispose();
```

### terminate

`() => void`

Full cleanup: calls `dispose()`, then also disposes the signer adapter's own event subscriptions. Call when the SDK is no longer needed. Like `dispose()`, it leaves the instance usable: a later operation re-acquires what it needs.

```ts
sdk.terminate();
```

## Related

- [Token](./Token.md): read/write token operations
- [WrappedToken](./WrappedToken.md): ERC-7984 ERC-20 wrapper operations (shield, unshield, allowance)
- [WrappersRegistry](./WrappersRegistry.md): on-chain token wrappers registry
- [Configuration guide](../../guides/configuration.md): relayer, signer, and storage setup
