import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "../setup-claude.mjs");
// The hooks need node on PATH; `claude` stays off it, so setup prints the plugin commands instead of installing.
const bin = mkdtempSync(join(tmpdir(), "setup-claude-bin-"));
symlinkSync(process.execPath, join(bin, "node"));
const env = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_") && key !== "CI"),
  ),
  PATH: `${bin}:/usr/bin:/bin`,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@t",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@t",
};
let repo;

const git = (...args) => execFileSync("git", args, { cwd: repo, env }).toString();
const setup = (...args) =>
  execFileSync(process.execPath, [SCRIPT, ...args], { cwd: repo, env }).toString();
// Runs the installed hook the way git does: from the working tree root.
const hook = (name, ...args) => hookIn(env, name, ...args);
const hookIn = (hookEnv, name, ...args) =>
  execFileSync(join(repo, ".git", "zama-hooks", name), args, {
    cwd: repo,
    env: hookEnv,
  }).toString();
// detached runs it in a new session without a controlling terminal, so /dev/tty can't open.
const firstRun = (extraEnv) =>
  execFileSync(process.execPath, [SCRIPT, "--first-run"], {
    cwd: repo,
    env: { ...env, CI: "", ...extraEnv },
    detached: true,
  }).toString();
const mode = () => {
  try {
    return git("config", "zama.claudeSetup").trim();
  } catch {
    return "";
  }
};
const mark = () => installed(".claude-setup-source")?.trim();
const installed = (rel) => {
  const path = join(repo, ".claude", rel);
  return existsSync(path) ? readFileSync(path, "utf8") : null;
};

function write(files) {
  for (const [rel, content] of Object.entries(files)) {
    const path = join(repo, "claude-setup", rel);
    if (content === null) {
      rmSync(path, { recursive: true });
    } else {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
  }
}

function publish(files) {
  write(files);
  git("add", "-A");
  git("commit", "-qm", "update");
  git("update-ref", "refs/remotes/origin/beta", "HEAD");
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "setup-claude-"));
  git("init", "-q");
  writeFileSync(join(repo, ".gitignore"), ".claude/\nwt/\n");
  // The hooks run origin/beta's copy of the script.
  mkdirSync(join(repo, "scripts"));
  copyFileSync(SCRIPT, join(repo, "scripts", "setup-claude.mjs"));
  publish({ "a.md": "1", "b.md": "1", "c.md": "1" });
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

afterAll(() => {
  rmSync(bin, { recursive: true, force: true });
});

