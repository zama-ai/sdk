---
title: Permit model
description: How EIP-712 signed permits authorize FHE decryption for specific contracts.
---

# Permit model

Decrypting an on-chain FHE ciphertext requires two things: a transport key pair (generated once, stored persistently: see [Security Model](./security-model.md#credential-storage)) and a **signed permit** that authorizes decryption for specific contract addresses. This page explains how permits work.

## What is a permit

A permit is an EIP-712 typed data signature from the user's wallet. It binds:

- A set of **contract addresses** (up to 10 per permit).
- A **chain ID**.
- A **start timestamp** and **duration** (derived from `permitTTL`).
- The **signer address**.
- An optional **delegator address** (for delegated decryption).

The relayer verifies this signature before re-encrypting any ciphertext. Without a valid permit covering the target contract, the relayer rejects the request.

## Key properties

- **Immutable**: the signed contract addresses are part of the EIP-712 payload and cannot be edited after signing.
- **Chunked**: each permit covers at most 10 contracts. When more are needed, the SDK chunks the addresses and requests one wallet signature per chunk.
- **Chain-scoped**: stored under `(signerAddress, chainId, delegatorAddress)`, so permits on Sepolia never collide with permits on Mainnet, and direct permits never collide with delegated ones.
- **Additive**: calling `permits.grantPermit()` with new contracts signs additional permits for the uncovered subset only. Existing permits remain valid and are not re-signed.
- **Time-bounded**: each permit records its creation timestamp and duration. Expired permits are pruned on next access.

## Lifecycle

### First visit

1. User connects wallet.
2. App calls `permits.grantPermit([contractA, contractB])`.
3. SDK checks storage: no permits cover these contracts yet.
4. SDK builds EIP-712 typed data (contract addresses, timestamp, duration) and requests a wallet signature.
5. Wallet signs → permit is stored (keyed by signer address, chain ID, and delegator).
6. Ready: subsequent decrypts reuse the stored permit silently.

### Returning visit

1. Page loads → SDK reads permits from storage.
2. The SDK checks each stored permit's signature locally (the first check of a session initializes the FHE backend) and removes permits that fail the check or have expired. If the check cannot run, for example because the FHE backend fails to initialize, the SDK keeps the stored permits, signs nothing and throws a [`PermitCheckUnavailableError`](../reference/sdk/errors.md#permitcheckunavailableerror).
3. If the remaining permits cover the requested contracts: ready, no wallet popup. Otherwise the SDK signs a permit for the uncovered contracts, as in [New contract coverage](#new-contract-coverage).

### New contract coverage

1. Decrypt request arrives for a contract not covered by existing permits.
2. SDK signs a new permit for the uncovered contracts only.
3. New permit is appended alongside existing ones: nothing is invalidated.

### Expiration

1. A permit's duration elapses (default: 30 days, configurable via `permitTTL`).
2. Permit is pruned from storage on next access.
3. The next decrypt for that contract set prompts a single wallet re-sign.
4. The transport key pair is not affected.

{% hint style="info" %}
Each permit records its start timestamp and duration at creation time. Changing `permitTTL` between sessions does not retroactively alter existing permits: they use their original duration.
{% endhint %}

## How additive permits work

Unlike a session model where re-authorizing replaces the previous authorization, permits are purely additive:

```ts
// Signs permits for all three contracts
await sdk.permits.grantPermit(["0xContractA", "0xContractB", "0xContractC"]);

// ContractA is already covered: only ContractD triggers a new signature
await sdk.permits.grantPermit(["0xContractA", "0xContractD"]);
```

This means users see fewer wallet popups over time. As they interact with more contracts, their permit coverage grows without invalidating earlier permits.

{% hint style="info" %}
Batch all contract addresses you expect to need into a single `permits.grantPermit()` call to minimize wallet popups. Each uncovered chunk of up to 10 contracts triggers one signature prompt.
{% endhint %}

## Wildcard (V2) permits

Everything above describes a permit scoped to a bounded, explicit list of up to 10 contract addresses. Every permit the SDK signs is a V2 (unified) permit. V2 adds one capability to that model, the **wildcard permit**. To request one, pass the exported `WILDCARD_PERMIT` sentinel instead of a contract list:

```ts
import { WILDCARD_PERMIT } from "@zama-fhe/sdk";

await sdk.permits.grantPermit(WILDCARD_PERMIT);
```

A wildcard permit covers every contract the signer is allowed to decrypt from, present and future, with a single wallet signature — including contracts the app doesn't know about yet at grant time. It's the same additive/reuse model as a normal permit: granting it again, or requesting decryption for any contract while a valid wildcard permit is in scope, never re-prompts.

A contract list also signs a V2 permit. `WILDCARD_PERMIT` changes only the scope: the permit covers every contract instead of the listed addresses. On a chain that isn't on protocol v0.14+ yet, both fail with `UnifiedPermitNotSupportedError`.

V1 permits that an earlier SDK version stored still decrypt until they expire.

To check whether a usable wildcard permit is stored, pass the same sentinel to `hasPermit` (or `hasDelegationPermit` for a delegation permit). Contract-scoped permits never satisfy this check, however many contracts they cover; an expired or revoked wildcard permit doesn't either. Checking an address list instead still reports `true` when a wildcard permit covers it.

```ts
const hasWildcard = await sdk.permits.hasPermit(WILDCARD_PERMIT);
```

A few things a wildcard permit does **not** change:

- **On-chain delegation is unaffected.** A wildcard permit only removes the need to enumerate contracts in the _permit_ — it has no bearing on `FHE.delegateUserDecryption()` grants, which remain required per-contract (or via a separate wildcard delegation on the ACL contract) for delegated decryption to work at all. Permit coverage and ACL delegation are two independent mechanisms.
- **Wildcard scope is opt-in, not inferred.** The SDK never signs a wildcard-scoped permit unless the caller explicitly asks for one — passing a large contract list to `grantPermit()` still signs a permit for exactly those contracts, never widened to "everything".
- **It's broader, so treat it with more care than a contract-scoped permit.** A wildcard permit signed with a long validity window is a standing grant to decrypt anything the signer owns until it expires — prefer a specific contract list unless your app genuinely needs unbounded coverage, and prefer a short `permitTTL` when you do use it.

### Smart-contract-wallet (ERC-1271) signers

A V2 permit's signature accepts a variable-length blob, not just a fixed-length EOA `ecrecover` signature — so a signer backed by a smart-contract wallet (a Safe multisig, for example) can sign one the same way an EOA does, through `grantPermit`, `preparePermit`/`registerPermit`, or a custody-signed offline permit. The underlying `@fhevm/sdk` checks the signature against the connected chain's `IERC1271.isValidSignature` as a **best-effort, precautionary check only** — the KMS runs the same verification and remains the sole authority on whether a permit is actually honored; a passing client-side check is not itself proof of validity, and a rejection surfaces here as a normal `SigningFailedError`.

## Revocation

Permits can be removed in two ways:

- **Selective**: `sdk.permits.revokePermits(["0xTokenA"])` removes permits touching those contracts on the current chain. Other permits are untouched, except a wildcard permit: a selective revoke always removes it, since it covers every contract.
- **Full wipe**: `sdk.permits.revokePermits()` removes all permits for the current signer across all chains and delegators. The transport key pair is not affected.

For a complete "log out" that also removes the transport key pair, use `sdk.permits.clear()`. See the [ZamaSDK reference](../reference/sdk/ZamaSDK.md#permits-revokepermits) for the full API.

Both of the above are **local-only**: they remove this SDK's own cached copy of a permit, but the permit itself — a self-contained, bearer-style EIP-712 signature — remains valid against the relayer directly until it expires. `sdk.permits.invalidateDecryptionSignatures(timestamp?)` is the one mechanism that's enforced on-chain/KMS-side, so it's the only one that actually stops an already-exfiltrated permit from working; use it on suspected key compromise or a multisig owner rotation. See [Security Model — Revocation](./security-model.md#revocation) for how all three revocation mechanisms compare.

### Two revocation tiers with a shared scope

Both `revokePermits()` and `clear()` are **signer-level**: they only ever act on the calling signer's own permits (and, for `clear()`, that signer's own key-pair slot). This holds even when `transportKeyPairScope` is configured: an end-user disconnecting never invalidates other signers sharing the scope's key pair, because the shared key pair was never stored under any individual signer's slot to begin with.

Invalidating the _shared_ key pair is a separate, operator-level operation: `sdk.permits.revokeTransportKeyPair(scopeId)`. It deletes the scope's key pair: no permit needs to be touched directly, and no wallet needs to be connected. `hasPermit`/`grantPermit` then treat every permit in the scope as stale on next access, though not via one single mechanism: immediately after the revoke, `hasPermit()` returns `false` because there's no stored key pair left to compare against; once some later caller regenerates a key for the scope, the old permits no longer match the new key, fail the signature check and are removed. Same end-user-visible outcome either way. Unlike other credential-store writes, this call is not best-effort: a storage failure rejects rather than being logged and swallowed, since a resolved promise here is expected to mean the key pair is actually gone. This is the primitive an operator reaches for on suspected compromise. This only stops the SDK from reissuing or reusing the key going forward; it does not revoke any permit already issued under it, which stays independently valid until its own `permitTTL` expiry. See [Security Model](./security-model.md#shared-tenant-scope-b2b2c-waas-operators) for the full explanation and when a shared scope makes sense.

Each client exposes the same four calls:

{% tabs %}
{% tab title="Core SDK" %}

```ts
await sdk.permits.revokePermits(["0xTokenA"]); // selective
await sdk.permits.revokePermits(); // full wipe
await sdk.permits.clear(); // log out
await sdk.permits.revokeTransportKeyPair("tenant-123"); // shared scope
```

{% endtab %}
{% tab title="Go" %}

```go
err := sdk.RevokePermits(ctx, []common.Address{tokenA}) // selective
err = sdk.RevokePermits(ctx, nil)                       // full wipe
err = sdk.ClearPermits(ctx)                             // log out
err = sdk.RevokeTransportKeyPair(ctx, "tenant-123")     // shared scope
```

{% endtab %}
{% tab title="Rust" %}

```rust
let permits = sdk.permits();
permits.revoke_permits(Some(&[token_a])).await?; // selective
permits.revoke_permits(None).await?; // full wipe
permits.clear().await?; // log out
permits.revoke_transport_key_pair("tenant-123").await?; // shared scope
```

{% endtab %}
{% endtabs %}

## Wallet account changes

By default, the SDK clears the previous account's credentials when the wallet state changes:

| Event                 | Effect on permits                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **Disconnect / lock** | All permits, the transport key pair, and the decrypt cache are cleared for the previous account                                            |
| **Account switch**    | Previous account's permits, transport key pair, and decrypt cache are cleared; the new account starts fresh                                |
| **Chain switch**      | Permits and the transport key pair are kept; permits are chain-scoped, so each chain keeps its own. The account's decrypt cache is cleared |

Set `clearCredentialsOnWalletChange: false` on `createConfig` to keep them instead. Permits and transport key pairs are stored per signer address, so one account can never read another's entries, and a permit is an EIP-712 signature the relayer only accepts from the address that signed it. Keeping them lets a multi-wallet user switch A → B → A without signing a new permit, and stops wallets that emit an empty account list on auto-lock (Rabby, Brave) from wiping credentials on every lock. Permits still expire on their own after `permitTTL` and transport key pairs after `transportKeyPairTTL`.

With the option off, handle sign-out yourself: call `sdk.permits.clear()` (or [`useClearCredentials`](../reference/react/useClearCredentials.md) in React) to remove the connected signer's transport key pair, permits, and decrypt cache. It needs a connected wallet account, so call it before the wallet disconnects. Once the wallet is gone, the SDK can no longer tell which account to clear.

See [ZamaSDK.onWalletAccountChange](../reference/sdk/ZamaSDK.md#onwalletaccountchange) for programmatic access to these transitions.

## Offline permits

The lifecycle above assumes a connected wallet signs `grantPermit`'s EIP-712 message in-process. Custody partners (HSMs, policy engines, out-of-process signers) cannot do that: `sdk.offline.preparePermit` builds the same EIP-712 typed data without signing it, and `sdk.permits.registerPermit` verifies and persists the signature once the custodian returns it. See the [Offline signing guide](../guides/offline.md#offline-permits) for the workflow.

`preparePermit` follows the same [version policy](#wildcard-v2-permits) as `grantPermit`: it prepares V2 permits, and `WILDCARD_PERMIT` requests a wildcard-scoped one. See [Offline wildcard (V2) permits](../guides/offline.md#offline-wildcard-v2-permits) for the offline-specific detail: V2 delegation isn't part of the signed message, so a delegated request carries it on the prepared payload instead.

## Related

- [Security Model](./security-model.md): transport key pair storage, threat model, and trust assumptions
- [Configuration](../guides/configuration.md#5-optional-configure-ttls-credential-cleanup-and-event-listener): `transportKeyPairTTL` and `permitTTL` settings
- [ZamaSDK](../reference/sdk/ZamaSDK.md): `permits.grantPermit()`, `permits.revokePermits()`, `permits.clear()` API
