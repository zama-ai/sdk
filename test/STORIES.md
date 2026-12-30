# User stories

Each acceptance criterion has an ID. Every e2e test says why it exists with at least one tag: `@story:<ID>` for a criterion below, or `@guard:<ID>` for a row in [`INVARIANTS.md`](INVARIANTS.md). Tag only the criteria the test asserts. A test for a fixed bug tags the criterion whose behavior broke. If no criterion fits, write one or delete the test.
In Claude Code, a Stop hook and the `pre-push-review` skill run `pnpm test:stories` (needs `pnpm build:sdk`, and `pnpm examples:install` once). It fails when an e2e test has none of these tags, a tag names nothing, no Playwright config runs a spec file, a criterion line does not parse or repeats an ID, or a status below disagrees with the tags.

Status: `covered` (a test that is not declared skipped tags it), `gap` (no test yet), `not-in-browser` (needs a runtime the e2e lanes do not have).

## S-CONFIG: configure the SDK in an app

- S-CONFIG-1 [gap]: Given a wagmi app with `ZamaProvider` and `cleartext()` on a local chain, when the app is built with Next.js or Vite and loads, then SDK hooks resolve without SSR or bundling errors.
- S-CONFIG-2 [covered]: Given a production relayer (`web()`), when the first encrypt runs, then the SDK fetches `/v2/keyurl`, downloads the FHE key and CRS and verifies them against `KMSGeneration`.
- S-CONFIG-3 [covered]: Given the wallet is on a chain the config does not serve, when it connects, then the app explains it and reads nothing from that chain.
- S-CONFIG-4 [gap]: Given a Node backend with `node()` and `asyncLocalStorage`, when two requests run concurrently, then their credentials and permits do not leak.
- S-CONFIG-5 [not-in-browser]: Given a web extension with `chromeSessionStorage`, when the browser restarts, then session permits are gone and the keypair survives.
- S-CONFIG-6 [gap]: Given telemetry is on (default) or off, when an SDK call hits the relayer, then the telemetry headers are sent or omitted.
- S-CONFIG-7 [gap]: Given a shared transport key pair (B2B2C) or a wrapped key pair at rest, when signers change, then decrypts still work.

## S-CONNECT: wallet connection, chain and account changes

- S-CONNECT-1 [covered]: Given no injected wallet, when the user clicks Connect, then the app shows "No Ethereum wallet found".
- S-CONNECT-2 [covered]: Given an authorized wallet, when the page loads or the user connects, then the main screen shows.
- S-CONNECT-3 [covered]: Given the wallet is on an unsupported chain, when the user switches (picker or in-wallet `chainChanged`), then the app reaches the main screen; a switch that fails shows a message.
- S-CONNECT-4 [covered]: Given balances shown on chain A, when the chain changes to B, then A's values are not shown on B.
- S-CONNECT-5 [gap]: Given account A has decrypted balances and a permit, when the wallet switches to account B, then A's balances are hidden and B must sign its own permit.
- S-CONNECT-6 [covered]: Given a connected wallet, when the user disconnects, then the app returns to the connect screen and no decrypted value remains on screen.

## S-SHIELD: shield ERC-20 into confidential tokens

- S-SHIELD-1 [covered]: Given a wrapper whose underlying is not ERC-1363 and enough ERC-20, when the user shields N, then approve + wrap run (2 tx), confidential balance +N, ERC-20 -N.
- S-SHIELD-2 [covered]: Given a wrapper whose underlying implements ERC-1363, when the user shields N, then one `transferAndCall` tx moves N.
- S-SHIELD-3 [covered]: Given `shield(N, { to: R })`, when it completes, then R's confidential balance is +N.
- S-SHIELD-4 [covered]: Given N > ERC-20 balance, when the user shields, then `InsufficientERC20BalanceError` and no tx.
- S-SHIELD-5 [gap]: Given `approvalStrategy: "max"` or `"skip"`, when the user shields, then the allowance is max or no approve is sent.
- S-SHIELD-6 [gap]: Given an existing allowance >= N, when the user shields, then no extra approve tx is sent.
- S-SHIELD-7 [covered]: Given any wrapper, when the app calls `isPayable()`, then it predicts the route `shield` will take.
- S-SHIELD-8 [covered]: Given the manual escape hatch, when the user approves the underlying then wraps, then the balance moves and the allowance query refreshes.
- S-SHIELD-9 [covered]: Given an allowance < N, when the user wraps N, then `InsufficientAllowanceError` before signing.
- S-SHIELD-10 [gap]: Given shield callbacks or an SDK event listener, when a shield runs, then `ShieldSubmittedEvent` / callbacks fire once each.

