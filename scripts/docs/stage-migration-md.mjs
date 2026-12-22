#!/usr/bin/env node
// Stages the canonical v3-to-v4 migration guide as plain GitHub-flavored Markdown
// inside a package directory for npm publishing (prepack), and removes it on postpack.
//
// Usage:
//   node scripts/docs/stage-migration-md.mjs <package-dir>
//   node scripts/docs/stage-migration-md.mjs --clean <package-dir>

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

function toPlainMarkdown(raw) {
  // Strip YAML frontmatter.
  let out = raw.replace(/^---\n[\s\S]*?\n---\n+/, "");

  // Convert GitBook {% hint style="..." %} blocks to GitHub-flavored alerts.
  out = out.replace(
    /\{%\s*hint\s+style="(info|warning|danger|success)"\s*%\}\n([\s\S]*?)\n\{%\s*endhint\s*%\}/g,
    (_, style, body) => {
      const tag =
        style === "warning"
          ? "WARNING"
          : style === "danger"
            ? "CAUTION"
            : style === "success"
              ? "TIP"
              : "NOTE";
      const quoted = body
        .trim()
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
      return `> [!${tag}]\n${quoted}`;
    },
  );

  return out;
}

const rendered = toPlainMarkdown(readFileSync(sourcePath, "utf8"));
writeFileSync(destPath, rendered, "utf8");
