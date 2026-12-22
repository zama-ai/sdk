import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import { findUrlProblems } from "../check-target.mjs";
import {
  betaHasSubstance,
  emptyBetaTemplate,
  RAW_END,
  RAW_START,
  TODO_MARKER,
} from "../changelog.mjs";
import { retargetUrls } from "../retarget.mjs";

// ─────────────────────────────────────────────── function-level regressions ──

describe("retargetUrls — raw.githubusercontent branch segment", () => {
  test("main → beta flips the branch", () => {
    expect(retargetUrls("raw.githubusercontent.com/zama-ai/sdk/main/llms.txt", "beta")).toBe(
      "raw.githubusercontent.com/zama-ai/sdk/beta/llms.txt",
    );
  });

  test("beta → main flips back", () => {
    expect(retargetUrls("raw.githubusercontent.com/zama-ai/sdk/beta/llms-full.txt", "main")).toBe(
      "raw.githubusercontent.com/zama-ai/sdk/main/llms-full.txt",
    );
  });
});

describe("retargetUrls — docs.zama.org space segment (stable is implicit)", () => {
  const stableUrl = "docs.zama.org/protocol/sdk/guides/handle-errors.md";
  const betaUrl = "docs.zama.org/protocol/sdk/beta/guides/handle-errors.md";

  test("main → beta INSERTS the beta segment", () => {
    expect(retargetUrls(stableUrl, "beta")).toBe(betaUrl);
  });

  test("beta → main REMOVES the beta segment", () => {
    expect(retargetUrls(betaUrl, "main")).toBe(stableUrl);
  });

  test("retargeting to the current branch is a no-op (idempotent)", () => {
    expect(retargetUrls(betaUrl, "beta")).toBe(betaUrl);
    expect(retargetUrls(stableUrl, "main")).toBe(stableUrl);
  });

  test("rewrites every occurrence on a line", () => {
    const both = `see ${stableUrl} and ${stableUrl}`;
    expect(retargetUrls(both, "beta")).toBe(`see ${betaUrl} and ${betaUrl}`);
  });

  test("does not treat a real path segment as a space segment", () => {
    // `overview` is a page, not a space — beta must be inserted before it.
    expect(retargetUrls("docs.zama.org/protocol/sdk/overview.md", "beta")).toBe(
      "docs.zama.org/protocol/sdk/beta/overview.md",
    );
  });
});

describe("retargetUrls — round-trip byte-identity", () => {
  // A promotion (main→beta) followed by its inverse (beta→main) must
  // return the exact original bytes, and vice-versa. Any asymmetry in the
  // insert/remove-`beta/` logic would surface as a mismatch here.
  test("main → beta → main is byte-identical", () => {
    const stable = [
      "raw.githubusercontent.com/zama-ai/sdk/main/llms.txt",
      "docs.zama.org/protocol/sdk/guides/x.md",
      "docs.zama.org/protocol/sdk/reference/sdk/Token.md",
      "github.com/zama-ai/sdk/blob/main/CHANGELOG.md",
    ].join("\n");
    expect(retargetUrls(retargetUrls(stable, "beta"), "main")).toBe(stable);
  });

  test("beta → main → beta is byte-identical", () => {
    const beta = [
      "raw.githubusercontent.com/zama-ai/sdk/beta/llms-full.txt",
      "docs.zama.org/protocol/sdk/beta/guides/x.md",
      "docs.zama.org/protocol/sdk/beta/overview.md",
    ].join("\n");
    expect(retargetUrls(retargetUrls(beta, "main"), "beta")).toBe(beta);
  });

  // beta↔alpha is a primary path (alpha syncs from beta). Both use the beta space, so the
  // flip touches only the raw branch — the round-trip must leave the beta/ space untouched
  // (no drift, no double-insert).
  test("beta → alpha → beta is byte-identical", () => {
    const beta = [
      "raw.githubusercontent.com/zama-ai/sdk/beta/llms-full.txt",
      "docs.zama.org/protocol/sdk/beta/guides/x.md",
      "docs.zama.org/protocol/sdk/beta/overview.md",
    ].join("\n");
    expect(retargetUrls(retargetUrls(beta, "alpha"), "beta")).toBe(beta);
  });
});