## S-UNSHIELD: unshield (two-phase)

- S-UNSHIELD-1 [covered]: Given confidential balance >= N, when the user unshields N, then unwrap, proof and finalize run; confidential -N, ERC-20 +N.
- S-UNSHIELD-2 [covered]: Given progress callbacks, when an unshield runs, then `onUnwrapSubmitted`, `onFinalizing`, `onFinalizeSubmitted` fire in that order.
- S-UNSHIELD-3 [covered]: Given N > confidential balance and the default balance check, when the user unshields, then `InsufficientConfidentialBalanceError` before any tx.
- S-UNSHIELD-4 [covered]: Given a confidential balance, when the user runs unshield-all, then the confidential balance is 0 and ERC-20 grows by the old balance.
- S-UNSHIELD-5 [covered]: Given the low-level primitives, when the user calls `unwrap`/`unwrapAll` then `finalizeUnwrap`, then the balance moves; finalize is disabled before phase 1.
- S-UNSHIELD-6 [gap]: Given an unwrap request already finalized by another tab or account, when the SDK finalizes, then `UnshieldAlreadyFinalizedError`, balances refresh, the pending entry is cleared.

## S-RESUME: resume an interrupted unshield

- S-RESUME-1 [covered]: Given an unshield interrupted after the unwrap tx (tab closed), when the user reopens the app, then `usePendingUnshield` returns the unwrap hash.
- S-RESUME-2 [covered]: Given a pending unwrap hash, when the user clicks resume, then finalize runs, the entry is cleared and balances are correct.
- S-RESUME-3 [covered]: Given a stored entry that is already finalized on-chain, when pending unshields are read, then the entry is cleared and no prompt shows.
- S-RESUME-4 [gap]: Given the unwrap tx is pending, dropped or replaced, when the user resumes, then `UnwrapNotMinedError` and the entry is kept.
- S-RESUME-5 [gap]: Given several interrupted unshields on one token, when the user resumes repeatedly, then they resolve oldest first.

## S-TRANSFER: confidential transfer

- S-TRANSFER-1 [covered]: Given balance >= N, when the user transfers N to R, then sender -N and R +N.
- S-TRANSFER-2 [covered]: Given N > balance and `skipBalanceCheck`, when the user transfers, then the tx succeeds and moves an encrypted 0.
- S-TRANSFER-3 [covered]: Given N > balance and the default pre-flight check, when the user transfers, then `InsufficientConfidentialBalanceError` and no tx.
- S-TRANSFER-4 [covered]: Given a malformed recipient, when the user transfers, then an error and no tx.
- S-TRANSFER-5 [gap]: Given a transfer receipt, when sender or recipient decrypts the `ConfidentialTransfer` event amount, then it equals the moved amount (0 when clamped).

## S-TRANSFERFROM: operator transfer

- S-TRANSFERFROM-1 [covered]: Given holder H approved operator O, when O calls transferFrom(H, R, N), then H -N.
- S-TRANSFERFROM-2 [covered]: Given no approval, when a third party calls transferFrom, then an error and no balance change.
- S-TRANSFERFROM-3 [covered]: Given the holder calls transferFrom on its own funds, then the balance moves.

## S-TRANSFERCALL: transfer into a contract (receiver hook)

- S-TRANSFERCALL-1 [covered]: Given a receiver that accepts, when the user calls transferAndCall, then the balance moves.
- S-TRANSFERCALL-2 [covered]: Given a receiver hook that reverts, when the user calls transferAndCall, then `TransactionRevertedError` surfaces.
- S-TRANSFERCALL-3 [gap]: Given a receiver that returns false, when the tx mines, then the amount is refunded and the balance is unchanged.
- S-TRANSFERCALL-4 [covered]: Given transferFromAndCall, then the balance moves.

## S-OPERATOR: operator approvals

- S-OPERATOR-1 [covered]: Given a holder, when it sets operator O, then `isOperator(O)` is true.
- S-OPERATOR-2 [covered]: Given a custom expiry, when time passes it, then `isOperator` is false.
- S-OPERATOR-3 [covered]: Given an operator, when the holder revokes it, then `isOperator` is false.
- S-OPERATOR-4 [covered]: Given any holder, then the holder is its own operator.

