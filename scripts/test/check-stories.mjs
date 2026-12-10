#!/usr/bin/env node
// Checks that e2e test tags, test/STORIES.md, test/INVARIANTS.md and the guard-mutants list agree, and that
// every spec file runs under some Playwright config. Tests come from `playwright test --list`, so the SDK must
// be built and the examples installed.
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { listExamples } from "../examples/examples.mjs";

export const root = fileURLToPath(new URL("../..", import.meta.url));
const STATUSES = new Set(["covered", "gap", "not-in-browser"]);
// The per-app nextjs and vite configs are left out: they rerun the main config's specs.
const WORKSPACE_CONFIGS = [
  "playwright.config.ts",
  "playwright.node.config.ts",
  "playwright.live.config.ts",
];

export function parseStories(markdown) {
  const criteria = new Map();
  const errors = [];
  for (const [index, line] of markdown.split("\n").entries()) {
    if (!line.startsWith("- S-")) {
      continue;
    }
    const where = `test/STORIES.md:${index + 1}`;
    const match = /^- (S-[A-Z0-9]+-\d+) \[([a-z-]+)\]:/.exec(line);
    if (!match) {
      errors.push(`${where}: criterion line does not read "- S-<AREA>-<n> [<status>]: ..."`);
    } else if (criteria.has(match[1])) {
      errors.push(
        `${where}: ${match[1]} is already defined on line ${criteria.get(match[1]).line}`,
      );
    } else {
      if (!STATUSES.has(match[2])) {
        errors.push(
          `${where}: ${match[1]} has unknown status "${match[2]}"; use ${[...STATUSES].join(", ")}`,
        );
      }
      criteria.set(match[1], { status: match[2], line: index + 1 });
    }
  }
  return { criteria, errors };
}

