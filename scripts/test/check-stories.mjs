#!/usr/bin/env node
// Checks that test/STORIES.md and the e2e specs map one to one:
// every e2e test tags at least one known criterion with `@story:<ID>`,
// every criterion marked `covered` has a test, and every tagged criterion is marked `covered`.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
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
        stories: storyTags(options),
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return tests;
}

function storyTags(options) {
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
  return values
    .filter(ts.isStringLiteralLike)
    .map((value) => value.text)
    .filter((value) => value.startsWith("@story:"))
    .map((value) => value.slice("@story:".length));
}

function check(criteria, tests) {
  const errors = [];
  const covered = new Map();
  for (const [id, { status, line }] of criteria) {
    if (!STATUSES.has(status)) {
      errors.push(`test/STORIES.md:${line}: ${id} has unknown status "${status}"`);
    }
  }
  for (const test of tests) {
    const where = `${test.file}:${test.line}`;
    if (test.stories.length === 0) {
      errors.push(`${where}: "${test.title}" has no @story tag`);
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
  const errors = check(criteria, tests);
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