## S-BALANCE: decrypt and show the confidential balance

- S-BALANCE-1 [covered]: Given a wallet page, when it loads, then balances are masked until the user reveals, then exact values show.
- S-BALANCE-2 [covered]: Given no permit, when the user first reveals, then exactly one EIP-712 signature is requested and later reads are silent.
- S-BALANCE-3 [covered]: Given a decrypted balance, when the page reloads and the user reveals again, then the value comes from the cache without a relayer call.
- S-BALANCE-4 [covered]: Given a shield, transfer or unshield, when the user reveals, then the new balance shows (cache keyed by handle).
- S-BALANCE-5 [covered]: Given a revealed balance, when the user hides, then it is masked.
- S-BALANCE-6 [covered]: Given an account that never held the token, when its balance is read, then 0 without a relayer call.
- S-BALANCE-7 [covered]: Given several tokens, when the user reveals, then all balances decrypt in one batch.
- S-BALANCE-8 [covered]: Given the permit prompt, when the user rejects it, then `SigningRejectedError`, balances stay masked, and a retry works.
- S-BALANCE-9 [gap]: Given a mutation in the same mounted page, when it succeeds, then balance queries invalidate without navigation.

## S-DECRYPT: decrypt arbitrary encrypted values

- S-DECRYPT-1 [covered]: Given a handle the user may decrypt, when `useDecryptValues` runs, then the clear value shows.
- S-DECRYPT-2 [covered]: Given a publicly decryptable handle from an event log, when `useDecryptPublicValues` runs, then the clear value shows.
- S-DECRYPT-3 [gap]: Given a handle the user is not allowed to decrypt, when the user decrypts, then a typed error (`NotEntitledError`/`DecryptionFailedError`).
- S-DECRYPT-4 [covered]: Given a public value already decrypted on this device, when the app decrypts it again (also after a reload), then the value shows without a relayer call.
- S-DECRYPT-5 [gap]: Given a handle and a stated FHE type, when the app decrypts it, then the value comes back as that type's JS value (a zero handle gives the type's zero), and a handle of another type fails with `EncryptedValueTypeMismatchError` before any relayer call.

## S-ENCRYPT: encrypt inputs

- S-ENCRYPT-1 [covered]: Given a contract and user, when the app encrypts a value, then the handles and proof are accepted on-chain.
- S-ENCRYPT-2 [covered]: Given offload on, when a heavy encrypt runs, then the main thread stays responsive.
- S-ENCRYPT-3 [covered]: Given strict offload and an unloadable worker, then `EncryptOffloadUnavailableError`.
- S-ENCRYPT-4 [covered]: Given auto offload and an unloadable worker, then a warning and calling-thread fallback.
- S-ENCRYPT-5 [covered]: Given a Vite or Next build, then the bundler emits and serves the worker chunk same-origin.
- S-ENCRYPT-6 [covered]: Given the hosted relayer, when a real encrypt runs, then a real input proof is produced.
- S-ENCRYPT-7 [gap]: Given the relayer refuses or fails the input proof (4xx/5xx/timeout), when the app encrypts, then `EncryptionFailedError`/`RelayerRequestFailedError` with correct `isRetryable`.

## S-PERMIT: permits and credentials lifecycle

- S-PERMIT-1 [covered]: Given a fresh browser, then `hasPermit` is false.
- S-PERMIT-2 [covered]: Given several tokens, when the user grants permits, then `hasPermit` is true for all.
- S-PERMIT-3 [covered]: Given permits, when the user revokes some or all, then `hasPermit` is false after reload.
- S-PERMIT-4 [covered]: Given credentials, when the user clears them, then `hasPermit` is false and the next decrypt re-prompts.
- S-PERMIT-5 [gap]: Given a permit past its TTL, when the user decrypts, then the SDK asks for a new signature.
- S-PERMIT-6 [gap]: Given more than 10 tokens, when the user grants permits, then one signature per batch of 10.
- S-PERMIT-7 [gap]: Given a smart wallet or external signer, when the app uses prepare/register permit (`usePreparePermit`, `useRegisterPermit`, batch variants, `parsePreparedPermit`), then decrypt works; expired or wrong-chain prepared permits are refused.
- S-PERMIT-8 [covered]: Given a stored permit, when the page reloads, then decrypt works without a new signature.
- S-PERMIT-9 [gap]: Given the transport key pair expired or changed, then `TransportKeyPairExpiredError`/`TransportKeyPairChangedError` and recovery.
- S-PERMIT-10 [covered]: Given saved data the SDK cannot read (written by another app or SDK version), when the user reads a balance, then the SDK asks for a new signature instead of failing.
- S-PERMIT-11 [covered]: Given a permit whose KMS context is no longer current, when the user decrypts, then the SDK asks for one new signature and the value shows.

