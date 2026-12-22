# AGENTS.md

`@zama-fhe/sdk` (core) and `@zama-fhe/react-sdk` (React hooks) let apps use confidential contracts on the Zama Protocol without handling FHE. Go and Rust apps reach the same SDK through `packages/sdk-daemon` over a Unix socket. `CLAUDE.md` is a symlink to this file.

## Commands

Use pnpm, at the version pinned by `packageManager` in `package.json`, on Node 26.13 or later. Don't use npm or yarn, except npm 11 inside `examples/` (see [`CONTRIBUTING.md`](CONTRIBUTING.md)).

```bash
pnpm install          # also initializes git submodules, runs forge soldeer install, and sets up git hooks
pnpm build            # build packages
pnpm test:run         # unit tests
pnpm typecheck
pnpm lint             # oxlint and the ast-grep rules
pnpm format
pnpm e2e:test         # needs a build first
pnpm test:stories     # the Stop hook and pre-push-review run it; needs pnpm build:sdk, and pnpm examples:install once
pnpm llm:build        # after editing docs/gitbook or public JSDoc
pnpm api-report       # after changing a public export
pnpm docs:check-links # after editing docs/gitbook
```

`.claude/` is generated from `claude-setup/` by `pnpm setup:claude` (`--sync` installs from `origin/beta` and turns the git hooks' sync back on). Edit `claude-setup/`. [`CONTRIBUTING.md`](CONTRIBUTING.md) has the full development workflow.

## Before you change or ship

- If `.claude/.claude-setup-source` is missing and `git config zama.claudeSetup` is not `off`, ask the user to run `pnpm setup:claude --sync` and restart Claude Code.
- Read [`docs/agents/daemon.md`](docs/agents/daemon.md) before changing `packages/sdk-daemon/`, `clients/`, `proto/`, or `docs/gitbook/src/native/`.
- Read [`test/STORIES.md`](test/STORIES.md) and [`test/INVARIANTS.md`](test/INVARIANTS.md) before you add, change or delete a test.
- Dependabot version-update PRs open against `beta`; security-update PRs open against `main`. Land every fix on `beta` first, then close the `main` PR, unless a published range excludes the patched version or the vulnerable version ships in the daemon image: those are release decisions for the operator. Triage them with the `dependabot` skill (`/dependabot`).
- Run the `pre-push-review` skill as the last step before you push or open a PR, not while implementing, and put its result in the PR description.
