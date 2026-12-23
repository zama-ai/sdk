# Contributing to @zama-fhe/sdk

Thank you for your interest in contributing to the Zama SDK! This guide will help you get started.

## Development Setup

### Prerequisites

- **Node.js** >= 26.13
- **pnpm** >= 11
- **Foundry** >= 1.7.1

### Getting Started

```bash
# Clone the repository
git clone https://github.com/zama-ai/sdk.git
cd sdk

# Install dependencies
pnpm install

# Build all packages (order matters: sdk first)
pnpm build

# Run tests
pnpm test:run
```

`pnpm install` also turns on the pre-commit hook in `.githooks/` by setting `core.hooksPath`. All worktrees of a clone share that setting, but the hook runs with each worktree's own `node_modules`, so run `pnpm install` in a new worktree before you commit there.

### Monorepo Structure

pnpm workspaces are defined in `pnpm-workspace.yaml` (`packages/*`, `tools/*`, `test/*`, `codemods/*`):

```
packages/
  sdk/            # Core @zama-fhe/sdk (framework-agnostic + viem/ethers adapters)
  react-sdk/      # @zama-fhe/react-sdk: React hooks over TanStack Query
tools/
  ast-grep/       # Custom AST lint rules (pnpm ast-grep:scan)
test/
  playwright/     # E2E runner (@zama-fhe/playwright) driving the test apps
  test-nextjs/    # Next.js test app
  test-vite/      # Vite test app
  test-components/  # Shared React components/forms reused across the test apps
codemods/
  sdk-migration-v3/   # Upgrade codemod for the v3.x line
  sdk-migration-v4/   # Upgrade codemod from v3.x to v4.x
examples/         # 6 runnable example apps (react-viem/wagmi/ethers, react-turnkey-wallet, node-*)
contracts/        # Foundry contracts + forge-fhevm submodule (soldeer deps)
docs/             # GitBook source (docs/gitbook/src), agent guides (docs/agents), diagrams
scripts/          # Build, docs, LLM-corpus, and api-report tooling
```

## Development Workflow

### Branch Naming

Use descriptive branch names:

- `feat/add-batch-transfer` for features
- `fix/credential-expiration` for bug fixes
- `docs/update-readme` for documentation
- `refactor/signer-interface` for refactoring

### Making Changes

1. Create a feature branch from `beta` (the default PR base; `main` is reserved for release/CI-infra PRs). `alpha` is not a feature-PR target; it's a protected branch used only for testing changes incompatible with the current protocol on mainnet/testnet (e.g. a new FHEVM SDK major version), synced from `beta` and merged back only once stable enough.
2. Make your changes
3. Ensure all checks pass:

```bash
pnpm typecheck    # Type checking
pnpm lint         # oxlint + ast-grep rules
pnpm format:check # oxfmt formatting
pnpm test:run     # Unit tests
pnpm build        # Build output
pnpm test:stories # if you changed e2e tests, test/STORIES.md, test/INVARIANTS.md or scripts/test/guard-mutants.mjs (needs pnpm build:sdk, and pnpm examples:install once)
```

In Claude Code, a Stop hook runs `pnpm test:stories` when the checkout has uncommitted changes to these files, any file under the e2e test directories, the Playwright configs, `test/playwright/fixtures`, `scripts/test/check-stories.mjs` or `scripts/examples/examples.mjs`.

4. Open a pull request

### GitBook Documentation

