#!/usr/bin/env node
// Installs claude-setup/ into the gitignored .claude/.
//   pnpm setup:claude          copy from this checkout; the git hooks then leave this worktree alone
//   pnpm setup:claude --sync   copy from TRUSTED_REF and let the git hooks keep it in sync
//   (both also install the plugins)
//   pnpm setup:claude --off    stop the git hooks from installing or syncing .claude/ in any worktree
//   --first-run (from `prepare`) installs the git hooks and asks once on the terminal.
//   --hooks (from .husky/) moves installs that still use husky to these git hooks.
//   --hook-sync (from the git hooks) installs or syncs .claude/ from TRUSTED_REF when needed.
// After a branch checkout (including git worktree add) or a merge, the hooks install .claude/ when it does not exist
// and sync it when a TRUSTED_REF install no longer matches; they leave local and hand-made .claude/ alone.
// The checkout and merge hooks live in the git dir, not the working tree, and run only TRUSTED_REF's copy of this
// script, so checking out a branch under review runs none of its code.

import { execFileSync } from "node:child_process";
import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { dirname, join } from "node:path";

const TRUSTED_REF = "origin/beta";
const SOURCE = "claude-setup";
const SCRIPT = "scripts/setup-claude.mjs";
// Unset, "sync" or the older "notify" keep .claude/ in sync; only "off" opts out.
const MODE_KEY = "zama.claudeSetup";
const PLUGINS = [
  ["zama-ai/zama-marketplace", "zama-developer@zama-marketplace"],
  ["zama-ai/skills", "zama-protocol@zama-skills"],
];
const git = (...args) => execFileSync("git", args, { maxBuffer: 64 * 1024 * 1024 });
const ROOT = git("rev-parse", "--show-toplevel").toString().trim();
const TARGET = join(ROOT, ".claude");
// "<kind> <tree>": kind is beta for TRUSTED_REF installs and checkout for local ones. Older installs wrote a bare
// tree, read as beta, or "worktree" for a checkout with uncommitted claude-setup/ changes.
const SOURCE_MARK = ".claude/.claude-setup-source";
const CHECKOUT_NOTE = `Run pnpm setup:claude --sync to switch to ${TRUSTED_REF}.`;
const NOT_FETCHED = `ℹ️  ${TRUSTED_REF} is not fetched, so .claude/ can't be synced. Run git fetch origin beta, or pnpm setup:claude --off to stop this message.`;
// Kept fixed so installed hooks never need rewriting: the decisions live in TRUSTED_REF's script.
// Must exit 0 on every path: a failing post-checkout hook makes git report the checkout as failed.
const TRAMPOLINE = `git ls-files --error-unmatch .claude >/dev/null 2>&1 &&
  echo "⚠️  This branch commits files under .claude/. Review them before you run Claude Code here."
[ -z "$CI" ] && [ "$(git config ${MODE_KEY})" != off ] && command -v node >/dev/null 2>&1 || exit 0
if script=$(git show ${TRUSTED_REF}:${SCRIPT} 2>/dev/null); then
  # Exit 2 is the usage error of an older script without --hook-sync: nothing to sync yet.
  printf '%s\n' "$script" | node --input-type=module - --hook-sync 2>/dev/null
  case $? in 0 | 2) ;; *) echo "⚠️  Could not sync .claude/ with ${TRUSTED_REF}. Run pnpm setup:claude --sync to see why." ;; esac
elif ! git rev-parse -q --verify ${TRUSTED_REF} >/dev/null; then
  [ -e .claude ] || echo "${NOT_FETCHED}"
fi
exit 0
`;
// pre-commit runs the branch's own checks, which committing to a branch already trusts.
const HOOKS = {
  "pre-commit": `#!/bin/sh
[ -x .githooks/pre-commit ] || exit 0
exec .githooks/pre-commit "$@"
`,
  // $3 is 1 for a branch checkout (including git worktree add) and 0 for a file checkout.
  "post-checkout": `#!/bin/sh
[ "$3" = "1" ] || exit 0
${TRAMPOLINE}`,
  "post-merge": `#!/bin/sh
${TRAMPOLINE}`,
};
// The files the last install wrote, so the next one can remove the ones the source dropped.
const MANIFEST = join(TARGET, ".claude-setup.json");

