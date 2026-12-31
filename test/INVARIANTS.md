# Invariants and refusals

Each invariant and each refusal has one result-level test that checks it through the public interface. Node e2e tests are in `test/playwright/tests/node/`, and each one named here carries a `@guard:<ID>` tag.

`Mutant: yes` means `scripts/test/guard-mutants.mjs` puts back a known bug in that guard, and CI checks that both the unit tests (`pnpm test:guards unit`) and the node e2e tests (`pnpm test:guards e2e`) catch it. `pnpm test:stories` checks that this table, the tags and the mutant list agree.

## Invariants

| ID                | Invariant                                                                                                                           | Mutant | Test                                                                                                                                                |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| I-FUNDS           | A shield and a confidential transfer move the right amount between users.                                                           | no     | `token-journey.node.spec.ts` "a shielded balance moves with a confidential transfer"                                                                |
| I-UNSHIELD-ONCE   | An interrupted unshield can always be resumed from storage, and it pays out exactly once.                                           | yes    | `refusals.node.spec.ts` "an unshield interrupted after the unwrap resumes after a reload and pays out once"                                         |
| I-UNSHIELD-MODEL  | Every interleaving of crash, reload and finalize in the unshield recovery model keeps the pending entries and the chain consistent. | no     | `packages/sdk/src/token/__tests__/unshield-recovery/unshield-recovery.test.ts`, with `self-test.test.ts` proving the check still catches known bugs |
| I-PENDING-CLEARED | A pending unshield finished on another device is cleared on the next read, without a prompt.                                        | no     | `faults.node.spec.ts` "an unshield finished on another device is cleared here without a prompt"                                                     |
| I-SAVED-DATA      | Saved data the SDK cannot read never fails a read: it costs one new permit signature.                                               | no     | `faults.node.spec.ts` "saved data the SDK cannot read costs a new permit signature, not a failure"                                                  |
| I-PERMIT-ONCE     | A user signs one permit per credential scope; reads and reloads reuse it.                                                           | no     | `refusals.node.spec.ts` "reading a balance asks for one permit signature, then reuses it after a reload"                                            |
| I-ACCOUNT-SWITCH  | Decrypted values of one account are never served to another after a wallet switch.                                                  | no     | `packages/react-sdk/src/__tests__/provider.test.tsx` "invalidates wallet-scoped queries when the signer lifecycle changes"                          |
| I-WIRE-EQUIV      | The daemon wire API returns what a direct SDK call returns.                                                                         | no     | `packages/sdk-daemon/test/equivalence.test.ts`                                                                                                      |
| I-FAKE-CHAIN      | The fake chain that unit tests read and write answers like the deployed contracts.                                                  | no     | `fake-chain.node.spec.ts` "the fake chain of the unit tests answers like the deployed contracts"                                                    |

## Refusals

| ID                 | Refusal                                                                                                             | Mutant | Test                                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| R-SHIELD-BALANCE   | Shield above the public balance fails with `InsufficientERC20BalanceError` before any wallet prompt.                | yes    | `refusals.node.spec.ts` "shielding more than the public balance is refused before any wallet prompt"                                       |
| R-UNSHIELD-BALANCE | Unshield above the confidential balance fails with `InsufficientConfidentialBalanceError` before any transaction.   | yes    | `refusals.node.spec.ts` "unshielding more than the confidential balance is refused before any transaction"                                 |
| R-WALLET-REJECT    | A transaction the user rejects fails with `SigningRejectedError` and changes nothing.                               | yes    | `refusals.node.spec.ts` "a shield the user rejects in the wallet changes nothing"                                                          |
| R-PERMIT-REJECT    | A permit the user rejects fails with `SigningRejectedError`, reveals nothing, and can be retried.                   | no     | `refusals.node.spec.ts` "a balance read the user refuses to sign for reveals nothing and can be retried"                                   |
| R-OPERATOR         | `confidentialTransferFrom` without operator approval moves nothing.                                                 | no     | `refusals.node.spec.ts` "an operator moves the holder's tokens only after being approved"                                                  |
| R-RESUME-FINALIZED | Resuming an unshield that was already finalized fails with `UnshieldAlreadyFinalizedError` and pays nothing.        | yes    | `refusals.node.spec.ts` "an unshield interrupted after the unwrap resumes after a reload and pays out once"                                |
| R-ALLOWANCE        | `wrap` above the allowance fails with `InsufficientAllowanceError` before signing.                                  | yes    | `refusals.node.spec.ts` "wrapping above the approved allowance is refused before any transaction"                                          |
| R-CHAIN            | A write from a wallet on another network than the app fails with `ChainMismatchError` before any prompt.            | yes    | `refusals.node.spec.ts` "a write from a wallet on another network is refused before any prompt"                                            |
| R-TRANSFER-BALANCE | A confidential transfer above the balance fails with `InsufficientConfidentialBalanceError` before any transaction. | no     | `refusals.node.spec.ts` "a confidential transfer above the balance is refused before any transaction"                                      |
| R-OPERATOR-ENDED   | An operator approval past its expiry, or revoked by the holder, no longer counts.                                   | no     | `refusals.node.spec.ts` "an operator approval ends at its expiry or when the holder revokes it"                                            |
| R-RELAYER-FAILURE  | A relayer failure while encrypting moves nothing: a timeout is retryable, a server error is terminal.               | no     | `faults.node.spec.ts` "a relayer timeout while encrypting a transfer is retryable, a relayer server error is not, and neither moves funds" |

## Unit tests

Write or keep a unit test only when it pins one of these:

- an invariant or a refusal in the tables above,
- a guard: a check that refuses bad input or state before it does harm,
- a bug that a past pull request fixed,
- a pure model, such as the unshield recovery model.

Don't write, and delete, a unit test that:

- asserts a constant or literal from the source, or recomputes the expected value with the source's own formula,
- asserts what a mock returns, or that a mock was called with exactly what the code passes it,
- checks behavior that another test already checks at the same or a higher layer.

Assert the result the caller sees, not private functions, call order or internal state.