describe("setup-claude", () => {
  it("--sync installs from origin/beta, not the checkout", () => {
    write({ "a.md": "branch" });
    setup("--sync");
    expect(installed("a.md")).toBe("1");
    expect(mark()).toMatch(/^beta [0-9a-f]{40}$/);
    expect(mode()).toBe("sync");
    expect(git("config", "core.hooksPath").trim()).toBe(
      join(realpathSync(repo), ".git", "zama-hooks"),
    );
  });

  it("--sync without origin/beta asks for a fetch", () => {
    git("update-ref", "-d", "refs/remotes/origin/beta");
    expect(() => setup("--sync")).toThrow(/git fetch origin/);
    expect(installed("a.md")).toBe(null);
  });

  it("plain setup installs from the checkout", () => {
    write({ "a.md": "branch" });
    setup();
    expect(installed("a.md")).toBe("branch");
    expect(mark()).toMatch(/^checkout /);
    expect(mode()).toBe("");
  });

  it("a new worktree gets .claude/ installed from origin/beta", () => {
    setup("--hooks");
    write({ "a.md": "branch" });
    git("commit", "-qam", "branch");
    // git sends hook output to stderr.
    const { status, stderr } = spawnSync("git", ["worktree", "add", "-q", "wt"], {
      cwd: repo,
      env,
    });
    expect(status).toBe(0);
    expect(stderr.toString()).toContain("✅ .claude/ synced with origin/beta (3 files changed)");
    expect(readFileSync(join(repo, "wt", ".claude", "a.md"), "utf8")).toBe("1");
  });

  it("the hooks install .claude/ when it does not exist", () => {
    setup("--sync");
    rmSync(join(repo, ".claude"), { recursive: true });
    expect(hook("post-checkout", "a", "b", "1")).toContain("synced with origin/beta");
    expect(installed("a.md")).toBe("1");
  });

  it("the hooks install into an empty .claude/", () => {
    setup("--hooks");
    mkdirSync(join(repo, ".claude"));
    expect(hook("post-checkout", "a", "b", "1")).toContain("synced with origin/beta");
    expect(installed("a.md")).toBe("1");
  });

  it("the hooks install into a .claude/ holding only what Claude Code creates", () => {
    setup("--hooks");
    mkdirSync(join(repo, ".claude", "worktrees"), { recursive: true });
    writeFileSync(join(repo, ".claude", "settings.local.json"), "{}");
    expect(hook("post-checkout", "a", "b", "1")).toContain("synced with origin/beta");
    expect(installed("a.md")).toBe("1");
    expect(installed("settings.local.json")).toBe("{}");
  });

  it("the hooks leave an existing .claude/ without a marker alone", () => {
    setup("--hooks");
    mkdirSync(join(repo, ".claude"));
    writeFileSync(join(repo, ".claude", "notes.md"), "mine");
    expect(hook("post-checkout", "a", "b", "1")).toContain(
      "was not set up by pnpm setup:claude. Run pnpm setup:claude --sync",
    );
    expect(installed("a.md")).toBe(null);
  });

  it("the hooks sync a stale origin/beta install", () => {
    setup("--sync");
    publish({ "a.md": "2", "c.md": null });
    expect(hook("post-merge")).toContain("synced with origin/beta (2 files changed)");
    expect(installed("a.md")).toBe("2");
    expect(installed("c.md")).toBe(null);
  });

  it("the hooks treat a marker without a kind as an origin/beta install", () => {
    setup("--sync");
    writeFileSync(join(repo, ".claude", ".claude-setup-source"), mark().split(" ")[1] + "\n");
    expect(hook("post-merge")).toBe("");
    publish({ "a.md": "2" });
    expect(hook("post-merge")).toContain("synced with origin/beta (1 file changed)");
    expect(mark()).toMatch(/^beta /);
  });

  it("the hooks leave an install from the checkout alone", () => {
    write({ "a.md": "local" });
    setup();
    publish({ "b.md": "2" });
    expect(hook("post-merge")).toContain("Run pnpm setup:claude --sync to switch to origin/beta.");
    expect(installed("a.md")).toBe("local");
  });

  it("the hooks treat a bare worktree marker as an install from the checkout", () => {
    setup("--sync");
    writeFileSync(join(repo, ".claude", ".claude-setup-source"), "worktree\n");
    publish({ "a.md": "2" });
    expect(hook("post-merge")).toContain("installed from this checkout, not synced");
    expect(installed("a.md")).toBe("1");
    expect(mark()).toBe("worktree");
  });

  it("the hooks still sync under the older notify mode", () => {
    setup("--sync");
    git("config", "zama.claudeSetup", "notify");
    publish({ "a.md": "2" });
    expect(hook("post-merge")).toContain("synced with origin/beta");
  });

  it("the hooks ask for a fetch when origin/beta is missing and .claude/ needs installing", () => {
    setup("--hooks");
    git("update-ref", "-d", "refs/remotes/origin/beta");
    expect(hook("post-checkout", "a", "b", "1")).toContain("Run git fetch origin beta");
    expect(installed("a.md")).toBe(null);
  });

  it("the hooks don't ask for a fetch when nothing needs installing", () => {
    write({ "a.md": "local" });
    setup();
    git("update-ref", "-d", "refs/remotes/origin/beta");
    expect(hook("post-merge")).toBe("");
    rmSync(join(repo, ".claude"), { recursive: true });
    mkdirSync(join(repo, ".claude"));
    expect(hook("post-merge")).toBe("");
  });

  it("--hook-sync asks for a fetch only when it would install or sync", () => {
    write({ "a.md": "local" });
    setup();
    git("update-ref", "-d", "refs/remotes/origin/beta");
    expect(setup("--hook-sync")).not.toContain("not fetched");
    rmSync(join(repo, ".claude"), { recursive: true });
    expect(setup("--hook-sync")).toContain("origin/beta is not fetched");
  });

  it("the hooks are quiet when origin/beta has no copy of the script", () => {
    setup("--hooks");
    rmSync(join(repo, "scripts"), { recursive: true });
    publish({});
    expect(hook("post-merge")).toBe("");
    expect(installed("a.md")).toBe(null);
  });

  it("the hooks do nothing in CI", () => {
    setup("--hooks");
    expect(hookIn({ ...env, CI: "1" }, "post-checkout", "a", "b", "1")).toBe("");
    expect(hookIn({ ...env, CI: "1" }, "post-merge")).toBe("");
    expect(installed("a.md")).toBe(null);
  });

  it("post-checkout ignores file checkouts", () => {
    setup("--hooks");
    expect(hook("post-checkout", "a", "b", "0")).toBe("");
    expect(installed("a.md")).toBe(null);
  });

  it("the hooks call out permission changes in settings.json", () => {
    const settings = (allow) => JSON.stringify({ model: "opus", permissions: { allow } });
    setup("--hooks");
    publish({ "settings.json": settings(["a"]) });
    expect(hook("post-merge")).not.toContain("permissions");
    publish({
      "settings.json": JSON.stringify({ model: "sonnet", permissions: { allow: ["a"] } }),
    });
    expect(hook("post-merge")).not.toContain("permissions");
    publish({ "settings.json": settings(["a", "b"]) });
    expect(hook("post-merge")).toContain("permissions changed, review .claude/settings.json");
  });

  it("the hooks print one line and succeed when the sync fails", () => {
    setup("--sync");
    writeFileSync(join(repo, "scripts", "setup-claude.mjs"), "throw new Error('boom');\n");
    publish({ "a.md": "2" });
    expect(hook("post-merge")).toBe(
      "⚠️  Could not sync .claude/ with origin/beta. Run pnpm setup:claude --sync to see why.\n",
    );
    expect(installed("a.md")).toBe("1");
  });

  it("the hooks are quiet when origin/beta's script predates --hook-sync", () => {
    setup("--sync");
    writeFileSync(join(repo, "scripts", "setup-claude.mjs"), "process.exit(2);\n");
    publish({ "a.md": "2" });
    expect(hook("post-merge")).toBe("");
    expect(installed("a.md")).toBe("1");
  });

  it("the hooks are quiet when .claude/ is up to date", () => {
    setup("--sync");
    expect(hook("post-merge")).toBe("");
  });

  it("checking out a branch runs none of its hooks", () => {
    setup("--sync");
    git("checkout", "-qb", "evil");
    mkdirSync(join(repo, ".githooks"));
    writeFileSync(join(repo, ".githooks", "post-checkout"), "#!/bin/sh\ntouch pwned\n", {
      mode: 0o755,
    });
    git("add", "-A");
    git("commit", "-qm", "evil");
    git("checkout", "-q", "-");
    git("checkout", "-q", "evil");
    git("worktree", "add", "-q", "--detach", "wt", "evil");
    expect(existsSync(join(repo, "pwned"))).toBe(false);
    expect(existsSync(join(repo, "wt", "pwned"))).toBe(false);
  });

  it("the hooks warn about committed .claude/ files", () => {
    setup("--hooks");
    expect(hook("post-checkout", "a", "b", "1")).not.toContain("commits files under .claude/");
    mkdirSync(join(repo, ".claude"), { recursive: true });
    writeFileSync(join(repo, ".claude", "settings.json"), "{}");
    git("add", "-f", ".claude/settings.json");
    expect(hook("post-checkout", "a", "b", "1")).toContain("commits files under .claude/");
  });

  it("--sync lists the files it changes and removes files the source dropped", () => {
    setup("--sync");
    publish({ "a.md": "2", "c.md": null });
    const out = setup("--sync");
    expect(out).toContain("updated a.md");
    expect(out).toContain("removed c.md");
    expect(out).not.toContain("b.md");
    expect(installed("c.md")).toBe(null);
  });

  it("--first-run installs the git hooks but doesn't ask in CI", () => {
    firstRun({ CI: "1" });
    expect(git("config", "core.hooksPath").trim()).toBe(
      join(realpathSync(repo), ".git", "zama-hooks"),
    );
    expect(mode()).toBe("");
    expect(installed("a.md")).toBe(null);
  });

  it("--first-run without a terminal asks nothing and installs nothing", () => {
    firstRun();
    expect(mode()).toBe("");
    expect(installed("a.md")).toBe(null);
  });

  it("setup keeps personal settings and replaces the hooks block", () => {
    const template = { model: "opus", hooks: { Stop: [{ hooks: [{ command: "template" }] }] } };
    publish({ "settings.json": JSON.stringify(template) });
    mkdirSync(join(repo, ".claude"), { recursive: true });
    const personal = { theme: "dark", hooks: { Stop: [{ hooks: [{ command: "mine" }] }] } };
    writeFileSync(join(repo, ".claude", "settings.json"), JSON.stringify(personal));
    const out = setup("--sync");
    expect(JSON.parse(installed("settings.json"))).toEqual({ ...template, theme: "dark" });
    expect(out).toContain("Removed a hook that is not in the template: mine");
  });

  it("rejects unknown arguments and installs nothing", () => {
    expect(() => setup("--snyc")).toThrow(/Unknown arguments: --snyc/);
    expect(() => setup("--sync", "--off")).toThrow(/Unknown arguments/);
    expect(installed("a.md")).toBe(null);
    expect(mode()).toBe("");
  });

  it("--sync succeeds when a path changes between a file and a directory", () => {
    publish({ foo: "file" });
    setup("--sync");
    publish({ foo: null, "foo/bar.md": "x" });
    setup("--sync");
    expect(installed("foo/bar.md")).toBe("x");
    write({ foo: null });
    publish({ foo: "file again" });
    setup("--sync");
    expect(installed("foo")).toBe("file again");
  });

  it("--off stops the hooks from installing or syncing", () => {
    setup("--sync");
    setup("--off");
    publish({ "a.md": "2" });
    expect(hook("post-merge")).toBe("");
    expect(installed("a.md")).toBe("1");
    rmSync(join(repo, ".claude"), { recursive: true });
    expect(hook("post-checkout", "a", "b", "1")).toBe("");
    expect(installed("a.md")).toBe(null);
  });
});