## S-DELEGATE: delegated decryption

- S-DELEGATE-1 [covered]: Given a delegator, when it delegates to D via the SDK, then the ACL records the expiry.
- S-DELEGATE-2 [covered]: Given a delegation, when D decrypts the delegator's balance, then the value shows.
- S-DELEGATE-3 [covered]: Given delegations on several tokens, when D batch-decrypts, then each value shows.
- S-DELEGATE-4 [covered]: Given a pair, then delegation status shows delegated and expiry.
- S-DELEGATE-5 [covered]: Given a delegation, when the delegator revokes via the SDK, then status is not delegated.
- S-DELEGATE-6 [covered]: Given a revoked delegation, when D decrypts, then it fails.
- S-DELEGATE-7 [covered]: Given no delegation, when D decrypts, then a typed error.
- S-DELEGATE-8 [covered]: Given an expired delegation, when D decrypts, then `DelegationExpiredError`.
- S-DELEGATE-9 [covered]: Given bad input (self, delegate == contract, wildcard as delegate, expiry < 1 h, unchanged expiry, revoke without grant), when the app calls the SDK, then the matching `Delegation*Error` and no tx.
- S-DELEGATE-10 [gap]: Given ACL propagation to the gateway is not done yet, when D decrypts, then `DelegationNotPropagatedError` or a wait.
- S-DELEGATE-11 [covered]: Given a wildcard delegation, when D decrypts any contract, then it works.
- S-DELEGATE-12 [gap]: Given a delegate or revoke for a (delegator, delegate, contract) already changed in the current block, when the app calls the SDK, then `DelegationCooldownError` and no tx.
- S-DELEGATE-13 [gap]: Given delegations on some or none of several tokens, when D batch-decrypts, then the call resolves, the delegated values show and each undelegated token shows its typed error.

## S-REGISTRY: wrapper discovery

- S-REGISTRY-1 [covered]: Given the chain's token list, when the app lists pairs (paginated), then the pairs the registry confirms show and the others do not.
- S-REGISTRY-2 [covered]: Given a pair, when the app looks up forward/reverse and validity, then results match.
- S-REGISTRY-3 [covered]: Given a token list with no pair the registry confirms, then the app shows "no tokens" and disables actions.
- S-REGISTRY-4 [covered]: Given an ERC-20, when the app discovers its wrapper (custom registry address allowed), then the wrapper address shows.
- S-REGISTRY-5 [covered]: Given a chain preset, then the default registry address is used.
- S-REGISTRY-6 [gap]: Given an upgraded registry, when the app looks up a pair or lists pairs from the token list, then results match and a revoked pair does not show; given a chain without a token list, listing fails with `ConfigurationError`; given a token list that cannot be read, listing fails with `TokenListReadFailedError`.

## S-METADATA: token metadata

- S-METADATA-1 [covered]: Given a wrapper, then name, symbol, decimals, isConfidential, isWrapper and inferred total supply show.
- S-METADATA-2 [covered]: Given a plain ERC-20, then it is non-confidential and total supply is N/A.
- S-METADATA-3 [covered]: Given a non-ERC-165 contract, when `isConfidential` runs, then an error surfaces.

## S-REACT: React integration

- S-REACT-1 [covered]: Given suspense hooks, then they resolve behind one boundary.
- S-REACT-2 [covered]: Given a mutation hook, when it succeeds, then dependent queries refresh in place.

## S-EVENTS: on-chain and SDK events

- S-EVENTS-1 [covered]: Given a receipt, when the app decodes `UnwrapRequested` and decrypts its handle, then the amount shows.
- S-EVENTS-2 [gap]: Given an SDK event listener, when operations run, then start/end/error events fire once each with the right operation.

## S-ERR: error surfaces (fault states)

