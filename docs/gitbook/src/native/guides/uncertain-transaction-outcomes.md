---
description: Reconcile uncertain transaction outcomes observed by Go and Rust applications.
---

# Resolve uncertain transaction outcomes

Check your application's transaction records before repeating an SDK write that timed out, was cancelled, or lost its wallet connection.

{% hint style="warning" %}
Cancellation stops waiting; it cannot reverse a broadcast. A failed operation or a closed signer channel does not prove that no transaction was sent.
{% endhint %}

Record every transaction hash in your wallet's write path, together with the account, chain, nonce, and operation.

| Result                                                                                 | Next action                                                                    |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `SIGNING_REJECTED`                                                                     | Request another wallet action only after user approval                         |
| `SIGNING_FAILED` or `CHAIN_MISMATCH` before broadcast                                  | Correct the wallet or provider configuration                                   |
| `TRANSACTION_REVERTED`                                                                 | Inspect the revert and fix its cause before submitting another write           |
| `GLOBAL_HCU_RATE_LIMIT_EXCEEDED`                                                       | Nothing was sent; wait for the suggested delay if present, then simulate again |
| `HCU_CARRIED_DEPTH_EXCEEDED`                                                           | Nothing was sent; wait for the suggested delay if present, then simulate again |
| `HCU_CALLER_NOT_ALLOWLISTED`                                                           | Nothing was sent; do not retry until the contract is on the allowlist          |
| `HCU_BLOCK_LIMIT_EXCEEDED`                                                             | Nothing was sent; submit again in a later block                                |
| `HCU_TRANSACTION_LIMIT_EXCEEDED`                                                       | Nothing was sent; split the work into smaller transactions                     |
| `TRANSACTION_REPLACED`                                                                 | The wallet cancelled or replaced the write; it never ran                       |
| `TRANSACTION_OUTCOME_UNKNOWN`                                                          | Reconcile the recorded hash and account transactions before submitting again   |
| Transport failure or cancellation after the wallet received the write                  | Treat the outcome as uncertain, whatever the error code                        |
| Cancellation, deadline, account change, or context close before the wallet received it | The operation fails with `CANCELLED`; nothing was sent                         |

`TRANSACTION_OUTCOME_UNKNOWN` also covers a transaction whose receipt the SDK could not read. Even when no hash reached the daemon, it covers a closed signer channel, an invalid wallet reply, and a cancellation after the wallet received the write.

The SDK operation returns only an error code and message, not the hash. In Go, the built-in adapter exposes the hash as `BroadcastUncertainError.Hash` inside your wallet callback, so record it there.

Once a built-in adapter starts sending, cancellation does not interrupt the send. A process crash can still happen before you record the outcome. Check both pending and mined transactions for the account before issuing another write; the pending nonce alone cannot tell a lost send from an accepted one.

To restore a closed signer channel, see [Recover from disconnections](recover-from-disconnections.md). To sign outside the SDK operation entirely, use [Offline signing](../../guides/offline.md).
