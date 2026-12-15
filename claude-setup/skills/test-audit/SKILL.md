---
name: test-audit
description: Classify tests by the signal they carry, prove it with mutation and refactor probes, prune the ones that restate the source, and close gaps with user-story e2e tests or invariant tests. Holds the test class definitions. Use to audit or prune the test suite, to decide whether a new test earns its place, from the pre-push-review tests lane, or when the user types /test-audit.
---

# Test audit

The main asset is the e2e suite: it runs from the user's point of view, on isolated chains, on every PR from this repo. A unit test earns its place only if it meets the "Unit tests" section of `test/INVARIANTS.md`. A test that restates the source is worse than no test: it costs upkeep, hides signal, and locks incidental behavior in place.

Repo files this skill works with:

- `test/STORIES.md`: user-story criteria with IDs and a status (`covered`, `gap`, `not-in-browser`). `pnpm test:stories` checks them against the `@story:` and `@guard:` tags.
- `test/INVARIANTS.md`: one result-level test per invariant and per refusal, each e2e one tagged `@guard:<ID>`, and when a unit test earns its place.
- `scripts/test/guard-mutants.mjs`: hand-made guard mutants. `pnpm test:guards unit` and `pnpm test:guards e2e` fail when a guard has no unit test or no node e2e test that kills its mutant.
- `test/playwright/fixtures/world.ts`: the node e2e world (one anvil per worker, snapshot and revert per test, a fresh key per user, fault verbs at production interfaces).

## Classes

Every test gets exactly one class.

| Class                    | Matches                                                                                                                                                                                                                                               | Action                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `TAUTOLOGICAL`           | Re-asserts a constant, config or literal from the source (an encoded function name and args, a query key array); recomputes the expected value with the implementation's formula; only `toBeDefined` or `not.toThrow`.                                | Delete                                                     |
| `MOCK-TESTING-THE-MOCK`  | The mock returns X and the test asserts X comes back; asserts a mock was called with exactly what the code passes it; more mocks than assertions.                                                                                                     | Delete                                                     |
| `IMPLEMENTATION-COUPLED` | Asserts private functions, call order, internal state, cache calls, CSS classes or test IDs where a role or text would do.                                                                                                                            | Rewrite against the public interface or what the user sees |
| `WRONG-LAYER`            | Pure logic tested through a browser; a cross-system flow tested in units with stubs.                                                                                                                                                                  | Move to the right layer                                    |
| `AD-HOC-STUBS`           | Hand-written per-test network or contract stubs instead of a shared fake that implements the production interface.                                                                                                                                    | Replace with the shared fake                               |
| `FIXTURE-MISUSE`         | Duplicated setup, state leaked between tests, order dependence, real time or network, setup that reaches a state the real system cannot.                                                                                                              | Refactor the fixture                                       |
| `DUPLICATE`              | The same behavior is already covered at the same or a higher layer.                                                                                                                                                                                   | Delete all but one                                         |
| `KEEP`                   | An e2e test of a user story; an invariant, property or model-conformance test; one result-level test per refusal or guard; a unit test that meets the "Unit tests" section of `test/INVARIANTS.md`; a contract test that pins a fake to the real API. | Keep                                                       |

## Closing a gap

A behavior no test checks is a gap. Close it with a node e2e test tagged with its `@story:` ID (a test for a fixed bug tags the criterion whose behavior broke), or with an invariant test listed in `test/INVARIANTS.md`. Never close it with a new `TAUTOLOGICAL` unit test.

When the e2e world cannot reach the behavior yet (for example, its contracts are not deployed there), add the criterion to `test/STORIES.md` with status `gap` and open an issue for the e2e test.

## Running an audit

1. **Register the rule first.** Write the prune rule and the rollback conditions in the PR description before any measurement or deletion. Don't commit them as a file: the PR keeps the record.
2. **Inventory.** For each test file: test count, runtime and layer (unit, integration, e2e, invariant). Give every test a class with `file:line` and a one-line reason. List user stories with no e2e test, and code that cannot be tested without mocking internals: report that as a design problem, don't patch it with mocks.
3. **Mutation probe.** Use hand-made mutants in the style of `guard-mutants.mjs` (flip a guard, move a boundary, remove a check, swap an error branch), or a temporary local mutation run. Add no npm dependency for it. Record which tests kill which mutants. A test with no unique kill is a deletion candidate if it also fails the refactor probe.
4. **Refactor probe.** Apply 3 to 5 refactors that keep behavior (rename or inline an internal, split a module, reorder independent calls, swap a helper's implementation). A test that fails is `IMPLEMENTATION-COUPLED`.
5. **Prune** what the registered rule says to delete, then check every rollback condition. If one fails, roll back.
6. **Close the surviving mutants** as described in "Closing a gap".
7. **Turn a recurring finding into a check**, using the filter in step 4 of the `pre-push-review` skill. Put the PR that showed the need in an ast-grep rule's `url:`, and delete prose guidance a check now covers.

## Scorecard

Report in the PR: tests per class before and after, mutation score before and after on the same mutant set, unique kills per remaining test, tests that failed the refactor probe, story coverage (`covered`, `gap`, `not-in-browser`), suite runtime, surviving mutants each with the test or issue that will close it, and new checks.