describe("retargetUrls — mixed content", () => {
  test("only the wrong URL flips; correct and unrelated URLs stay put", () => {
    const content = [
      "docs.zama.org/protocol/sdk/beta/wrong.md", // wrong for main → flips to stable
      "docs.zama.org/protocol/sdk/right.md", // already stable → unchanged
      "raw.githubusercontent.com/zama-ai/sdk/main/ok.txt", // already main → unchanged
      "docs.zama.org/other/path.md", // not the /protocol/sdk/ space → unchanged
    ].join("\n");
    expect(retargetUrls(content, "main")).toBe(
      [
        "docs.zama.org/protocol/sdk/wrong.md",
        "docs.zama.org/protocol/sdk/right.md",
        "raw.githubusercontent.com/zama-ai/sdk/main/ok.txt",
        "docs.zama.org/other/path.md",
      ].join("\n"),
    );
  });
});

describe("retargetUrls — malformed / out-of-scope links are left alone", () => {
  test("a bare `.../sdk/main` with no trailing slash is not rewritten", () => {
    // The raw.github rewrite only targets the `<branch>/<path>` form. A dangling
    // `.../sdk/main` (end of string, no following `/path`) has no trailing slash and
    // must be left untouched — flipping it would corrupt a non-file reference.
    const bare = "see raw.githubusercontent.com/zama-ai/sdk/main";
    expect(retargetUrls(bare, "beta")).toBe(bare);
  });

  test("a github `blob/<branch>` link is never retargeted", () => {
    // The canonical CHANGELOG link lives at github.com/.../blob/main and must always
    // point at main regardless of target — it is neither a raw.github corpus link nor
    // a docs.zama.org space link, so retargetUrls must not touch it.
    const blob = "github.com/zama-ai/sdk/blob/main/CHANGELOG.md";
    expect(retargetUrls(blob, "beta")).toBe(blob);
    expect(retargetUrls(blob, "main")).toBe(blob);
  });
});

describe("findUrlProblems — catches the implicit-stable blind spot", () => {
  test("space-less (stable) URL on beta is flagged", () => {
    const problems = findUrlProblems("docs.zama.org/protocol/sdk/guides/x.md", "beta");
    expect(problems).toEqual([`links to the "stable" GitBook space (expected "beta")`]);
  });

  test("beta URL on main is flagged", () => {
    const problems = findUrlProblems("docs.zama.org/protocol/sdk/beta/guides/x.md", "main");
    expect(problems).toEqual([`links to the "beta" GitBook space (expected "stable")`]);
  });

  test("correctly-targeted URLs are clean in both directions", () => {
    expect(findUrlProblems("docs.zama.org/protocol/sdk/beta/x.md", "beta")).toEqual([]);
    expect(findUrlProblems("docs.zama.org/protocol/sdk/x.md", "main")).toEqual([]);
  });

  test("wrong raw.githubusercontent branch is flagged", () => {
    const problems = findUrlProblems("raw.githubusercontent.com/zama-ai/sdk/main/llms.txt", "beta");
    expect(problems).toEqual([`links to the "main" branch (expected "beta")`]);
  });
});

// The `prerelease`→`beta` rename leaves the renamed branch carrying the old
// `.../sdk/prerelease/...` raw URLs and `.../sdk/alpha/...` space URLs. `docs:retarget beta`
// must migrate them (not corrupt/dead-link them), and `check-target` must flag them.
describe("legacy prerelease/alpha migration (one-time prerelease→beta rename)", () => {
  test("retargetUrls rewrites a legacy prerelease raw branch to the target", () => {
    expect(retargetUrls("raw.githubusercontent.com/zama-ai/sdk/prerelease/llms.txt", "beta")).toBe(
      "raw.githubusercontent.com/zama-ai/sdk/beta/llms.txt",
    );
  });

  test("retargetUrls rewrites a legacy alpha space to the target space (and removes it for main)", () => {
    expect(retargetUrls("docs.zama.org/protocol/sdk/alpha/guides/x.md", "beta")).toBe(
      "docs.zama.org/protocol/sdk/beta/guides/x.md",
    );
    expect(retargetUrls("docs.zama.org/protocol/sdk/alpha/guides/x.md", "main")).toBe(
      "docs.zama.org/protocol/sdk/guides/x.md",
    );
  });

  test("findUrlProblems flags a legacy prerelease raw branch and alpha space", () => {
    expect(
      findUrlProblems("raw.githubusercontent.com/zama-ai/sdk/prerelease/llms.txt", "beta"),
    ).toEqual([`links to the "prerelease" branch (expected "beta")`]);
    expect(findUrlProblems("docs.zama.org/protocol/sdk/alpha/x.md", "beta")).toEqual([
      `links to the "alpha" GitBook space (expected "beta")`,
    ]);
  });
});

