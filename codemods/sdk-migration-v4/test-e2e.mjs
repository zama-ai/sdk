#!/usr/bin/env node
// End-to-end convergence and idempotency test for the v4 codemod chain.

import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkgDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(pkgDir, "..", "..");

const bin = (name) => join(repoRoot, "node_modules", ".bin", name);
const e2e = join(pkgDir, "tests", "_e2e");

function formatDir(targetDir) {
  execFileSync(bin("oxfmt"), [targetDir], { stdio: ["ignore", "ignore", "inherit"] });
}

function runWorkflow(targetDir) {
  execFileSync(
    bin("codemod"),
    [
      "workflow",
      "run",
      "-w",
      join(pkgDir, "workflow.yaml"),
      "-t",
      targetDir,
      "--no-interactive",
      "--allow-dirty",
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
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

  runWorkflow(tmp);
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
  runWorkflow(tmp);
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
