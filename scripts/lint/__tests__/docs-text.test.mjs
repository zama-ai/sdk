import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const tracked = (...patterns) =>
  execFileSync("git", ["ls-files", "--", ...patterns], { cwd: root, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
const read = (path) => readFileSync(resolve(root, path), "utf8");
const linesMatching = (paths, pattern) =>
  paths.flatMap((path) =>
    read(path)
      .split("\n")
      .flatMap((line, index) =>
        pattern.test(line) ? [`${path}:${index + 1}: ${line.trim()}`] : [],
      ),
  );

const pages = tracked(":(glob)docs/gitbook/src/**/*.md");

describe("docs/gitbook/src", () => {
  it("mentions no internal tool", () => {
    expect(linesMatching(pages, /\b(?:slack\.com|linear\.app|notion\.so)\b/)).toEqual([]);
  });

  // Write the stage gate ("once deployed to testnet"), which stays true when the schedule moves.
  it("names no calendar quarter outside the changelog", () => {
    const guides = pages.filter((path) => !path.startsWith("docs/gitbook/src/changelog/"));
    expect(linesMatching(guides, /\bQ[1-4] 20\d\d\b/)).toEqual([]);
  });
});

describe("pinned release version", () => {
  const PIN = /^export ZAMA_SDK_VERSION=\d|zama_sdk@=\d|sdk\/clients\/go(?:\/v\d+)?@v\d/m;
  const lockstep = read("scripts/release/prepare-lockstep.mjs");
  const pinning = tracked("*.md").filter(
    (path) => !path.endsWith("CHANGELOG.md") && PIN.test(read(path)),
  );

  // prepare-lockstep.mjs rewrites the version only in the files it lists.
  it.each(pinning)("%s is rewritten by prepare-lockstep.mjs", (path) => {
    expect(lockstep).toContain(`"${path}"`);
  });
});