// `alpha` is a valid target: its raw/LLM URLs self-target `alpha` (so alpha testers' agents
// fetch alpha content), while its docs.zama.org links use the `beta` space (alpha has no space).
describe("alpha target — raw self-targets alpha, docs.zama.org uses the beta space", () => {
  test("retargetUrls → alpha rewrites raw branches to alpha", () => {
    expect(retargetUrls("raw.githubusercontent.com/zama-ai/sdk/beta/llms.txt", "alpha")).toBe(
      "raw.githubusercontent.com/zama-ai/sdk/alpha/llms.txt",
    );
    expect(retargetUrls("raw.githubusercontent.com/zama-ai/sdk/prerelease/x", "alpha")).toBe(
      "raw.githubusercontent.com/zama-ai/sdk/alpha/x",
    );
  });

  test("retargetUrls → alpha maps the docs.zama.org space to beta", () => {
    expect(retargetUrls("docs.zama.org/protocol/sdk/alpha/guides/x.md", "alpha")).toBe(
      "docs.zama.org/protocol/sdk/beta/guides/x.md",
    );
    expect(retargetUrls("docs.zama.org/protocol/sdk/overview.md", "alpha")).toBe(
      "docs.zama.org/protocol/sdk/beta/overview.md",
    );
  });

  test("retargetUrls rewrites alpha raw AWAY when targeting beta/main", () => {
    expect(retargetUrls("raw.githubusercontent.com/zama-ai/sdk/alpha/x", "beta")).toBe(
      "raw.githubusercontent.com/zama-ai/sdk/beta/x",
    );
    expect(retargetUrls("raw.githubusercontent.com/zama-ai/sdk/alpha/x", "main")).toBe(
      "raw.githubusercontent.com/zama-ai/sdk/main/x",
    );
  });

  test("retargetUrls → alpha is idempotent", () => {
    const alpha = [
      "raw.githubusercontent.com/zama-ai/sdk/alpha/llms-full.txt",
      "docs.zama.org/protocol/sdk/beta/guides/x.md",
    ].join("\n");
    expect(retargetUrls(alpha, "alpha")).toBe(alpha);
  });

  test("findUrlProblems for alpha: raw must be alpha, space must be beta", () => {
    expect(
      findUrlProblems(
        "raw.githubusercontent.com/zama-ai/sdk/alpha/x\ndocs.zama.org/protocol/sdk/beta/y.md",
        "alpha",
      ),
    ).toEqual([]);
    expect(findUrlProblems("raw.githubusercontent.com/zama-ai/sdk/beta/x", "alpha")).toEqual([
      `links to the "beta" branch (expected "alpha")`,
    ]);
    expect(findUrlProblems("docs.zama.org/protocol/sdk/guides/x.md", "alpha")).toEqual([
      `links to the "stable" GitBook space (expected "beta")`,
    ]);
  });
});

// ───────────────────────────────── promotion-through-retarget integration ──
//
// These drive the REAL retarget.mjs as a subprocess over a throwaway tmp fixture
// tree (scripts resolve their root from process.cwd(), so cwd = the fixture). They
// exercise the full ordering — promote → URL-rewrite → oxfmt → llm:build — and its
// coupling with promoteChangelog. Never touch the live worktree docs/corpus.

const testDir = dirname(fileURLToPath(import.meta.url));
const scriptsDocsDir = join(testDir, ".."); // scripts/docs
const repoRoot = join(scriptsDocsDir, "..", ".."); // repo root
const repoBinDir = join(repoRoot, "node_modules/.bin"); // oxfmt lives here
const RETARGET = join(scriptsDocsDir, "retarget.mjs");
const CHECK_TARGET = join(scriptsDocsDir, "check-target.mjs");
const BUILD_LLMS = join(scriptsDocsDir, "..", "llm", "build-llms.mjs");

// The fixture has no node_modules; retarget falls back to a bare `oxfmt` and
// build-llms shells a bare `oxfmt` too, so the real repo's .bin must be on PATH.
const childEnv = { ...process.env, PATH: `${repoBinDir}:${process.env.PATH ?? ""}` };

