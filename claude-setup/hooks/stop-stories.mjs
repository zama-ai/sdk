#!/usr/bin/env node
// Runs the story check when the checkout has uncommitted changes to e2e tests or the files the check reads.
// Reads `git status`, not an edit marker, so edits made through Bash count too.
// Exit code 2 blocks the stop and hands stderr to Claude.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const CHECKED = [
  "test/playwright/tests",
  ":(glob)examples/*/e2e/**",
  ":(glob)test/playwright/playwright*.config.ts",
  ":(glob)examples/*/playwright*.config.ts",
  "test/playwright/fixtures",
  "test/STORIES.md",
  "test/INVARIANTS.md",
  "scripts/test/guard-mutants.mjs",
  "scripts/test/check-stories.mjs",
  "scripts/examples/examples.mjs",
];

// The check prints "run <command>" when it cannot list the tests without one of these.
const SETUP = ["pnpm examples:install", "pnpm build:sdk"];

function run() {
  const input = JSON.parse(readFileSync(0, "utf8"));
  // Already blocked once this stop: let Claude stop instead of looping.
  if (input.stop_hook_active) {
    return 0;
  }
  const cwd = input.cwd ?? process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
  const root = spawnSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  }).stdout?.trim();
  if (!root || !existsSync(path.join(root, "scripts/test/check-stories.mjs"))) {
    return 0;
  }
  const status = spawnSync(
    "git",
    ["status", "--porcelain", "--untracked-files=all", "--", ...CHECKED],
    { cwd: root, encoding: "utf8" },
  );
  if (status.status !== 0) {
    throw new Error(`git status failed: ${status.stderr.trim()}`);
  }
  if (status.stdout.trim() === "") {
    return 0;
  }

  // Not `pnpm test:stories`: pnpm refuses to run scripts while node_modules is out of date with the lockfile.
  const check = spawnSync(process.execPath, ["scripts/test/check-stories.mjs"], {
    cwd: root,
    encoding: "utf8",
  });
  if (check.error) {
    throw check.error;
  }
  if (check.status === 0) {
    return 0;
  }
  const output = check.stdout + check.stderr;
  const setup = SETUP.filter((command) => output.includes(`run ${command}`));
  const hint =
    setup.length > 0
      ? ` It cannot list the e2e tests: run ${setup.map((command) => `\`${command}\``).join(", then ")} there, then \`pnpm test:stories\`.`
      : "";
  // Tail only: the failures are at the end, and the full output floods Claude's context.
  process.stderr.write(`${root}: pnpm test:stories failed.${hint}\n${output.slice(-8000)}`);
  return 2;
}

let code = 0;
try {
  code = run();
} catch (error) {
  process.stderr.write(`stop-stories hook skipped: ${error.message}\n`);
}
process.exit(code);