function merge(a, b) {
  if (isObj(a) && isObj(b)) {
    const out = { ...a };
    for (const k of Object.keys(b)) {
      out[k] = k in a ? merge(a[k], b[k]) : b[k];
    }
    return out;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return [...new Set([...a, ...b])];
  }
  return b;
}

function isObj(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function hookCommands(hooks) {
  return Object.values(hooks ?? {}).flatMap((groups) =>
    groups.flatMap((group) => (group.hooks ?? []).map((hook) => hook.command ?? hook.type)),
  );
}

function entries(buffer) {
  return buffer.toString().split("\0").filter(Boolean);
}

function filesAtRef(ref) {
  return entries(git("ls-tree", "-r", "-z", ref, "--", SOURCE)).map((entry) => {
    const [meta, path] = entry.split("\t");
    const [mode, , blob] = meta.split(" ");
    return { path, data: git("cat-file", "blob", blob), mode: mode === "100755" ? 0o755 : 0o644 };
  });
}

function filesInCheckout() {
  return entries(git("ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", SOURCE))
    .filter((path) => existsSync(join(ROOT, path)))
    .map((path) => {
      const full = join(ROOT, path);
      return { path, data: readFileSync(full), mode: statSync(full).mode & 0o777 };
    });
}

function sourceTree(ref) {
  try {
    return git("rev-parse", "-q", "--verify", `${ref}:${SOURCE}`).toString().trim();
  } catch (error) {
    if (error.status !== 1) {
      throw error;
    }
    return null;
  }
}

// Created by Claude Code or macOS, not by hand: a .claude/ holding only these can be installed into.
const UNMANAGED = new Set([".DS_Store", "settings.local.json", "worktrees"]);

function handMade() {
  return existsSync(TARGET) && readdirSync(TARGET).some((name) => !UNMANAGED.has(name));
}

function refExists(ref) {
  try {
    git("rev-parse", "-q", "--verify", ref);
    return true;
  } catch {
    return false;
  }
}

function gitConfig(key) {
  try {
    return git("config", key).toString().trim();
  } catch {
    return "";
  }
}

function readMark() {
  let text;
  try {
    text = readFileSync(join(ROOT, SOURCE_MARK), "utf8").trim();
  } catch {
    return null;
  }
  const [kind, tree] = text.split(" ");
  if (tree !== undefined) {
    return { kind, tree };
  }
  return text === "worktree" ? { kind: "checkout", tree: text } : { kind: "beta", tree: text };
}

function readManifest() {
  try {
    return JSON.parse(readFileSync(MANIFEST, "utf8"));
  } catch {
    return { files: [] };
  }
}

function settingsFor(dst, data) {
  const template = JSON.parse(data.toString());
  const current = existsSync(dst) ? JSON.parse(readFileSync(dst, "utf8")) : {};
  const kept = new Set(hookCommands(template.hooks));
  for (const command of hookCommands(current.hooks).filter((c) => !kept.has(c))) {
    console.log(`  ⚠️  Removed a hook that is not in the template: ${command}`);
    console.log("     Put personal hooks in .claude/settings.local.json to keep them.");
  }
  // Hook entries are objects, so unioning them would keep superseded hooks running.
  const merged = { ...merge(current, template), hooks: template.hooks };
  return {
    data: Buffer.from(JSON.stringify(merged, null, 2) + "\n"),
    permissionsChanged:
      existsSync(dst) &&
      JSON.stringify(current.permissions ?? {}) !== JSON.stringify(merged.permissions ?? {}),
  };
}

function writeIfChanged(dst, data, mode = 0o644) {
  if (existsSync(dst) && readFileSync(dst).equals(data) && (statSync(dst).mode & 0o777) === mode) {
    return false;
  }
  mkdirSync(dirname(dst), { recursive: true });
  writeFileSync(dst, data);
  chmodSync(dst, mode);
  return true;
}

function remove(dst) {
  unlinkSync(dst);
  for (let dir = dirname(dst); dir !== TARGET && readdirSync(dir).length === 0;) {
    rmdirSync(dir);
    dir = dirname(dir);
  }
}

function install({ kind, tree, files }) {
  const items = files.map((file) => ({ ...file, rel: file.path.slice(SOURCE.length + 1) }));
  const written = items.map(({ rel }) => rel);
  const changes = [];
  let permissionsChanged = false;
  // Drop first so a path that changes between file and directory does not collide with the new one.
  for (const dropped of readManifest().files.filter((rel) => !written.includes(rel))) {
    if (existsSync(join(TARGET, dropped))) {
      remove(join(TARGET, dropped));
      changes.push(`removed ${dropped}`);
    }
  }
  for (const { rel, data, mode } of items) {
    const dst = join(TARGET, rel);
    let content = data;
    if (rel === "settings.json") {
      const settings = settingsFor(dst, data);
      content = settings.data;
      permissionsChanged = settings.permissionsChanged;
    }
    if (writeIfChanged(dst, content, mode)) {
      changes.push(`updated ${rel}`);
    }
  }
  mkdirSync(TARGET, { recursive: true });
  writeFileSync(join(ROOT, SOURCE_MARK), `${kind} ${tree}\n`);
  writeFileSync(MANIFEST, JSON.stringify({ files: written }, null, 2) + "\n");
  return { kind, changes, permissionsChanged };
}

function summary({ kind, changes, permissionsChanged }) {
  const source = kind === "beta" ? `synced with ${TRUSTED_REF}` : "installed from this checkout";
  const count = `${changes.length} file${changes.length === 1 ? "" : "s"} changed`;
  const permissions = permissionsChanged
    ? "; permissions changed, review .claude/settings.json"
    : "";
  return `✅ .claude/ ${source} (${count})${permissions}`;
}

function installPlugins() {
  try {
    execFileSync("claude", ["--version"], { stdio: "ignore" });
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
    console.log("⚠️  Claude Code CLI not found. Install it first, then run:");
    for (const [marketplace, plugin] of PLUGINS) {
      console.log(`  claude plugin marketplace add ${marketplace}`);
      console.log(`  claude plugin install ${plugin} --scope project`);
    }
    return;
  }
  for (const [marketplace, plugin] of PLUGINS) {
    try {
      execFileSync("claude", ["plugin", "marketplace", "add", marketplace], { stdio: "inherit" });
      execFileSync("claude", ["plugin", "install", plugin, "--scope", "project"], {
        stdio: "inherit",
      });
    } catch {
      // zama-ai/zama-marketplace is internal, so external contributors can't install from it.
      console.log(`⚠️  Could not install ${plugin}; skills from it won't be available.`);
    }
  }
}

function installHooks() {
  const common = git("rev-parse", "--path-format=absolute", "--git-common-dir").toString().trim();
  const dir = join(common, "zama-hooks");
  for (const [name, body] of Object.entries(HOOKS)) {
    writeIfChanged(join(dir, name), Buffer.from(body), 0o755);
  }
  git("config", "core.hooksPath", dir);
}

function fail(message) {
  console.error(`❌ ${message}`);
  process.exit(1);
}

const trusted = () => ({
  kind: "beta",
  tree:
    sourceTree(TRUSTED_REF) ??
    fail(`${TRUSTED_REF} has no ${SOURCE}/. Run git fetch origin, then retry.`),
  files: filesAtRef(TRUSTED_REF),
});

const checkout = () => ({
  kind: "checkout",
  tree: git("status", "--porcelain", "--", SOURCE).length
    ? "worktree"
    : (sourceTree("HEAD") ?? fail(`HEAD has no ${SOURCE}/.`)),
  files: filesInCheckout(),
});

function setUp(source) {
  // `pnpm install --ignore-scripts` skips `prepare`, which otherwise installs the git hooks.
  installHooks();
  const result = install(source);
  console.log(result.changes.length ? summary(result) : "✅ .claude/ is up to date");
  for (const change of result.changes) {
    console.log(`  ${change}`);
  }
  if (source.kind === "beta") {
    git("config", MODE_KEY, "sync");
    console.log(
      `✅ Git hooks will install .claude/ in new worktrees and keep ${TRUSTED_REF} installs in sync.`,
    );
  } else {
    console.log(`ℹ️  Git hooks will not sync this install. ${CHECKOUT_NOTE}`);
  }
  installPlugins();
}

// Plugins are skipped: the template's settings.json enables them, and installing them goes to the network.
function hookSync() {
  const mark = readMark();
  if (mark?.kind === "checkout") {
    console.log(`ℹ️  .claude/ is installed from this checkout, not synced. ${CHECKOUT_NOTE}`);
    return;
  }
  if (!mark && handMade()) {
    console.log(
      "ℹ️  .claude/ exists but was not set up by pnpm setup:claude. Run pnpm setup:claude --sync to replace it with the synced config, or pnpm setup:claude --off to stop this message.",
    );
    return;
  }
  const tree = sourceTree(TRUSTED_REF);
  if (!tree) {
    // A fetched TRUSTED_REF without claude-setup/ has nothing to sync.
    if (!refExists(TRUSTED_REF)) {
      console.log(NOT_FETCHED);
    }
    return;
  }
  if (mark?.tree === tree) {
    return;
  }
  const result = install({ kind: "beta", tree, files: filesAtRef(TRUSTED_REF) });
  if (result.changes.length) {
    console.log(summary(result));
  }
}

function firstRun() {
  installHooks();
  if (gitConfig(MODE_KEY) || process.env.CI || !sourceTree(TRUSTED_REF)) {
    return;
  }
  let tty;
  try {
    // pnpm doesn't give lifecycle scripts the terminal's stdin, so ask on the terminal directly.
    tty = openSync("/dev/tty", "r+");
  } catch {
    return;
  }
  writeSync(
    tty,
    `\nInstall the Zama Claude Code config into .claude/ and keep it in sync with ${TRUSTED_REF}? [Y/n] `,
  );
  const buffer = Buffer.alloc(64);
  let answer = "";
  try {
    answer = buffer.toString("utf8", 0, readSync(tty, buffer, 0, buffer.length, null));
  } catch {
    // Leaves the mode unset, so the next install asks again.
  }
  closeSync(tty);
  // Only an answered line takes the default. End of input (Ctrl-D) leaves the mode unset: the git hooks still sync,
  // and the next prepare asks again.
  if (!answer.includes("\n")) {
    console.log("");
    return;
  }
  if (!/^(y(es)?)?$/i.test(answer.split("\n")[0].trim())) {
    git("config", MODE_KEY, "off");
    console.log("Skipped. Run pnpm setup:claude --sync any time to install it.");
    return;
  }
  setUp(trusted());
}

const COMMANDS = {
  "": () => setUp(checkout()),
  "--first-run": firstRun,
  "--hook-sync": hookSync,
  "--hooks": installHooks,
  "--off": () => {
    git("config", MODE_KEY, "off");
    console.log("✅ Git hooks will no longer install or sync .claude/.");
  },
  "--sync": () => setUp(trusted()),
};

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && !Object.hasOwn(COMMANDS, args[0]))) {
  console.error(`Unknown arguments: ${args.join(" ")}`);
  console.error("Usage: setup-claude.mjs [--sync | --off | --first-run | --hooks | --hook-sync]");
  process.exit(2);
}
COMMANDS[args[0] ?? ""]();
