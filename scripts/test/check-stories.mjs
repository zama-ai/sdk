#!/usr/bin/env node
// Checks that every e2e test says why it exists, and that test/STORIES.md and test/INVARIANTS.md match the tags.
// A test carries at least one tag: `@story:<ID>` (a criterion in STORIES.md), `@guard:<ID>` (a row in INVARIANTS.md)
// or `@regression:#<PR>` (the pull request that fixed the bug it pins).
// Every criterion marked `covered` has a test, and every tagged criterion is marked `covered`.
// Every INVARIANTS.md row that names an e2e test is tagged by that test, a row that names a unit test names a file that exists,
// and the Mutant column matches the guards in scripts/test/guard-mutants.mjs.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import ts from "typescript";

const root = new URL("../..", import.meta.url).pathname;
const SPEC_DIRS = ["test/playwright/tests", ...exampleE2eDirs()];
const STATUSES = new Set(["covered", "gap", "not-in-browser"]);

function exampleE2eDirs() {
  return readdirSync(join(root, "examples"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `examples/${entry.name}/e2e`)
    .filter((dir) => {
      try {
        return readdirSync(join(root, dir)).length > 0;
      } catch {
        return false;
      }
    });
}

function parseStories(markdown) {
  const criteria = new Map();
  for (const [index, line] of markdown.split("\n").entries()) {
    const match = /^- (S-[A-Z0-9]+-\d+) \[([a-z-]+)\]:/.exec(line);
    if (match) {
      criteria.set(match[1], { status: match[2], line: index + 1 });
    }
  }
  return criteria;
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

const TEST_CALLEES = new Set(["test", "test.only", "test.skip", "test.fixme"]);

function findTests(source, file) {
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const tests = [];
  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      TEST_CALLEES.has(node.expression.getText(sourceFile)) &&
      node.arguments.length >= 2 &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      const options = node.arguments.length >= 3 ? node.arguments[1] : undefined;
      tests.push({
        file,
        line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
        title: node.arguments[0].text,
        ...justificationTags(options),
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return tests;
}

function justificationTags(options) {
  const tags = tagValues(options);
  const withPrefix = (prefix) =>
    tags.filter((value) => value.startsWith(prefix)).map((value) => value.slice(prefix.length));
  return {
    stories: withPrefix("@story:"),
    guards: withPrefix("@guard:"),
    regressions: withPrefix("@regression:"),
  };
}

function tagValues(options) {
  if (!options || !ts.isObjectLiteralExpression(options)) {
    return [];
  }
  const tag = options.properties.find(
    (property) => ts.isPropertyAssignment(property) && property.name.getText() === "tag",
  );
  if (!tag) {
    return [];
  }
  const values = ts.isArrayLiteralExpression(tag.initializer)
    ? tag.initializer.elements
    : [tag.initializer];
  return values.filter(ts.isStringLiteralLike).map((value) => value.text);
}

function check(criteria, invariants, guarded, tests) {
  const errors = [];
  const covered = new Map();
  for (const [id, { status, line }] of criteria) {
    if (!STATUSES.has(status)) {
      errors.push(`test/STORIES.md:${line}: ${id} has unknown status "${status}"`);
    }
  }
  for (const test of tests) {
    const where = `${test.file}:${test.line}`;
    if (test.stories.length + test.guards.length + test.regressions.length === 0) {
      errors.push(`${where}: "${test.title}" has no @story, @guard or @regression tag`);
    }
    for (const id of test.guards) {
      const row = invariants.get(id);
      if (!row) {
        errors.push(`${where}: unknown guard ${id}`);
      } else if (row.e2e?.file !== basename(test.file) || row.e2e?.title !== test.title) {
        errors.push(
          `${where}: tagged @guard:${id}, but test/INVARIANTS.md:${row.line} names another test`,
        );
      }
    }
    for (const pr of test.regressions) {
      if (!/^#\d+$/.test(pr)) {
        errors.push(`${where}: @regression:${pr} must name a pull request as #<number>`);
      }
    }
    for (const id of test.stories) {
      if (!criteria.has(id)) {
        errors.push(`${where}: unknown story ${id}`);
      } else {
        covered.set(id, [...(covered.get(id) ?? []), where]);
      }
    }
  }
  for (const [id, { status, line }] of criteria) {
    if (status === "covered" && !covered.has(id)) {
      errors.push(`test/STORIES.md:${line}: ${id} is marked covered but no test tags it`);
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
      const tagged = tests.some(
        (test) =>
          test.guards.includes(id) &&
          basename(test.file) === row.e2e.file &&
          test.title === row.e2e.title,
      );
      if (!tagged) {
        errors.push(`${where}: ${id} names "${row.e2e.title}", which has no @guard:${id} tag`);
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

function main() {
  const criteria = parseStories(readFileSync(join(root, "test/STORIES.md"), "utf8"));
  const tests = SPEC_DIRS.flatMap((dir) =>
    readdirSync(join(root, dir), { recursive: true })
      .filter((name) => name.endsWith(".spec.ts"))
      .flatMap((name) => {
        const path = join(root, dir, name);
        return findTests(readFileSync(path, "utf8"), relative(root, path));
      }),
  );
  const invariants = parseInvariants(readFileSync(join(root, "test/INVARIANTS.md"), "utf8"));
  const guarded = mutantGuards(readFileSync(join(root, "scripts/test/guard-mutants.mjs"), "utf8"));
  const errors = check(criteria, invariants, guarded, tests);
  const counts = {};
  for (const { status } of criteria.values()) {
    counts[status] = (counts[status] ?? 0) + 1;
  }
  console.log(
    `${tests.length} e2e tests, ${criteria.size} criteria: ${Object.entries(counts)
      .map(([status, count]) => `${count} ${status}`)
      .join(", ")}`,
  );
  for (const error of errors) {
    console.error(error);
  }
  if (errors.length > 0) {
    process.exit(1);
  }
}

main();
