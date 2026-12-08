# Test prune rule (audit record for #1080)

This is the record of the one-time test audit in #1080, not a rule for new tests. For new tests, see [`STORIES.md`](STORIES.md) and [`INVARIANTS.md`](INVARIANTS.md).

The rule below was registered before the mutation probe, the refactor probe or any deletion ran.

## Classes

Every unit and integration test got one class. A test is `protected` if it checks a refusal, a guard, an invariant or a past regression.

- `TAUTOLOGICAL`: asserts a constant or literal from the source, recomputes the expected value with the source's formula, or has no reachable assertion.
- `MOCK-TESTING-THE-MOCK`: asserts what a mock returns, or that a mock was called with exactly what the code passes it.
- `IMPLEMENTATION-COUPLED`: asserts private functions, call order or internal state instead of a result the caller sees.
- `WRONG-LAYER`: checks logic through the UI, or a boundary between systems with stubs instead of the real boundary.
- `AD-HOC-STUBS`: stubs the network or a contract inline instead of with a shared fake of the production interface.
- `FIXTURE-MISUSE`: duplicates setup, leaks state between tests, or uses real time or network.
- `DUPLICATE`: another test checks the same behavior at the same or a higher layer.
- `KEEP`: none of the above.

## Delete a test when

1. its class is `TAUTOLOGICAL`, `MOCK-TESTING-THE-MOCK` or `DUPLICATE`, or
2. it kills no unique mutant and it fails the refactor probe.

## Exceptions

- Keep a test that kills a mutant no other remaining test kills. Its class was wrong: reclassify it.
- Delete a `protected` test only when a remaining e2e or invariant test kills every mutant it kills.
- Rule 2 applies only to tests whose subject is in the mutation scope. Outside it, only rule 1 applies.

## Roll back the prune unless all of these hold

- The mutation score on the same mutant set drops by at most 2 points.
- User-story coverage does not drop.
- Every mutant of a guard or refusal is still killed.
- Unit suite runtime and test line count both go down.

## What the audit measured

- The mutation run covered `@zama-fhe/sdk` unit tests only. react-sdk tests load the built core package, so react-sdk deletions were decided by rule 1 alone.
- Rule 2 removed few tests. Most deletions came from rule 1, the class of the test.
- The mutation and refactor probes are not committed, so the audit cannot be rerun as is. `scripts/test/guard-mutants.mjs` keeps the guard and refusal mutants.
