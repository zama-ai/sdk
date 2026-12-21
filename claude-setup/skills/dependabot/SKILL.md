---
name: dependabot
description: "Triage the open Dependabot PRs on this repo: classify each one (version update on beta, security update on main, major bump, broken group), read its CI, propose approve, close, ignore, fix or wait as a table, and after the operator confirms, approve or close on GitHub and repair broken PRs in a local worktree without pushing. Use for /dependabot [PR numbers] [--auto], or when asked to handle, triage or fix Dependabot PRs."
---

# Dependabot

Every Dependabot PR gets one of five outcomes: approve, close, ignore its major, fix, or wait. The operator merges. Never merge, never push, and never post a review, comment or close before the operator confirms the table in step 3, unless they passed `--auto`, which confirms the table but still leaves pushes and merges to them.

## 1. Inventory

```bash
git fetch origin
gh pr list --author app/dependabot --state open --limit 100 \
  --json number,title,baseRefName,headRefName,createdAt,mergeStateStatus,reviewDecision
```

Once our lockfile has the patched version, Dependabot opens no PR for a published `dependencies` or `peerDependencies` range that still allows the vulnerable one, so also read the open alerts on the ranges we publish:

```bash
gh api --paginate 'repos/{owner}/{repo}/dependabot/alerts?state=open&per_page=100' \
  --jq '.[] | select(.dependency.manifest_path | test("^packages/[^/]+/package.json$"))
        | [.security_advisory.severity, .dependency.manifest_path, .dependency.package.name, .security_vulnerability.first_patched_version.identifier] | @tsv'
```

Compare each with the package's range in `origin/beta`:

- **Allows a vulnerable version.** Raise the minimum on `beta` to the patched version (step 4). Fresh installs already resolve the patched version, so it waits for the next promotion; no hotfix.
- **Excludes the patched version** (exact pin, `~`, upper bound). Widen it on `beta` (step 4); the operator decides between the next promotion and a hotfix on `main`.
- **Already starts at the patched version.** Nothing to do: it ships with the next promotion. Leave it out of the report.

If the API refuses the call, say the alerts were not read and go on with the PRs.

Limit to the PR numbers given, if any. Then, for each PR, read the body for the update table, the files it touches, and its checks:

```bash
gh pr view <n> --json body,files,statusCheckRollup
gh pr checks <n>
```

The checks run only on paths their workflow filters on (`codemod.yml` runs on `codemods/**` only, for example), so a green PR with a check missing may never have tested the change. A check named `test` can come from several workflows: tell them apart with `workflowName` in `statusCheckRollup`.

## 2. Classify

`.github/dependabot.yml` sets `target-branch: beta` on every version update. Security updates ignore it and open against `main`. Nothing targets `alpha`: it gets the bumps through the beta to alpha forward merge.

- **Version update, green, minor or patch.** Approve.
- **Security update on `main`.** Land the fix on `beta` first: check `origin/beta` for the fixed version and, if it is missing, bump it there by hand (step 4). Close the `main` PR only once `origin/beta` has the fix; until then the Action is fix, and the close waits for a later run. Dependabot security PRs usually touch only the lockfile, so classify by where the vulnerable package is declared, not by the PR's files: `git grep '"<pkg>"' origin/beta -- 'packages/*/package.json'` and `pnpm --filter @zama-fhe/sdk-daemon why --prod <pkg>`. When several cases apply, the one that leaves the PR open wins.
  - **Not published and not in the daemon image** (dev and test tooling, examples). The published packages' users never get our lockfiles, so a fix on `main` would protect only CI and dev machines and cost a `main` to `beta` backmerge. Close the PR with `Fixed on beta (<pkg>@<version>), lands on main with the next promotion.`
  - **Published range.** Handle the range as an alert (step 1). If it allows the patched version, close the PR with the same comment. If it excludes the patched version, wait for the operator's release decision.
  - **Daemon production dependency.** The daemon image installs from `pnpm-lock.yaml` (`packages/sdk-daemon/Dockerfile`), so the vulnerable copy ships in it. Wait for the operator, who decides between the next promotion and a `fix(...)` hotfix on `main`.
- **Fresh security fix.** Security updates skip Dependabot's `cooldown`, so the patched version can be younger than the 3-day minimum package age that `pnpm-workspace.yaml` (`minimumReleaseAge`), Safe Chain (`.aikido`) and npm in the examples (`examples/*/.npmrc`, `min-release-age`) enforce. The install then fails or quietly resolves an older version. Wait until the version is 3 days old. Never bypass the gate with `--safe-chain-skip-minimum-package-age` or an entry in `.aikido`, `minimumReleaseAgeExclude` or `min-release-age-exclude`.
- **Major bump.** Find what uses the package (`git grep` its name in `package.json` scripts, workflows and source) and confirm the check that exercises it ran on this PR and passed; read its log for deprecation warnings. Approve if it did. If the major must wait, propose an `ignore` entry in `.github/dependabot.yml` with a one-line reason. Do not use `@dependabot ignore` comments: they live in Dependabot's state, out of review, and can be lost when the update entry changes.
- **Superseded group PR** that Dependabot left open. Close with `Superseded by #<n>`.
- **Red CI or a merge conflict.** Fix (step 4). Read the failing jobs first: `gh run view --job <id> --log-failed`, filtered to `##[error]` lines.