- S-ERR-1 [covered]: Given a tx prompt, when the user rejects it, then `SigningRejectedError`, no state change, UI recoverable.
- S-ERR-2 [covered]: Given a permit prompt, when the user rejects it, then `SigningRejectedError`.
- S-ERR-3 [covered]: Given the relayer times out or answers 5xx while encrypting an input, then `RelayerRequestFailedError`, retryable after a timeout and terminal after a 5xx.
- S-ERR-4 [gap]: Given the relayer answers 429 with Retry-After, then `retryAfterSeconds` reports it.
- S-ERR-5 [covered]: Given a tx that reverts, then `TransactionRevertedError`.
- S-ERR-6 [gap]: Given a submitted tx whose receipt never arrives (dropped, replaced, reorged out), then `TransactionOutcomeUnknownError` and a saved hash can be looked up later.
- S-ERR-7 [gap]: Given the RPC rate-limits, then `RpcRateLimitError`.
- S-ERR-8 [gap]: Given no wallet connected, when a write hook runs, then `WalletNotConnectedError`/`SignerRequiredError`.
- S-ERR-9 [covered]: Given the wallet is on a different chain than the token, when a write runs, then `ChainMismatchError`.
- S-ERR-10 [gap]: Given the KMS has not produced the decryption yet, when the SDK polls, then it waits and resolves, or fails with `DecryptionFailedError` after the deadline.
- S-ERR-11 [gap]: Given an FHE op over the HCU limit, then `HcuTransactionLimitExceededError`/`HcuBlockLimitExceededError`.
- S-ERR-13 [gap]: Given a permit whose KMS context is no longer current, when the automatic new signature and retry also fail, then `RevokedKmsContextError`.

## S-OFFLINE: offline signing

- S-OFFLINE-1 [gap]: Given no signer, when the app prepares an unsigned transaction, signs it out of process and broadcasts it, then the operation completes.
- S-OFFLINE-2 [gap]: Given a multi-tx flow (approve + wrap, unwrap + finalize), when prepared offline, then the transactions are ordered and complete.

## S-VAULT: vault deposits and redemptions

- S-VAULT-1 [gap]: Given a vault group, when the user deposits through the router, then a pending batch is stored.
- S-VAULT-2 [gap]: Given a batch, when the keeper dispatches and finalizes, then the user can redeem; a paused batcher gives `VaultBatcherPausedError`.
- S-VAULT-3 [covered]: Given no vault configured, then the example shows a setup hint.
- S-VAULT-4 [gap]: Given a canceled batch, when anyone sends a recover for an account, then that account's deposit is paid back to it, and a second recover pays zero.
- S-VAULT-5 [gap]: Given a dispatched batch whose vault has a cooldown, when it is finalized before its callback deadline, then it stays dispatched, shows the release time and does not list `finalize`; after that time, `finalize` settles the batch, even past that deadline.

## S-STAKE: confidential staking

- S-STAKE-1 [gap]: Given a staking pool, when the user stakes, the batch settles and it is claimed, then they receive the staked token.
- S-STAKE-2 [gap]: Given an unstake batch in its cooldown, when it is read, then its status is `cooldown` with the release time; after that time it settles, and a claim pays the original token.
- S-STAKE-3 [gap]: Given a pool group, when the user stakes into one pool, then that pool's batch gets the amount and every other open pool's batch gets an encrypted zero.
- S-STAKE-4 [gap]: Given a queued or canceled batch, when its depositor quits, then the amount is paid back.

## S-NODE: non-browser runtimes

- S-NODE-1 [covered]: Given a Node app with the SDK on anvil, when it shields and reads, then it works.
- S-NODE-2 [not-in-browser]: Given a Go or Rust client, when it talks to `sdk-daemon` over the Unix socket, then operations work.

## S-APP: example apps (not SDK)

- S-APP-1 [covered]: Given the built app, then the page has a nonce CSP and runs without violations.
- S-APP-2 [covered]: Given any page or API route, then static security headers are set.
- S-APP-3 [covered]: Given the relayer proxy, then it forwards only SDK routes of served networks from the same origin.
- S-APP-4 [covered]: Given env config (allowlist, custom env, vaults), then bad values stop the boot.
- S-APP-5 [covered]: Given a Dynamic WalletConnect wallet, then wagmi and Dynamic chain records stay in sync.
- S-APP-6 [covered]: Given the network table, then the picker shows only served networks; mainnet hides mint and shows a real-funds banner.
- S-APP-7 [covered]: Given `/api/networks` fails, then a retry is offered.
- S-APP-8 [covered]: Given the delegation section, when the user enters a valid delegate address, then Grant Access and Revoke Access are enabled.