function runNode(script, args, cwd) {
  return spawnSync("node", [script, ...args], { cwd, encoding: "utf8", env: childEnv });
}

function expectOk(res) {
  if (res.status !== 0) {
    throw new Error(
      `expected exit 0 but got ${res.status}\n── stdout ──\n${res.stdout}\n── stderr ──\n${res.stderr}`,
    );
  }
}

const CHANGELOG = `# Changelog

## [3.4.0](https://github.com/zama-ai/sdk/compare/v3.3.0...v3.4.0) (2026-07-17)

### Features

- **sdk:** ship the FHE runtime tuning knobs ([#600](https://github.com/zama-ai/sdk/issues/600))

## [3.3.0](https://github.com/zama-ai/sdk/compare/v3.2.0...v3.3.0) (2026-07-08)

### Features

- **sdk:** confidentialTransferAndCall ([#500](https://github.com/zama-ai/sdk/issues/500))
`;

const README = `# Zama SDK

### What is Zama SDK?

The Zama SDK lets developers build privacy-preserving dApps with FHE behind a clear-text-in, clear-text-out API.
`;

const SUMMARY = `# Table of contents

## Changelog

- [Beta](changelog/beta.md)
- [3.x](changelog/v3.md)
  - [3.1.x](changelog/v3-1.md)
  - [3.0.x](changelog/v3-0.md)

## Docs

- [Overview](overview.md)
`;

const OVERVIEW = `---
title: Overview
description: Overview of the Zama SDK.
---

# Overview

Welcome to the SDK docs.
`;

const V3_INDEX = `---
title: 3.x
description: Release notes for the 3.x line.
---

# 3.x

Plain-language release notes for the \`3.x\` line.

## Versions

- [**3.1.x**](v3-1.md): Release notes for the 3.1.x line.
- [**3.0.x**](v3-0.md): Release notes for the 3.0.x line.
`;

const V3_0 = `---
title: 3.0.x
description: Release notes for the 3.0.x line.
---

# 3.0.x

This page covers the \`3.0.x\` line.

## 3.0.0

_Released 2026-01-01._

The first stable v3 line.
`;

// Carries an inbound anchor into the Beta page's "FHE runtime" heading — promotion
// must repoint it to the new version page (else it dangles). Exercises A1's
// anchor-repoint folded into retarget's changed[].
const V3_1 = `---
title: 3.1.x
description: Release notes for the 3.1.x line.
---

# 3.1.x

This page covers the \`3.1.x\` line.

## 3.1.0

_Released 2026-02-01._

Per-chain tuning is documented under [FHE runtime](beta.md#fhe-runtime).
`;

// A staged Beta page: editorial prose (with a flippable beta-space URL and a
// beta raw.github URL, so promotion carries them into the version page and
// retarget's URL-rewrite must flip them), plus the machine-owned raw-material block.
const STAGED_BETA = [
  "---",
  "title: Beta",
  "description: Unreleased changes on the beta (beta) line.",
  "---",
  "",
  "# Beta",
  "",
  '{% hint style="warning" %}',
  "**Unreleased.** These changes are on the beta (`beta`) line and are not yet in a stable release.",
  "{% endhint %}",
  "",
  "The internal FHE backend moved to `@fhevm/sdk`. See the [beta runtime reference](https://docs.zama.org/protocol/sdk/beta/guides/runtime.md) and the [raw corpus](https://raw.githubusercontent.com/zama-ai/sdk/beta/llms.txt).",
  "",
  "## FHE runtime",
  "",
  "`createConfig` accepts a process-wide `runtime` object that configures the FHE engine.",
  "",
  // A table whose column width is driven by a beta-space URL: flipping it to
  // stable (dropping the `beta/` segment, 6 chars) forces oxfmt to reflow the
  // table. This is the #538 shape — if llm:build ran BEFORE oxfmt, the corpus would
  // capture the pre-reflow widths and a fresh build would diverge.
  "| Setting | Reference |",
  "| --- | --- |",
  "| runtime | https://docs.zama.org/protocol/sdk/beta/guides/runtime.md |",
  "",
  "## Bug fixes",
  "",
  "- **sdk:** correct the Hoodi KMSVerifier preset address.",
  "",
  RAW_START,
  "",
  "## Release notes (raw material)",
  "",
  TODO_MARKER,
  "",
  "### 3.4.0-beta.1 — 2026-07-15",
  "",
  "#### Features",
  "",
  "- **sdk:** ship the FHE runtime tuning knobs ([#600](https://github.com/zama-ai/sdk/issues/600))",
  "",
  RAW_END,
  "",
].join("\n");