Known failure classes:

| Symptom                                                                                                                  | Cause                                                                                                                          | Fix                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Type errors in `packages/react-sdk` against `UseMutationOptions` or `AnyKeyQueryOptions`                                 | Two `@tanstack/*` versions in `pnpm-lock.yaml`: `react-sdk` declares a loose `>=5` range, so its copy stays on the old version | `pnpm dedupe`, then confirm one version: `grep -e "^  '@tanstack/query-core@" -e "^  '@tanstack/react-query@" pnpm-lock.yaml` (each version shows twice, under `packages` and `snapshots`) |
| `equivalence` job fails on `git diff --exit-code` under `packages/sdk-daemon/src/generated` or `clients/go/internal/gen` | `ts-proto` or another generator was bumped                                                                                     | `pnpm daemon:generate && sh clients/go/generate.sh`, commit the output                                                                                                                     |
| Merge conflict after sibling Dependabot PRs merged                                                                       | Two PRs edited the same lockfile or `package.json`                                                                             | Step 4, conflicts                                                                                                                                                                          |

## 3. Present the table

| PR  | Base | What                     | CI                         | Action                                                                                                                       |
| --- | ---- | ------------------------ | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| #n  | beta | One line, majors in bold | green, or the failing jobs | approve, close (with the comment text), ignore (with the `dependabot.yml` entry), fix (with the cause), or wait (until when) |

Under the table, list the published-range alerts that need a change on `beta`, then what you could not verify. Wait for the operator, unless `--auto`.

## 4. Act

Approve with `gh pr review <n> --approve` and close with `gh pr close <n> --comment "<text>"`. `beta` dismisses approvals on every push, so approve a PR you fix only after the operator has pushed it.

To fix a PR, work in a worktree on the Dependabot branch, never in the main checkout. Run these from the main checkout:

```bash
head=$(gh pr view <n> --json headRefName --jq .headRefName)
git worktree add -b fix/dependabot-<n> .claude/worktrees/dependabot-<n> origin/$head
git -C .claude/worktrees/dependabot-<n> branch --set-upstream-to=origin/$head
```

Add one conventional commit per fix on top of Dependabot's commit (`chore(deps): dedupe lockfile onto <pkg> <version>`, `chore(daemon): regenerate protobuf bindings with ts-proto <version>`).

To change a published range or bump a security fix by hand on `beta`, start a new branch off `origin/beta` that does not track it, from the main checkout:

```bash
git worktree add --no-track -b <branch> .claude/worktrees/<branch> origin/beta
```

For a range (`fix/dependabot-<pkg>-range`), edit `packages/<pkg>/package.json`, run `pnpm install`, and commit `fix(<pkg>): require <dependency> >=<patched version>`. For a lockfile bump (`chore/dependabot-<dependency>`), run `pnpm update -r <dependency>`; if a parent's range excludes the patched version, add a floor under `overrides` in `pnpm-workspace.yaml` next to the existing security floors and run `pnpm install`. In an example, use `npm update <dependency> --prefix examples/<name>`; in `clients/go` or `clients/rust`, `go get` or `cargo update -p`. Commit `chore(deps): bump <dependency> to <version>`.

**Conflicts.** Rebase onto the PR's base, never merge it in. Resolve `package.json` by keeping each side's newer version. Rebuild a conflicted `pnpm-lock.yaml` from Dependabot's side (`git show <dependabot commit>:pnpm-lock.yaml > pnpm-lock.yaml && pnpm install`), not from the base's: under a loose range such as `>=16.4.6`, the base's lockfile keeps the old version and silently undoes the bump. Check the bumped versions in the lockfile afterwards. The push needs `--force-with-lease=<head>:<old sha>`, which is safe here because Dependabot stops updating a branch once someone else commits to it. Do not use `@dependabot recreate`: it drops the fix commits.

**Verify** by running the commands of each job that failed, taken from its workflow's `run:` steps, plus `pnpm build`, `pnpm typecheck`, `pnpm lint` and `pnpm test:run` for a root lockfile change. Building or running `test/test-nextjs` can rewrite its `next-env.d.ts`; restore it with `git checkout -- test/test-nextjs/next-env.d.ts` before you commit. Do not push.

**Reply:** the final table with a Status column, the commands you ran with their results, and for each branch its commits, the `code` line, and the push line that fits it:

```bash
code <absolute worktree path>
git -C <absolute worktree path> push origin HEAD:<head>   # a Dependabot branch; add --force-with-lease=<head>:<old sha> after a rebase
git -C <absolute worktree path> push -u origin <branch>   # a new branch, then open a PR to beta
```
