# Test prune rule

Registered before the mutation probe, the refactor probe or any deletion ran.

## Classes

Every unit and integration test gets one class: `TAUTOLOGICAL`, `MOCK-TESTING-THE-MOCK`, `IMPLEMENTATION-COUPLED`, `WRONG-LAYER`, `AD-HOC-STUBS`, `FIXTURE-MISUSE`, `DUPLICATE` or `KEEP`. A test is `protected` if it checks a refusal, a guard, an invariant or a past regression.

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