const createdDirs = [];

function freshDir() {
  const dir = mkdtempSync(join(tmpdir(), "retarget-it-"));
  createdDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of createdDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function write(root, rel, content) {
  const abs = join(root, rel);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content);
}

function corpusConfig(branch) {
  return `${JSON.stringify(
    {
      schemaVersion: 1,
      rawGithubBaseUrl: `https://raw.githubusercontent.com/zama-ai/sdk/${branch}`,
      docs: { root: "docs/gitbook/src", summary: "docs/gitbook/src/SUMMARY.md" },
      examples: { approved: ["no-example"], excluded: ["no-excluded"], docFiles: ["README.md"] },
      readmes: [
        { path: "README.md", title: "Repository README", description: "Monorepo overview." },
      ],
      apiReports: ["etc/none.api.md"],
      forbiddenPaths: ["node_modules"],
    },
    null,
    2,
  )}\n`;
}

/** Build a corpus-buildable fixture tree. `branch` sets corpus.config's rawGithubBaseUrl;
 *  `beta` is a staged tip ("staged") or the empty reset template ("empty"). */
function makeFixture(root, { branch = "beta", beta = "staged" } = {}) {
  write(root, "CHANGELOG.md", CHANGELOG);
  write(root, "README.md", README);
  write(root, "docs/llm/corpus.config.json", corpusConfig(branch));
  write(root, "docs/gitbook/src/SUMMARY.md", SUMMARY);
  write(root, "docs/gitbook/src/overview.md", OVERVIEW);
  write(root, "docs/gitbook/src/changelog/v3.md", V3_INDEX);
  write(root, "docs/gitbook/src/changelog/v3-0.md", V3_0);
  write(root, "docs/gitbook/src/changelog/v3-1.md", V3_1);
  write(
    root,
    "docs/gitbook/src/changelog/beta.md",
    beta === "staged" ? STAGED_BETA : emptyBetaTemplate(),
  );
}

/** relpath → bytes for every file under `root` (catches new files too). */
function snapshotTree(root) {
  const out = {};
  for (const name of readdirSync(root, { recursive: true })) {
    if (typeof name !== "string") {
      continue;
    }
    const abs = join(root, name);
    if (statSync(abs).isFile()) {
      out[name] = readFileSync(abs, "utf8");
    }
  }
  return out;
}

const VERSION_PAGE = "docs/gitbook/src/changelog/v3-4.md";
const BETA_PAGE = "docs/gitbook/src/changelog/beta.md";
const read = (root, rel) => readFileSync(join(root, rel), "utf8");

describe("docs:retarget main — promotion integration", () => {
  test(
    "promote-once: version page created, beta reset, SUMMARY + index wired, anchors repointed",
    { timeout: 60_000 },
    () => {
      const dir = freshDir();
      makeFixture(dir);

      expectOk(runNode(RETARGET, ["main"], dir));

      // A version page for 3.4.0 exists with the moved prose (headings demoted one
      // level so `## FHE runtime` nests as `### FHE runtime` under `## 3.4.0`).
      const versionPage = read(dir, VERSION_PAGE);
      expect(versionPage).toContain("## 3.4.0");
      expect(versionPage).toContain("_Released 2026-07-17._");
      expect(versionPage).toContain("### FHE runtime");
      expect(versionPage).toContain("object that configures the FHE engine");
      // Machine-owned scaffolding + the Beta page's own H1 must NOT carry over.
      expect(versionPage).not.toContain(RAW_START);
      expect(versionPage).not.toContain(TODO_MARKER);
      expect(versionPage).not.toMatch(/^#\s+Beta\s*$/m);

      // The moved URLs are flipped to the stable space (the #450 guard).
      expect(versionPage).toContain("docs.zama.org/protocol/sdk/guides/runtime.md");
      expect(versionPage).not.toContain("docs.zama.org/protocol/sdk/beta/");
      expect(versionPage).toContain("raw.githubusercontent.com/zama-ai/sdk/main/llms.txt");
      expect(versionPage).not.toContain("/sdk/beta/");

      // Beta page reset to the empty template.
      expect(betaHasSubstance(read(dir, BETA_PAGE))).toBe(false);
      expect(read(dir, BETA_PAGE)).not.toContain("object that configures the FHE engine");

      // Nav wired: SUMMARY child + major-index bullet.
      expect(read(dir, "docs/gitbook/src/SUMMARY.md")).toContain("changelog/v3-4.md");
      expect(read(dir, "docs/gitbook/src/changelog/v3.md")).toMatch(/v3-4\.md/);

      // Inbound anchor repointed off the (now emptied) beta page.
      const v31 = read(dir, "docs/gitbook/src/changelog/v3-1.md");
      expect(v31).toContain("v3-4.md#fhe-runtime");
      expect(v31).not.toContain("beta.md#fhe-runtime");
    },
  );

  test(
    "run twice from an already-promoted state ⇒ zero diff (highest-value)",
    { timeout: 60_000 },
    () => {
      const dir = freshDir();
      makeFixture(dir);

      expectOk(runNode(RETARGET, ["main"], dir));
      const afterFirst = snapshotTree(dir);

      expectOk(runNode(RETARGET, ["main"], dir));
      const afterSecond = snapshotTree(dir);

      // No second version section, beta/SUMMARY unchanged, corpus byte-identical.
      expect(afterSecond).toEqual(afterFirst);
      expect(afterSecond[VERSION_PAGE].match(/^## 3\.4\.0\s*$/gm)?.length).toBe(1);
    },
  );

  test(
    "formatting invariant: a fresh llm:build reproduces the corpus byte-for-byte",
    { timeout: 60_000 },
    () => {
      const dir = freshDir();
      makeFixture(dir);

      expectOk(runNode(RETARGET, ["main"], dir));

      const corpus = ["llms.txt", "llms-full.txt", "docs/llm/corpus-manifest.json"];
      const afterRetarget = Object.fromEntries(corpus.map((f) => [f, read(dir, f)]));

      // The `llm:check` verify-clean invariant: rebuilding from the (oxfmt'd) sources
      // must not change a byte (the #538 regression: build-before-oxfmt would diverge).
      expectOk(runNode(BUILD_LLMS, [], dir));
      for (const f of corpus) {
        expect(read(dir, f), `${f} not reproduced by a fresh build`).toBe(afterRetarget[f]);
      }

      // And retarget's written sources are oxfmt-stable (guards url-rewrite-after-oxfmt).
      const written = [
        VERSION_PAGE,
        "docs/gitbook/src/changelog/v3-1.md",
        "docs/gitbook/src/changelog/v3.md",
        BETA_PAGE,
        "docs/gitbook/src/SUMMARY.md",
        "docs/llm/corpus.config.json",
      ];
      const beforeFmt = Object.fromEntries(written.map((f) => [f, read(dir, f)]));
      const fmt = spawnSync(
        join(repoBinDir, "oxfmt"),
        written.map((f) => join(dir, f)),
        { cwd: dir, encoding: "utf8", env: childEnv },
      );
      expectOk(fmt);
      for (const f of written) {
        expect(read(dir, f), `${f} not oxfmt-stable after retarget`).toBe(beforeFmt[f]);
      }
    },
  );

  test(
    "check-target main passes on the promoted version page (no residual beta/ URLs)",
    { timeout: 60_000 },
    () => {
      const dir = freshDir();
      makeFixture(dir);

      expectOk(runNode(RETARGET, ["main"], dir));
      // Meaningful only because the promoted page carried beta URLs that retarget
      // flipped: had it not, check-target main would fail here.
      const check = runNode(CHECK_TARGET, ["main"], dir);
      expect(check.status, `check-target main failed:\n${check.stderr}`).toBe(0);
    },
  );

  test("promotion-failure isolation: a throw leaves URL/corpus outputs untouched", () => {
    const dir = freshDir();
    makeFixture(dir);
    // Force promoteChangelog to throw: a missing CHANGELOG.md makes parseChangelog(null)
    // blow up. Promotion runs FIRST and flushes only on success, so retarget must abort
    // before any URL/corpus write regardless of *why* promotion threw.
    unlinkSync(join(dir, "CHANGELOG.md"));
    const before = snapshotTree(dir);

    const res = runNode(RETARGET, ["main"], dir);

    expect(res.status).not.toBe(0);
    expect(snapshotTree(dir)).toEqual(before); // nothing half-written
    expect(read(dir, "docs/llm/corpus.config.json")).toContain("/sdk/beta");
    expect(existsSync(join(dir, "llms.txt"))).toBe(false); // build never ran
  });

  test("no-op-safe: nothing to promote and no URLs to flip ⇒ exit 0, zero writes", () => {
    const dir = freshDir();
    // Already on main + an empty Beta page ⇒ promoteChangelog no-ops ("beta page is
    // empty") and there are no URLs to flip.
    makeFixture(dir, { branch: "main", beta: "empty" });
    const before = snapshotTree(dir);

    const res = runNode(RETARGET, ["main"], dir);

    expectOk(res);
    expect(snapshotTree(dir)).toEqual(before); // zero writes
    expect(existsSync(join(dir, VERSION_PAGE))).toBe(false); // no version page
    expect(existsSync(join(dir, "llms.txt"))).toBe(false); // build was skipped
  });

  test(
    "stale-CHANGELOG guard: warns loudly on stderr but exits 0 with zero writes",
    { timeout: 60_000 },
    () => {
      const dir = freshDir();
      // The stale-CHANGELOG shape: already on main, the newest mainline entry (3.4.0)
      // is already on its version page, yet the Beta page STILL carries staged content
      // (the release commit that would add a NEWER `## [X.Y.Z]` wasn't pulled). Beta
      // here carries NO branch/space URLs, so the URL pass has nothing to flip — the
      // only thing that could write is promotion, and the guard suppresses it, letting
      // us assert BOTH exit 0 and zero writes.
      makeFixture(dir, { branch: "main", beta: "staged" });
      write(
        dir,
        BETA_PAGE,
        [
          "---",
          "title: Beta",
          "description: Unreleased changes on the beta (beta) line.",
          "---",
          "",
          "# Beta",
          "",
          '{% hint style="warning" %}',
          "**Unreleased.** Preview only.",
          "{% endhint %}",
          "",
          "## FHE runtime",
          "",
          "`createConfig` accepts a process-wide `runtime` object.",
          "",
        ].join("\n"),
      );
      write(
        dir,
        VERSION_PAGE,
        [
          "---",
          "title: 3.4.x",
          "description: Release notes for the 3.4.x line.",
          "---",
          "",
          "# 3.4.x",
          "",
          "## 3.4.0",
          "",
          "_Released 2026-07-17._",
          "",
          "The FHE runtime tuning knobs shipped.",
          "",
        ].join("\n"),
      );
      const before = snapshotTree(dir);

      const res = runNode(RETARGET, ["main"], dir);

      expectOk(res); // exit 0 preserved — a stale CHANGELOG must never block the merge
      expect(res.stderr).toMatch(/CHANGELOG\.md may be stale/);
      expect(res.stderr).toContain("3.4.0");
      expect(snapshotTree(dir)).toEqual(before); // zero writes
      expect(existsSync(join(dir, "llms.txt"))).toBe(false); // build skipped
    },
  );
});

