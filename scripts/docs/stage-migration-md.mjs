#!/usr/bin/env node
// Stages the canonical v3-to-v4 migration guide as plain GitHub-flavored Markdown
// inside a package directory for npm publishing (prepack), and removes it on postpack.

import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sourcePath = join(repoRoot, "docs", "gitbook", "src", "guides", "migrate-v3-to-v4.md");

const args = process.argv.slice(2);
const clean = args.includes("--clean");
const targetArg = args.find((a) => !a.startsWith("-"));

if (!targetArg) {
  console.error("Usage: stage-migration-md.mjs [--clean] <package-dir>");
  process.exit(1);
}

const destPath = join(resolve(targetArg), "MIGRATION.md");

if (clean) {
  rmSync(destPath, { force: true });
  process.exit(0);
}

const GITHUB_ALERTS = { info: "NOTE", warning: "WARNING", danger: "CAUTION", success: "TIP" };

function stripFrontmatter(markdown) {
  return markdown.replace(/^---\n[\s\S]*?\n---\n+/, "");
}

function hintsToGithubAlerts(markdown) {
  return markdown.replace(
    /\{%\s*hint\s+style="(info|warning|danger|success)"\s*%\}\n([\s\S]*?)\n\{%\s*endhint\s*%\}/g,
    (_, style, body) =>
      [`[!${GITHUB_ALERTS[style]}]`, ...body.trim().split("\n")]
        .map((line) => `> ${line}`.trimEnd())
        .join("\n"),
  );
}

// The linked pages are not in the npm tarball.
function relativeLinksToGithub(markdown) {
  const { rawGithubBaseUrl } = JSON.parse(
    readFileSync(join(repoRoot, "docs", "llm", "corpus.config.json"), "utf8"),
  );
  const branch = rawGithubBaseUrl.replace(/\/$/, "").split("/").at(-1);
  const guidesUrl = `https://github.com/zama-ai/sdk/blob/${branch}/docs/gitbook/src/guides/`;
  return markdown.replace(
    /\]\((\.\.?\/[^)\s]+)\)/g,
    (_, target) => `](${new URL(target, guidesUrl).href})`,
  );
}

const guide = readFileSync(sourcePath, "utf8");
writeFileSync(destPath, relativeLinksToGithub(hintsToGithubAlerts(stripFrontmatter(guide))));
