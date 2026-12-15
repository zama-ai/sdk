---
title: Wallet & exchange integration
description: How wallets, exchanges, and custodians support ERC-7984 confidential tokens with the Zama SDK or through a custody provider, and which guide covers each flow.
---

# Wallet & exchange integration

{% hint style="info" %}
Available in the Core SDK and React SDK.
{% endhint %}

This page is for wallets, exchanges, and custodians that support [ERC-7984 confidential tokens](https://eips.ethereum.org/EIPS/eip-7984), whether you build on the Zama SDK or integrate through a custody provider. You don't run any FHE infrastructure: the SDK talks to the Relayer for you. Each section below points to the guide that covers the flow and adds what matters for custody and exchange setups.

## Pick your setup

| You're building                                              | Start with                                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| A browser or extension wallet                                | [Quick start](quick-start.md), then [Web extensions](../guides/web-extensions.md)       |
| An exchange or server backend                                | [Node.js backend](../guides/node-js-backend.md)                                         |
| A custody platform that signs out of process (HSM, policies) | [Offline signing](../guides/offline.md)                                                 |
| A Go or Rust service                                         | [Go & Rust overview](../native/README.md) (the daemon and its clients are experimental) |

## Integrate through a provider

These custody and integration providers already support Zama confidential tokens, so a wallet, exchange, or custodian can build on them instead of implementing every flow with the Zama SDK.

- **Dfns** (custody and wallet infrastructure): Dfns wallets send ERC-7984 transfers, and decrypt balances and transfer amounts for each token where the wallet has [delegated decryption](../guides/delegated-decryption.md) to Dfns. See [Dfns: Confidential tokens (ERC-7984)](https://docs.dfns.co/networks/evm#confidential-tokens-erc-7984).
- **Yield.xyz** (Earn API and widget): builds the transactions for deposits, withdrawals, and cancellations on Zama confidential vaults. Your app encrypts amounts with the Zama SDK, [shields](../guides/shield-tokens.md) plain tokens first, and signs and broadcasts the transactions the API returns. See [Yield.xyz: Zama confidential vaults](https://docs.yield.xyz/guides/zama).

## Before mainnet

- **Get a Relayer API key.** The Zama-hosted mainnet Relayer needs one. See [Relayer API keys](../guides/relayer-api-keys.md).
- **Test on Sepolia first.** See [Network presets](../reference/sdk/network-presets.md) for what each preset includes.
- **Develop locally** on a cleartext chain. See [Local development](../guides/local-development.md).
- **On a backend, pass persistent storage.** The Node default is in-memory, so a restart loses every permit (users sign again) and the saved unwrap hash of any unshield in flight (it can no longer be resumed). See [`GenericStorage`](../reference/sdk/GenericStorage.md) for a Redis-backed example.

## Wrapped tokens

A native confidential token is ERC-7984 from the start. A wrapped confidential token holds a standard ERC-20 in a wrapper contract, and the underlying ERC-20 comes back on unshield.

Treat a wrapped token as fungible with its underlying ERC-20: a USDT deposit and a cUSDT deposit credit the same balance. Each deposit and withdrawal maps to one flow:

- **ERC-20 deposit**: credit the balance, and shield if you need the funds in confidential form.
- **Confidential deposit**: credit the balance, no conversion.
- **ERC-20 withdrawal**: unshield, then send the ERC-20.
- **Confidential withdrawal**: send the confidential token.

To find the wrapper for an ERC-20, use the on-chain wrappers registry instead of a hardcoded list: `sdk.registry.getConfidentialToken` or `useConfidentialTokenAddress`, and `listPairs` or `useListPairs` for every registered pair. See [Shield tokens](../guides/shield-tokens.md#1-create-a-wrapped-token-instance) and the [`WrappersRegistry` reference](../reference/sdk/WrappersRegistry.md).

{% hint style="warning" %}
A wrapper can be revoked. Treat `isValid: false` or a `null` result as no wrapper for that token.
{% endhint %}

A wrapper usually has fewer decimals than its underlying ERC-20, and its `rate()` converts between the two. See [Amounts and decimals](../guides/shield-tokens.md#amounts-and-decimals) for the rule, rounding, and how to read both values.

## Display balances

A balance is an encrypted value. To read it, the user signs an EIP-712 permit once, and the SDK reuses it until it expires (see [Permit model](../concepts/permit-model.md)).

{% hint style="warning" %}
Trigger the first permit signature from a user action, such as a "View balance" button, not on page load.
{% endhint %}

See [Check balances](../guides/check-balances.md) for single and batch reads, and for pre-authorizing several contracts at once. A custodian reading balances on a customer's behalf uses [Delegated decryption](../guides/delegated-decryption.md).

## Detect deposits

Index `ConfidentialTransfer` events on the token, then decrypt each amount as the recipient. See [Decrypt values from event logs](../guides/decrypt-from-event-logs.md).

## Send and withdraw

- **Transfer**: `Token.confidentialTransfer` or `useConfidentialTransfer`. See [Transfer privately](../guides/transfer-privately.md).
- **Transfer to a contract that reacts to it**: `confidentialTransferAndCall` or `useConfidentialTransferAndCall`. See [Transfer into a contract](../guides/transfer-privately.md#transfer-into-a-contract-receiver-hook).
- **Shield (ERC-20 to confidential)**: `WrappedToken.shield`. It picks ERC-1363 `transferAndCall` or `approve` + `wrap` on its own ([shielding paths](../guides/shield-tokens.md#shielding-paths)). Pass the `to` option to credit another address. See [Shield tokens](../guides/shield-tokens.md).
- **Unshield (confidential to ERC-20)**: `WrappedToken.unshield`. The request burns the encrypted amount, and the finalize step pays out the ERC-20 once the amount is publicly decrypted. One SDK call runs both. In a withdrawal pipeline, resume an interrupted unshield with `resumeUnshield` or [`useResumeUnshield`](../reference/react/useResumeUnshield.md). See [Unshield tokens](../guides/unshield-tokens.md).
- **Operators**: an operator can move any amount of the holder's tokens until its approval expires, with `confidentialTransferFrom` or [`useConfidentialTransferFrom`](../reference/react/useConfidentialTransferFrom.md). Ask the user for an expiry, show the risk, and make revoking one tap. Check an approval with `token.isOperator` or [`useConfidentialIsOperator`](../reference/react/useConfidentialIsOperator.md). See [Operator approvals](../guides/operator-approvals.md), including [Revoke an operator](../guides/operator-approvals.md#7-revoke-an-operator).

{% hint style="warning" %}
**Avoid double sends.** When a transaction was broadcast but its receipt can't be read, the SDK throws `TransactionOutcomeUnknownError`. The transaction may have been mined. Look up `error.txHash` before you retry, or a withdrawal can go out twice. See [Handle errors](../guides/handle-errors.md), and [Resolve uncertain transaction outcomes](../native/guides/uncertain-transaction-outcomes.md) for Go and Rust.
{% endhint %}

## UI and UX recommendations

- **Caching**: offer a refresh action. See [Balance caching](../guides/check-balances.md#3-balance-caching).
- **Permissions**: show which contracts a permit covers and when it expires.
- **Indicators**: mark encrypted amounts with a distinct icon. Don't show `0` for a value the user hasn't decrypted.
- **Underlying asset**: show amounts in the underlying asset's units (users think in USDT, not in cUSDT base units), with its name and symbol next to the confidential token.
- **Failure modes**: tell a rejected signature, a missing ACL grant, and an expired permit apart, and offer a recovery action for each. See [Handle errors](../guides/handle-errors.md).

## Security notes for custodians

- **Decrypted values are stored in cleartext** in the configured storage. Protect that store like any other balance data.
- **Encrypt secrets at rest on a headless deployment.** The `transportKeyPairDerivationSecret` constructor option encrypts the transport key pair in storage, and tags cached decrypted values so the SDK discards entries someone tampered with. Browsers reject it.
- **Shared-tenant setups** (wallet as a service): `transportKeyPairScope` lets every signer in a tenant share one transport key pair.

See [Security model](../concepts/security-model.md) for the trust assumptions and storage details.

## Further reading

- [OpenZeppelin Confidential Contracts](https://docs.openzeppelin.com/confidential-contracts): ERC-7984 transfer variants, receiver callbacks, and operator semantics.
- [`Token` reference](../reference/sdk/Token.md): balances, transfers, and operators.
- [`WrappedToken` reference](../reference/sdk/WrappedToken.md): shield and unshield.
- [`WrappersRegistry` reference](../reference/sdk/WrappersRegistry.md): lookups and pair listing.