const ALPHA_PAGE = "docs/changelog/alpha.md";
const STAGED_ALPHA = `---
title: Alpha
description: Unreleased changes on the alpha channel.
---

# Alpha

> Not published on GitBook.

## FHE runtime

**Breaking: \`runtime\` is required.** See the [overview](../gitbook/src/overview.md#overview).

\`\`\`\`md
\`\`\`ts
\`\`\`
## Not a topic
\`\`\`\`

### Runtime detail

Pass it once.

## Node.js

Node.js 26 is required.
`;
const CHECK_LINKS = join(scriptsDocsDir, "check-links.mjs");

describe("docs:retarget beta: alpha changelog", () => {
  test(
    "merges the alpha topics into the Beta page and deletes the file",
    { timeout: 60_000 },
    () => {
      const dir = freshDir();
      makeFixture(dir, { branch: "alpha", beta: "staged" });
      write(
        dir,
        ALPHA_PAGE,
        `${STAGED_ALPHA}\nSee https://raw.githubusercontent.com/zama-ai/sdk/alpha/llms.txt.\n`,
      );

      expectOk(runNode(RETARGET, ["beta"], dir));

      const beta = read(dir, BETA_PAGE);
      const positions = [
        "**Unreleased.**",
        "## FHE runtime",
        "process-wide `runtime` object",
        "**Breaking: `runtime` is required.** See the [overview](../overview.md#overview).",
        "## Not a topic",
        "### Runtime detail",
        "## Bug fixes",
        "## Node.js",
        RAW_START,
      ].map((text) => beta.indexOf(text));
      expect(positions).not.toContain(-1);
      expect(positions).toEqual(positions.toSorted((a, b) => a - b));
      expect(beta.match(/^## FHE runtime$/gm)).toHaveLength(1);
      expect(beta).not.toContain("Not published on GitBook");
      expect(beta).not.toContain("/zama-ai/sdk/alpha/");
      expect(existsSync(join(dir, ALPHA_PAGE))).toBe(false);
      expect(read(dir, "llms.txt")).not.toContain(ALPHA_PAGE);
      expectOk(runNode(CHECK_LINKS, [], dir));

      const after = snapshotTree(dir);
      expectOk(runNode(RETARGET, ["beta"], dir));
      expect(snapshotTree(dir)).toEqual(after);
    },
  );

  test(
    "replaces the empty Beta placeholder and rebuilds without a URL to flip",
    { timeout: 60_000 },
    () => {
      const dir = freshDir();
      makeFixture(dir, { branch: "beta", beta: "empty" });
      write(dir, ALPHA_PAGE, STAGED_ALPHA);

      expectOk(runNode(RETARGET, ["beta"], dir));

      expect(read(dir, BETA_PAGE)).toContain("## Node.js");
      expect(read(dir, BETA_PAGE)).not.toContain("Nothing is staged");
      expect(read(dir, "llms.txt")).not.toContain(ALPHA_PAGE);
    },
  );

  test.for([
    ["above the first topic", STAGED_ALPHA.replace("## FHE runtime", "A stray note.\n\n$&")],
    ["quoted below the banner", STAGED_ALPHA.replace("## FHE runtime", "> A stray note.\n\n$&")],
    ["with no topic at all", "# Alpha\n\n- A stray note.\n"],
  ])("a note %s fails the move and changes nothing", ([, alpha]) => {
    const dir = freshDir();
    makeFixture(dir, { branch: "alpha", beta: "staged" });
    write(dir, ALPHA_PAGE, alpha);
    const before = snapshotTree(dir);

    const res = runNode(RETARGET, ["beta"], dir);

    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain("A stray note.");
    expect(snapshotTree(dir)).toEqual(before);
  });

  test("keeps the alpha changelog when the Beta page can't be read", () => {
    const dir = freshDir();
    makeFixture(dir, { branch: "alpha" });
    write(dir, ALPHA_PAGE, STAGED_ALPHA);
    unlinkSync(join(dir, BETA_PAGE));

    expect(runNode(RETARGET, ["beta"], dir).status).not.toBe(0);
    expect(read(dir, ALPHA_PAGE)).toBe(STAGED_ALPHA);
  });

  test("docs:retarget alpha keeps the alpha changelog, in llms.txt", { timeout: 60_000 }, () => {
    const dir = freshDir();
    makeFixture(dir, { branch: "beta", beta: "empty" });
    write(dir, ALPHA_PAGE, STAGED_ALPHA);

    expectOk(runNode(RETARGET, ["alpha"], dir));

    expect(read(dir, ALPHA_PAGE)).toBe(STAGED_ALPHA);
    expect(read(dir, "llms.txt")).toContain(`/sdk/alpha/${ALPHA_PAGE}`);
  });

  test("docs:check-links reports a broken link in the alpha changelog", () => {
    const dir = freshDir();
    makeFixture(dir);
    write(dir, ALPHA_PAGE, STAGED_ALPHA.replace("overview.md", "missing.md"));

    const res = runNode(CHECK_LINKS, [], dir);

    expect(res.status).toBe(1);
    expect(res.stderr).toContain(`${ALPHA_PAGE}:`);
    expect(res.stderr).toContain("missing.md");
  });
});

describe("docs:retarget beta: no alpha changelog", () => {
  test("changes nothing when the docs already target beta", () => {
    const dir = freshDir();
    makeFixture(dir, { branch: "beta", beta: "staged" });
    const before = snapshotTree(dir);

    expectOk(runNode(RETARGET, ["beta"], dir));

    expect(snapshotTree(dir)).toEqual(before);
  });
});