function parseInvariants(markdown) {
  const rows = new Map();
  for (const [index, line] of markdown.split("\n").entries()) {
    const cells = line.split("|").map((cell) => cell.trim());
    if (cells.length === 6 && /^[IR]-[A-Z0-9-]+$/.test(cells[1])) {
      const [, id, , mutant, test] = cells;
      const e2e = /^`([^`]+\.spec\.ts)` "(.+)"$/.exec(test);
      rows.set(id, {
        line: index + 1,
        mutant,
        e2e: e2e ? { file: e2e[1], title: e2e[2] } : undefined,
        unitFiles: e2e ? [] : [...test.matchAll(/`([^`]*\/[^`]+\.test\.tsx?)`/g)].map((m) => m[1]),
      });
    }
  }
  return rows;
}

function mutantGuards(source) {
  return new Set([...source.matchAll(/guard: "([A-Z0-9-]+)"/g)].map((m) => m[1]));
}

// One test per spec across all `--list --reporter=json` outputs, running when any project expects it to pass.
// `file` is the spec file Playwright loaded; `where` is the `test()` call, which a helper module may hold.
// A helper can register the same `test()` line under several describes, so the key includes the describe titles.
export function readLists(listings) {
  const tests = new Map();
  const visit = (suite, rootDir, file, titles) => {
    for (const spec of suite.specs ?? []) {
      const where = `${relative(root, join(rootDir, spec.file))}:${spec.line}`;
      const key = JSON.stringify([file, where, ...titles, spec.title]);
      const skipped = spec.tests.every((test) => test.expectedStatus !== "passed");
      const tags = (prefix) =>
        spec.tags.filter((tag) => tag.startsWith(prefix)).map((tag) => tag.slice(prefix.length));
      if (tests.has(key)) {
        tests.get(key).skipped &&= skipped;
      } else {
        tests.set(key, {
          file,
          where,
          title: spec.title,
          skipped,
          stories: tags("story:"),
          guards: tags("guard:"),
        });
      }
    }
    for (const child of suite.suites ?? []) {
      visit(child, rootDir, file, [...titles, child.title]);
    }
  };
  for (const { list } of listings) {
    for (const suite of list.suites) {
      visit(suite, list.config.rootDir, relative(root, join(list.config.rootDir, suite.file)), []);
    }
  }
  return [...tests.values()];
}

export function unlistedSpecs(specFiles, tests) {
  const listed = new Set(tests.map((test) => test.file));
  return specFiles
    .filter((file) => !listed.has(file))
    .map((file) => `${file}: no Playwright config runs this spec`);
}

export function check(criteria, invariants, guarded, tests) {
  const errors = [];
  const covered = new Map();
  const guardTests = new Map();
  for (const test of tests) {
    const { where } = test;
    if (test.stories.length + test.guards.length === 0) {
      errors.push(`${where}: "${test.title}" has no @story or @guard tag`);
    }
    for (const id of test.guards) {
      const row = invariants.get(id);
      if (!row) {
        errors.push(
          `${where}: @guard:${id} has no row in test/INVARIANTS.md. Add the row or fix the tag.`,
        );
      } else if (!row.e2e) {
        errors.push(
          `${where}: tagged @guard:${id}, but test/INVARIANTS.md:${row.line} names a unit test, not an e2e test. Remove the tag, or name this test in the row.`,
        );
      } else if (row.e2e.file !== basename(test.file) || row.e2e.title !== test.title) {
        errors.push(
          `${where}: tagged @guard:${id}, but test/INVARIANTS.md:${row.line} names "${row.e2e.title}" in ${row.e2e.file}. Move the tag to that test, or name this test in the row.`,
        );
      } else {
        guardTests.set(id, [...(guardTests.get(id) ?? []), test]);
      }
    }
    for (const id of test.stories) {
      if (!criteria.has(id)) {
        errors.push(
          `${where}: @story:${id} is not a criterion in test/STORIES.md. Add the criterion or fix the tag.`,
        );
      } else if (!test.skipped) {
        covered.set(id, [...(covered.get(id) ?? []), where]);
      }
    }
  }
  for (const [id, { status, line }] of criteria) {
    if (status === "covered" && !covered.has(id)) {
      errors.push(`test/STORIES.md:${line}: ${id} is marked covered but no running test tags it`);
    }
    if (status !== "covered" && covered.has(id)) {
      errors.push(
        `test/STORIES.md:${line}: ${id} is tagged by ${covered.get(id)[0]}; mark it covered`,
      );
    }
  }
  for (const [id, row] of invariants) {
    const where = `test/INVARIANTS.md:${row.line}`;
    if (row.e2e) {
      const tagged = guardTests.get(id) ?? [];
      if (tagged.length === 0) {
        errors.push(`${where}: ${id} names "${row.e2e.title}", which has no @guard:${id} tag`);
      } else if (tagged.every((test) => test.skipped)) {
        errors.push(`${where}: ${id} names "${row.e2e.title}", which is skipped`);
      }
    } else if (row.unitFiles.length === 0) {
      errors.push(`${where}: ${id} names no e2e test and no unit test file`);
    }
    for (const file of row.unitFiles) {
      if (!existsSync(join(root, file))) {
        errors.push(`${where}: ${id} names ${file}, which does not exist`);
      }
    }
    const expected = guarded.has(id) ? "yes" : "no";
    if (row.mutant !== expected) {
      errors.push(
        `${where}: ${id} Mutant column says "${row.mutant}"; guard-mutants.mjs says "${expected}"`,
      );
    }
  }
  for (const id of guarded) {
    if (!invariants.has(id)) {
      errors.push(`scripts/test/guard-mutants.mjs: guard ${id} has no row in test/INVARIANTS.md`);
    }
  }
  return errors;
}

function loadError(config, error) {
  const at = error.location
    ? `${relative(root, error.location.file)}:${error.location.line}: `
    : "";
  return `${config}: ${at}${error.message}`;
}

// Runs each config with the @playwright/test its directory installs: a second copy refuses to register tests.
// The JSON goes to a file because anything a config or spec logs while loading also lands on stdout.
function listConfig(config) {
  const dir = dirname(config);
  // The example apps install their own dependencies and the SDK from npm.
  const example = dir.startsWith("examples/");
  const cli = join(root, dir, "node_modules/@playwright/test/cli.js");
  if (!existsSync(cli)) {
    const install = example ? "pnpm examples:install" : "pnpm install";
    return Promise.resolve({ config, errors: [`${dir} is not installed: run ${install}`] });
  }
  const outDir = mkdtempSync(join(tmpdir(), "check-stories-"));
  const output = join(outDir, "list.json");
  const args = [cli, "test", "--list", "--reporter=json", "--config", basename(config)];
  const options = {
    cwd: join(root, dir),
    env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: output },
  };
  return new Promise((resolve) => {
    execFile(process.execPath, args, options, (failure, stdout, stderr) => {
      try {
        const list = JSON.parse(readFileSync(output, "utf8"));
        resolve({ config, list, errors: list.errors.map((error) => loadError(config, error)) });
      } catch {
        const detail = stderr || failure?.message || stdout.slice(0, 500);
        const hint = example ? "" : " (is the SDK built? run pnpm build:sdk)";
        resolve({ config, errors: [`${config}: playwright test --list failed${hint}\n${detail}`] });
      } finally {
        rmSync(outDir, { recursive: true, force: true });
      }
    });
  });
}

// Playwright's default testMatch.
const SPEC_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;

function specFiles(dirs) {
  return dirs
    .filter((dir) => existsSync(join(root, dir)))
    .flatMap((dir) =>
      readdirSync(join(root, dir), { recursive: true })
        .filter((name) => SPEC_FILE.test(name))
        .map((name) => join(dir, name)),
    );
}

async function main() {
  const exampleDirs = listExamples()
    .filter((example) => example.e2e)
    .map((example) => `examples/${example.name}`);
  const configs = [
    ...WORKSPACE_CONFIGS.map((config) => `test/playwright/${config}`),
    ...exampleDirs.map((dir) => `${dir}/playwright.config.ts`),
  ];
  const results = await Promise.all(configs.map(listConfig));
  const listErrors = results.flatMap((result) => result.errors);
  // Without every config's tests, coverage and missing-tag reports would be wrong.
  if (listErrors.length > 0) {
    console.error(listErrors.join("\n"));
    process.exit(1);
  }
  const tests = readLists(results);
  const stories = parseStories(readFileSync(join(root, "test/STORIES.md"), "utf8"));
  const invariants = parseInvariants(readFileSync(join(root, "test/INVARIANTS.md"), "utf8"));
  const guarded = mutantGuards(readFileSync(join(root, "scripts/test/guard-mutants.mjs"), "utf8"));
  const specDirs = ["test/playwright/tests", ...exampleDirs.map((dir) => `${dir}/e2e`)];
  const errors = [
    ...stories.errors,
    ...unlistedSpecs(specFiles(specDirs), tests),
    ...check(stories.criteria, invariants, guarded, tests),
  ];
  const counts = {};
  for (const { status } of stories.criteria.values()) {
    counts[status] = (counts[status] ?? 0) + 1;
  }
  const statusCounts = Object.entries(counts)
    .map(([status, count]) => `${count} ${status}`)
    .join(", ");
  console.log(
    `${tests.length} e2e tests from ${configs.length} Playwright configs, ${stories.criteria.size} criteria: ${statusCounts}`,
  );
  for (const error of errors) {
    console.error(error);
  }
  if (errors.length > 0) {
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