The docs in `docs/gitbook/src/` are published to GitBook (both `main` and `beta` ship as separate spaces, labeled "Stable" and "Beta" in the docs site version switcher; `alpha` is a protocol-testing branch only and has no separate docs space). **Links between doc pages must be relative `.md` paths**, for example `[Token](../reference/sdk/Token.md)`, never host-absolute (`/reference/sdk/Token`). GitBook serves each space under a sub-path (`docs.zama.org/protocol/sdk/…`), so a leading-slash link resolves against the site root and breaks (it only surfaces on the live site; use GitBook's per-PR preview to check rendering). Anchors must match a heading in the target page.

`pnpm docs:check-links` validates this (no host-absolute links, every relative target and `#anchor` resolves), plus heading levels and YAML front matter, and runs in CI on any docs change. Run it locally before pushing doc edits.

### LLM Documentation Artifacts

The repository publishes generated LLM entry points for coding agents:

- `llms.txt`: compact discovery index with raw GitHub links
- `llms-full.txt`: full public documentation bundle for large-context agents
- `docs/llm/corpus-manifest.json`: generated manifest used to build both files

When changing SDK docs, approved example docs, package READMEs, API reports, or the LLM corpus scripts, run:

```bash
pnpm llm:build
pnpm llm:check
```

The pre-commit hook regenerates and stages the LLM artifacts automatically when relevant staged sources change. If a corpus source is partially staged, stage or discard the remaining changes before committing so the generated files match the committed source state.

Doc URLs are branch-specific: the corpus and the migration-guide prompt link to `raw.githubusercontent.com/zama-ai/sdk/<branch>/…` and `docs.zama.org/protocol/sdk/<space>/…`: `main`/`stable` on the release branch, `beta`/`beta` on the beta branch (`alpha` has no docs space of its own). They can't be derived at build time (CI checks out PRs detached, and the committed artifacts must match the rebuild), so the branch is committed and flipped at promotion with one idempotent command:

```bash
pnpm docs:retarget main        # or: beta
```

CI (`pnpm docs:check-target`, driven by the PR's base branch) fails any PR whose committed URLs target the wrong branch and points you at the command above.

### Changelog pages

The root `CHANGELOG.md` is generated by semantic-release; don't edit it. The GitBook release notes in `docs/gitbook/src/changelog/` are written in plain language and built in three steps:

1. `pnpm docs:changelog` scaffolds version stubs, new `{minor}.x` pages with their nav entries, and a raw-material list on the Beta page. It never writes prose, and running it twice changes nothing.
2. The `zama-developer:sdk-changelog` skill turns the stubs and raw material into prose.
3. `pnpm docs:retarget main` promotes the Beta page into a version section at the release merge. It takes the version from the newest mainline entry in `CHANGELOG.md`, so pull the release commit first. If you don't, it prints a warning and promotes nothing.

The pages follow these rules:

- Only mainline releases get a section. Unreleased changes collect on the Beta page under `##` topic headings; promotion demotes them to `###` under the version's `##` heading.
- Prereleases from `alpha` never appear on these pages. PRs to `alpha` add their notes to `docs/changelog/alpha.md` instead, which GitBook doesn't publish:
  - Put every note under a `##` topic heading, and link to docs pages as `../gitbook/src/<page>.md`. If the file doesn't exist, create it with `title` and `description` front matter and a `# Alpha` heading.
  - Don't edit `beta.md` on `alpha`. When `beta` is merged into `alpha`, keep beta's version of it.
  - When `alpha` is merged into `beta`, `pnpm docs:retarget beta` moves the notes to the Beta page and deletes the file. Review the result for notes that overlap.
- The active major has one page per minor (`{minor}.x`), with `## {version}` sections newest first, each opening with a `_Released YYYY-MM-DD._` line. Older majors have one page each under "Legacy versions".
- Legacy pages keep the API names of their era and link only to the migration guide, not to the current guides or reference.
- `changelog/release-channels.md` explains the release channels. It is edited by hand; the scripts never touch it.
- Nav entries in `SUMMARY.md` nest with a 2-space indent. The LLM corpus derives page depth from that indent.

### API Reports

Public API surface is tracked with [API Extractor](https://api-extractor.com/) reports committed to the repo. When you change a public export, regenerate the reports and commit the result:

```bash
pnpm api-report        # regenerate all reports locally (runs a build first)
pnpm api-report:check  # CI gate: fails if committed reports are stale
pnpm api-report:diff   # show what changed in the public surface
```

### Running Tests

```bash
# All tests (watch mode)
pnpm test

# Single run
pnpm test:run

# Specific file
pnpm test:run -- packages/sdk/src/token/__tests__/token.test.ts

# With coverage
pnpm test:coverage

# E2E tests (requires build first; auto-starts anvil and the Next.js and Vite test apps)
pnpm e2e:test
```

### User stories and guards

```bash
pnpm e2e:test:node     # SDK flows on one anvil per Playwright worker; a test over 5 s fails
pnpm examples:install  # once, so test:stories can list the examples' e2e tests
pnpm test:stories      # e2e tags match test/STORIES.md and test/INVARIANTS.md (own CI job, needs pnpm build:sdk)
pnpm test:guards unit  # puts back one known bug per `Mutant: yes` guard and expects a unit test to fail
pnpm test:guards e2e   # same against the node e2e tests (builds the SDK first)
```

Tag each e2e test, or its `describe` block, with the criteria it checks, `@story:<ID>` from `test/STORIES.md` or `@guard:<ID>` from `test/INVARIANTS.md`, and mark a story `covered` when a test that is not declared skipped tags it:

```ts
test("shield moves the balance", { tag: ["@story:S-SHIELD-1"] }, async ({ world }) => {});
```

- `test:stories` fails: add the tag, add the criterion, or fix its status.
- `test:stories` reports "no Playwright config runs this spec": move the file under a config's `testDir`, or rename it so it does not match `*.spec.*` or `*.test.*`.
- `test:guards` reports a survivor: add a test that checks that guard's result.
- `test:guards` reports "no longer matches": the guarded code moved; update its `find` text in `scripts/test/guard-mutants.mjs`.
- `test:guards` refuses to start: a mutant file has uncommitted changes, often a mutant a killed run left behind; restore it.
- `test:guards` reports "the <lane> lane fails without a mutant": the lane must pass on unmutated code before a failure can show a kill. Run the lane on its own (`pnpm vitest run --project sdk --project react-sdk` or `pnpm e2e:test:node`) and fix the failing test first.

### Daemon and native clients

The daemon is in `packages/sdk-daemon`, the clients in `clients/go` and `clients/rust`, and the wire contract in `proto/`. Toolchains: Go from `clients/go/go.mod`, Rust from `rust-toolchain.toml`. Run commands from the repository root unless noted.

```sh
pnpm daemon:build                                   # build the SDK and the daemon
pnpm daemon:test                                    # daemon tests
ZAMA_SDK_DAEMON_NATIVE_TESTS=1 pnpm daemon:test     # plus Go and Rust integration tests (synthetic fixtures)

# After changing proto/: regenerate all bindings
pnpm daemon:generate
sh clients/go/generate.sh
cargo run --manifest-path clients/rust/Cargo.toml -p zama-sdk-codegen --locked

# Go: run in clients/go and in clients/go/examples/balance (a separate module)
go test -race ./... && go vet ./...

# Rust
cargo test --manifest-path clients/rust/Cargo.toml --all-features --all-targets --locked
cargo clippy --manifest-path clients/rust/Cargo.toml --all-features --all-targets --locked -- -D warnings
cargo fmt --manifest-path clients/rust/Cargo.toml --check
```

The daemon image is built on [Docker Hardened Images](https://dhi.io), which need a Docker Hub login to pull: run `docker login dhi.io` once with your Docker Hub account (a free one works) before building. CI logs in through Docker Hub OIDC connections (the `DOCKERHUB_OIDC_CONNECTIONID` secret and the `DOCKERHUB_OIDC_USER` variable, no stored password) held in two GitHub environments: `release-dockerhub`, limited to `main`, `beta` and `alpha`, for release runs and dispatches from those branches (it also pushes `zamafhe/sdk-daemon`), and `pull-dockerhub`, a pull-only connection, for every other run. Dependabot cannot use OIDC: its runs and its base image digest bumps use the `DOCKERHUB_USER` and `DOCKERHUB_TOKEN` Dependabot secrets, a read-only Docker Hub organization access token.

To run the Go and Rust balance examples against Sepolia, fill `.env.daemon.local` (copied from `.env.daemon.example`) with an RPC URL, a test wallet and a confidential token address, then:

```sh
export ZAMA_SDK_DAEMON_UID="$(id -u)" ZAMA_SDK_DAEMON_GID="$(id -g)"   # default to 10000 and 10001
dc() { docker compose --env-file .env.daemon.local -f packages/sdk-daemon/compose.yaml "$@"; }
dc --profile examples build && dc up --wait daemon
dc run --rm go
dc run --rm rust
```

Partner-facing pages live in [`docs/gitbook/src/native/`](docs/gitbook/src/native/README.md) and the shared guides; follow [`docs/agents/daemon.md`](docs/agents/daemon.md) when editing them.

### Example apps

Each app in `examples/` is a standalone npm project that pins a published SDK release, so on `main` it works when copied out of the repo. Never point an example at the workspace in its `package.json`. To try an SDK change in an example, install the workspace build without touching `package.json` or the lockfile. The script builds the SDK with turbo, so run `pnpm install` at the repo root first:

```bash
pnpm examples:local react-viem   # builds and packs the SDK, then `npm install --no-save` into examples/react-viem
pnpm examples:local              # all examples
```

Run `npm ci` in the example to go back to the published version.

Change an example's dependencies or lockfile with npm 11 (Node 26, as in `.nvmrc`). The example's `.npmrc` keeps npm to the 3-day package age, and npm 10 ignores it with only a warning.

Put the SDK change and the example change in the same PR. `Examples CI` runs each example against this branch's SDK (`<example> (workspace SDK)`). On `main` it also runs it against the pinned release (`<example> (published SDK)`).

On `beta` and `alpha`, examples can use API newer than their pins. The bump PR (see [Release Automation](#release-automation)) updates the pins on `main` after each stable release. They reach `beta` with the next merge from `main`, and `alpha` when it syncs from `beta`.

### Code Style

- **ESM-only**: all packages use `"type": "module"`
- **oxfmt + oxlint**: enforced by the pre-commit hook (lint-staged); ast-grep adds custom AST lint rules
  - A new ast-grep rule in `tools/ast-grep/rules/` sets `url:` and `metadata: { escapes, added }` to the PRs that motivated it. Each quarter, delete the rules that people suppress instead of fixing the code.
- **No new em dashes**: pre-commit and CI fail when a change adds an em dash (U+2014). Rephrase using commas, colons, parentheses, or separate sentences. Run `pnpm lint:em-dash` to check staged changes, or `pnpm lint:em-dash --base <rev>` to check against a base.
  - An edited line counts as added, so replace any em dash on a line you touch. That includes Markdown table rows that oxfmt realigns.
  - A moved file keeps its em dashes only while git still pairs it with the old path (at least 50% similar). A copied file counts as new.
- **Unused variables**: prefix with `_` (e.g., `_unused`)
- **Tests**: place in `__tests__/` directories adjacent to source files, use vitest with `vi.fn()` for mocks
- **React SDK**: all source files use `"use client"` directive

## Pull Request Process

1. **Keep PRs focused**: one feature or fix per PR
2. **Add tests**: new features and bug fixes should include tests
3. **Update types**: if you change public APIs, update TypeScript types accordingly
4. **Run all checks**: ensure `pnpm typecheck && pnpm lint && pnpm test:run && pnpm build` passes; if you changed public APIs or docs/corpus sources, also run `pnpm api-report:check` and `pnpm llm:check`
5. **Use a Conventional Commit PR title**, for example `fix: handle signer timeout` or `feat(react-sdk): add cached token balance hook`
6. **Run `/pre-push-review` in Claude Code before you open the PR.** It fixes what it finds and writes a `## Pre-push review` section for the PR description. It proposes a new check only for a mistake that already escaped twice or is expensive to miss. For review comments that still reach the PR, run `/review-retro <pr>`.

### Release Automation

We use [semantic-release](https://semantic-release.gitbook.io/semantic-release/) for automated versioning and publishing.

Release behavior:

1. PR titles are validated against Conventional Commits.
2. Squash-merging into a release branch (`main`, `beta`, or `alpha`) preserves that title as the release signal.
3. semantic-release computes the next version (`patch`/`minor`/`major`) from merged commits. Breaking changes must be signaled with `!` in the PR title (e.g. `feat!: drop deprecated API`); `BREAKING CHANGE:` text in commit bodies is preserved in the changelog but does not affect the version bump.
4. `@zama-fhe/sdk` and `@zama-fhe/react-sdk` are versioned and published together in lockstep.
5. `main` publishes stable versions to npm `latest`, `beta` publishes prerelease versions to npm `beta`, and `alpha` publishes prerelease versions to npm `alpha`.
6. GitHub release notes and tags are generated automatically.
7. Each release also pushes the `zamafhe/sdk-daemon` image (`linux/amd64`, `linux/arm64`) to Docker Hub through the `release-dockerhub` OIDC connection, tagged with the version and the channel. Each platform digest is pushed untagged first, scanned with Trivy (any CRITICAL or HIGH finding blocks the tags unless it was risk-accepted in `.trivyignore`, reviewed by its owners in `CODEOWNERS`), then signed with GitHub artifact attestations (build provenance and an SPDX SBOM). The scan reads `.trivyignore` from the tip of the release branch, not from the release commit: when a CVE disclosed after `Daemon CI` passed blocks the image, risk-accept it on the branch and re-run the failed `publish-image` jobs; npm, the crate and the Go tag are already out by then. The manifest list gets a provenance attestation too, so `gh attestation verify oci://zamafhe/sdk-daemon:<version> --repo zama-ai/sdk` works on the tag. The job summary prints the digest to pin.
8. Each release also publishes the `zama_sdk` crate to crates.io through Trusted Publishing.
9. Each release also tags `clients/go/v<version>` for the Go module. Before a major bump, change the module path in `clients/go/go.mod` to `/v<major>`.
10. Each stable release also opens a `chore(no-release): bump examples to SDK <version>` PR on `main` when the pins change, which pins every app in `examples/` to the new version. It skips a version that is no longer npm `latest`, so re-runs never downgrade. Prereleases don't bump the examples. The PR is merged by hand, and its `chore` type keeps that merge from cutting another release.

Release workflows:

- `Release` (`.github/workflows/release.yml`): automatic publish on push to `main`, `beta`, and `alpha`, gated by `Vitest`, `Playwright`, `Docs`, and `Daemon CI`.
- Manual publish (`workflow_dispatch`): without `publish-tag`, same gates as above. With `publish-tag`, republish an existing tag when a publish failed after semantic-release tagged it (`dry-run` input available); skips CI, but requires the tag be reachable from `main`, `beta`, or `alpha`, and the run to be dispatched from one of those branches (the image job's environment allows no other ref). `publish` selects npm, the daemon image, the Rust crate, the Go module, or all.
- Image, crate, and Go retry: re-run the failed jobs in the original run, or use `publish-tag` with `publish: image`, `publish: rust`, or `publish: go`. If `release` itself failed, "Re-run failed jobs" skips them.
- `Release Preview` (`.github/workflows/release-preview.yml`): manual dry-run restricted to `main`, `beta`, and `alpha` (`pnpm release:dry-run`), no publish side effects.
- `Daemon image scan` (`.github/workflows/daemon-image-scan.yml`): daily Trivy re-scan of the published `latest`, `beta`, and `alpha` daemon images on both platforms, each against the `.trivyignore` of its own branch (`main`, `beta`, `alpha`). A CRITICAL or HIGH finding fails the run and opens (or comments on) a tracking issue; the fix is a patched release, or a security-reviewed `.trivyignore` entry on that branch. Schedules run from the default branch only.

Install channels:

- Stable: `npm i @zama-fhe/sdk`
- Beta: `npm i @zama-fhe/sdk@beta`
- Alpha: `npm i @zama-fhe/sdk@alpha`

## Architecture Guidelines

### Key Design Principles

- **Framework-agnostic core**: `sdk` defines the `GenericSigner` interface; library-specific adapters (viem, ethers, wagmi) implement it
- **Contract call builders**: pure functions returning `ContractCallConfig` objects, composed by library-specific sub-paths
- **Error hierarchy**: all SDK errors extend `TokenError` with typed error codes; use specific subclasses (`EncryptionFailedError`, `SigningRejectedError`, etc.)

### Adding a New Signer Adapter

1. Implement the `GenericSigner` interface under `packages/sdk/src/<library>/`, exported from `index.ts`
2. Expose it as a subpath export (see [Adding a Subpath Export](#adding-a-subpath-export))
3. Add tests

### Adding a Subpath Export

1. Add `"<name>/index": "src/<name>/index.ts"` to the package's `rolldown.config.ts` (`entryPoints` in `packages/sdk`, `input` in `packages/react-sdk`).
2. Add `./<name>` to the package's `package.json` `exports` by copying an existing entry, keeping `"@zama-fhe/source"` first and pointing at the `src` entry file so workspace typecheck and tests resolve it from source. In `packages/sdk`, also add it to `typesVersions`. `pnpm test:run` checks both.
3. Optional: to track its public API, add an `api-extractor.<name>.json` (copy `api-extractor.vaults.json`), add it to the package's `api-report` and `api-report:check` scripts and the root `api-report:check:<package>` script, then run `pnpm api-report`.

### Adding React Hooks

1. Provider-based hooks go in `packages/react-sdk/src/token/` or `src/relayer/`
2. Library-specific hooks go in `packages/react-sdk/src/<library>/`
3. Export from the appropriate `index.ts`

## Reporting Issues

Use [GitHub Issues](https://github.com/zama-ai/sdk/issues) for bug reports and feature requests. Please include:

- Steps to reproduce
- Expected vs actual behavior
- SDK version and environment details

## License

By contributing, you agree that your contributions will be licensed under the [BSD-3-Clause-Clear License](LICENSE).
