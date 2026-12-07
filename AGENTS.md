# AGENTS.md

`@zama-fhe/sdk` (core) and `@zama-fhe/react-sdk` (React hooks) let apps use confidential contracts on the Zama Protocol without handling FHE. Go and Rust apps reach the same SDK through `packages/sdk-daemon` over a Unix socket. `CLAUDE.md` is a symlink to this file.

## Before you write code

- Your training data probably describes `@zama-fhe/relayer-sdk` (`createInstance`, `initSDK`). That legacy SDK isn't used here. The FHE backend is `@fhevm/sdk`, and the public surface is `ZamaSDK`, `Token` / `WrappedToken`, and the React hooks.
- For token flows, call the `Token` / `WrappedToken` method or its hook instead of chaining the contract calls: `shield`, `unshield` and `unshieldAll` (which run the two-phase request-then-finalize flow), `confidentialTransfer`, `balanceOf`, `setOperator`. `shield` chooses between ERC-1363 `transferAndCall` and `approve` + `wrap` on its own ([routing table](docs/gitbook/src/guides/shield-tokens.md)); don't branch on the token address or add a per-call flag for it. `examples/` shows the intended usage.
- Open PRs against `beta`; release and CI infrastructure PRs (`.releaserc*`, `scripts/release/`, release workflows, `.github/dependabot.yml`) go to `main`. Run the `pre-push-review` skill first and put its result in the PR description.
- Dependabot version-update PRs open against `beta`; security-update PRs open against `main`, so merge them there and backmerge `main` into `beta`.
- **No em dashes:** don't use em dashes (U+2014) in any code or text you write or modify, including comments, docstrings, docs, and user-facing text. Rephrase using commas, colons, parentheses, or separate sentences. Preserve valid operators, syntax, and existing data that must remain exact. Before finishing, check your changes for em dashes and remove any you introduced.

## Commands

Use pnpm, at the version pinned by `packageManager` in `package.json`, on Node 22 or later. Don't use npm or yarn.

```bash
pnpm install          # also initializes git submodules, runs forge soldeer install, and sets up git hooks
pnpm build            # build packages
pnpm test:run         # unit tests
pnpm typecheck
pnpm lint             # oxlint, the ast-grep rules and the user-story check
pnpm format
pnpm e2e:test         # needs a build first
pnpm llm:build        # after editing docs/gitbook or public JSDoc
pnpm api-report       # after changing a public export
pnpm docs:check-links # after editing docs/gitbook
```

`.claude/` is generated from `claude-setup/` by `pnpm setup:claude` (`--sync` to update). Edit `claude-setup/`, and never commit `.claude/`. [`CONTRIBUTING.md`](CONTRIBUTING.md) has the full development workflow.

## Read before you change

| You're changing                                                          | Read first                                                                           |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Public API names, docs wording, contract call builders, factories        | [`docs/agents/conventions.md`](docs/agents/conventions.md)                           |
| Query keys, storage, signers, code that relies on deployed contracts     | [`docs/agents/gotchas.md`](docs/agents/gotchas.md)                                   |
| `packages/react-sdk/`                                                    | [`packages/react-sdk/AGENTS.md`](packages/react-sdk/AGENTS.md)                       |
| `packages/sdk-daemon/`, `clients/`, `proto/`, `docs/gitbook/src/native/` | [`docs/agents/daemon.md`](docs/agents/daemon.md)                                     |
| `docs/gitbook/src/changelog/`                                            | [Changelog pages in `CONTRIBUTING.md`](CONTRIBUTING.md#changelog-pages)              |
| Tests (`*.test.ts`, `*.test.tsx`, `*.spec.ts`)                           | [`claude-setup/skills/test-audit/SKILL.md`](claude-setup/skills/test-audit/SKILL.md) |

## Rules and what enforces them

Add a rule only with its check and the PR that showed the need. Delete a rule that can no longer match anything, or that people often suppress.

| Rule                                                                                                                                    | Enforced by                                                                                                | Origin |
| --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------ |
| Check a saved tx hash with `lookUpReceipt` (`utils/receipt-lookup.ts`). Wait for a receipt only on a hash you just submitted.           | ast-grep rule `no-receipt-wait-on-saved-hash` (`pnpm lint`)                                                | #967   |
| Reading pending unshields never writes storage.                                                                                         | `loadPendingUnshields` in `packages/sdk/src/token/pending-unshield.ts` takes `Pick<GenericStorage, "get">` | #967   |
| A workflow condition on the PR branch name also checks `github.event.pull_request.head.repo.full_name == github.repository`.            | ast-grep rule `workflow-head-ref-same-repo` (`pnpm lint`)                                                  | #960   |
| Import another package by its name or an `exports` subpath, never by a relative path into its files (tests and test fixtures excepted). | ast-grep rule `no-cross-package-relative-import` (`.ts`/`.tsx`) (`pnpm lint`)                              | #1006  |
| Set the Safe Chain minimum package age in `.aikido`. A workflow never overrides it with the env var or a CLI flag.                      | ast-grep rule `safe-chain-age-from-aikido` (`pnpm lint`)                                                   | #1011  |
| A GitBook heading is at most one level below the previous heading.                                                                      | `pnpm docs:check-links`                                                                                    | #1025  |
| GitBook front matter parses as YAML.                                                                                                    | `pnpm docs:check-links`                                                                                    | #1046  |
| A test asserts a failure with `.rejects` or `toThrow`, never with `expect` inside `catch`, and asserts values instead of a snapshot.    | ast-grep rules `test-no-expect-in-catch` and `test-no-snapshot` (`pnpm lint`)                              | #1080  |
| A test never replaces a module of this repo with `vi.mock` or `vi.doMock`.                                                              | ast-grep rule `test-no-in-repo-module-mock` (`pnpm lint`)                                                  | #1080  |
| An e2e spec stubs network routes only through a shared fixture.                                                                         | ast-grep rule `e2e-stubs-in-fixtures` (`pnpm lint`)                                                        | #1080  |
| Every e2e test tags the `test/STORIES.md` criteria it checks, and each criterion's status matches the tags.                             | `pnpm test:stories` (`pnpm lint`)                                                                          | #1080  |
| Each guard in `scripts/test/guard-mutants.mjs` keeps a unit test that fails when the guard is removed.                                  | `pnpm test:guards unit` (CI)                                                                               | #1080  |
