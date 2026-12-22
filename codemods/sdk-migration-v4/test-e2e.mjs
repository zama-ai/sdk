#!/usr/bin/env node
// End-to-end convergence and idempotency test for the v4 codemod chain.

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkgDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(pkgDir, "..", "..");

function findBin(name) {
  const local = join(repoRoot, "node_modules", ".bin", name);
  if (existsSync(local)) return local;
  try {
    const commonGit = execFileSync(
      "git",
      ["rev-parse", "--path-format=absolute", "--git-common-dir"],
      { cwd: pkgDir, encoding: "utf8" },
    ).trim();
    const mainBin = join(dirname(commonGit), "node_modules", ".bin", name);
    if (existsSync(mainBin)) return mainBin;
  } catch {
    // fall back to PATH
  }
  return name;
}

const astGrep = findBin("ast-grep");
const codemod = findBin("codemod");
const oxfmt = findBin("oxfmt");
const e2e = join(pkgDir, "tests", "_e2e");

// Workflow order (must match workflow.yaml).
const CHAIN = [
  ["rule", "rename-decrypt-public-values-result.yml"],
  ["rule", "wrapper-discovery-query-keys.yml"],
  ["jssg", "wrapper-discovery-remove-token-address.ts"],
  ["rule", "drop-decrypt-public-values-proof-false.yml"],
  ["rule", "rename-registry-lookup-methods.yml"],
  ["jssg", "mark-v4-manual-sites.ts"],
];

function formatDir(targetDir) {
  execFileSync(oxfmt, [targetDir], { stdio: ["ignore", "ignore", "inherit"] });
}

function runChain(targetDir) {
  for (const [kind, file] of CHAIN) {
    if (kind === "rule") {
      execFileSync(astGrep, ["scan", "-r", join(pkgDir, "rules", file), targetDir, "-U"], {
        stdio: ["ignore", "ignore", "inherit"],
      });
    } else {
      execFileSync(
        codemod,
        [
          "jssg",
          "run",
          "--language",
          "tsx",
          "--allow-dirty",
          "-t",
          targetDir,
          join(pkgDir, "scripts", file),
        ],
        { stdio: ["ignore", "ignore", "inherit"] },
      );
    }
  }
}

function snapshot(dir) {
  return readdirSync(dir)
    .toSorted((a, b) => a.localeCompare(b))
    .map((f) => `${f}\n${readFileSync(join(dir, f), "utf8")}`)
    .join("\n----\n");
}

const tmp = mkdtempSync(join(tmpdir(), "e2e-v4-"));
let failed = 0;
try {
  cpSync(join(e2e, "input"), tmp, { recursive: true });

  runChain(tmp);
  formatDir(tmp);
  const got = snapshot(tmp);
  const want = snapshot(join(e2e, "expected"));
  if (got === want) {
    console.log("ok   full chain converges to expected");
  } else {
    console.log("FAIL full chain did not converge");
    console.log(`  want:\n${want}`);
    console.log(`  got:\n${got}`);
    failed++;
  }

  const before = snapshot(tmp);
  runChain(tmp);
  if (snapshot(tmp) === before) {
    console.log("ok   chain is idempotent (second pass no-op)");
  } else {
    console.log("FAIL chain not idempotent (second pass changed the output)");
    failed++;
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\ne2e: ${failed === 0 ? "passed" : `${failed} failed`}`);
process.exit(failed > 0 ? 1 : 0);
