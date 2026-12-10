#!/usr/bin/env node
// Checks that every e2e test says why it exists, and that test/STORIES.md and test/INVARIANTS.md agree with the tags.
// Every test, skipped or not, carries `@story:<ID>` or `@guard:<ID>`, on itself or on an enclosing describe.
// A criterion is marked `covered` exactly when a test that is not skipped tags it; every `- S-` line parses, with a unique ID.
// An INVARIANTS.md row names either one e2e test, which carries its `@guard:<ID>` tag, or unit test files that exist,
// and its Mutant column says whether scripts/test/guard-mutants.mjs mutates that guard.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const root = new URL("../..", import.meta.url).pathname;
const STATUSES = new Set(["covered", "gap", "not-in-browser"]);
const TEST_MODIFIERS = new Set(["only", "skip", "fixme", "fail"]);
const DESCRIBE_MODIFIERS = new Set(["only", "skip", "fixme", "serial", "parallel"]);
// A test under one of these never covers a story or guard: it is skipped or expected to fail.
const SKIPPING_MODIFIERS = new Set(["skip", "fixme", "fail"]);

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
        errors.push(`${where}: ${match[1]} has unknown status "${match[2]}"`);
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

// Local names bound to a Playwright test function: `test` or `<name>Test` imported from Playwright or a
// relative module under any alias, and constants built from one of those with `.extend(...)`.
function testBindings(sourceFile) {
  const names = new Set();
  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement)) {
      const from = statement.moduleSpecifier.text;
      const bindings = statement.importClause?.namedBindings;
      if (
        (from === "@playwright/test" || from.startsWith(".")) &&
        !statement.importClause.isTypeOnly &&
        bindings &&
        ts.isNamedImports(bindings)
      ) {
        for (const element of bindings.elements) {
          if (
            !element.isTypeOnly &&
            /^(test|\w+Test)$/.test((element.propertyName ?? element.name).text)
          ) {
            names.add(element.name.text);
          }
        }
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const { name, initializer } of statement.declarationList.declarations) {
        if (
          ts.isIdentifier(name) &&
          initializer &&
          ts.isCallExpression(initializer) &&
          ts.isPropertyAccessExpression(initializer.expression) &&
          initializer.expression.name.text === "extend" &&
          ts.isIdentifier(initializer.expression.expression) &&
          names.has(initializer.expression.expression.text)
        ) {
          names.add(name.text);
        }
      }
    }
  }
  return names;
}

// Returns `{ kind: "test" | "describe", modifier }` for a call that registers a test or a describe block.
function classifyCall(node, bindings) {
  const last = node.arguments.at(-1);
  if (node.arguments.length < 2 || !(ts.isArrowFunction(last) || ts.isFunctionExpression(last))) {
    return undefined;
  }
  const callee = node.expression;
  if (ts.isIdentifier(callee)) {
    return bindings.has(callee.text) ? { kind: "test" } : undefined;
  }
  if (!ts.isPropertyAccessExpression(callee)) {
    return undefined;
  }
  const modifier = callee.name.text;
  const target = callee.expression;
  if (ts.isIdentifier(target) && bindings.has(target.text)) {
    if (TEST_MODIFIERS.has(modifier)) {
      return { kind: "test", modifier };
    }
    return modifier === "describe" ? { kind: "describe" } : undefined;
  }
  if (
    ts.isPropertyAccessExpression(target) &&
    target.name.text === "describe" &&
    ts.isIdentifier(target.expression) &&
    bindings.has(target.expression.text) &&
    DESCRIBE_MODIFIERS.has(modifier)
  ) {
    return { kind: "describe", modifier };
  }
  return undefined;
}

export function findTests(source, file) {
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const bindings = testBindings(sourceFile);
  const tests = [];
  const visit = (node, scope) => {
    const call = ts.isCallExpression(node) ? classifyCall(node, bindings) : undefined;
    if (call) {
      const options = node.arguments.length >= 3 ? node.arguments[1] : undefined;
      const tags = [...scope.tags, ...tagValues(options)];
      const skipped = scope.skipped || SKIPPING_MODIFIERS.has(call.modifier);
      if (call.kind === "describe") {
        ts.forEachChild(node, (child) => visit(child, { tags, skipped }));
        return;
      }
      const title = node.arguments[0];
      tests.push({
        file,
        line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
        title: ts.isStringLiteralLike(title) ? title.text : title.getText(sourceFile),
        skipped,
        stories: withPrefix(tags, "@story:"),
        guards: withPrefix(tags, "@guard:"),
      });
    }
    ts.forEachChild(node, (child) => visit(child, scope));
  };
  visit(sourceFile, { tags: [], skipped: false });
  return tests;
}

function withPrefix(tags, prefix) {
  return tags
    .filter((value) => value.startsWith(prefix))
    .map((value) => value.slice(prefix.length));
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

export function findTestsInFiles(files) {
  const tests = [];
  const errors = [];
  for (const { file, source } of files) {
    const found = findTests(source, file);
    if (found.length === 0) {
      errors.push(
        `${file}: no tests found; the story check cannot read how this file defines its tests`,
      );
    }
    tests.push(...found);
  }
  return { tests, errors };
}

export function check(criteria, invariants, guarded, tests) {
  const errors = [];
  const covered = new Map();
  const guardTests = new Map();
  for (const test of tests) {
    const where = `${test.file}:${test.line}`;
    if (test.stories.length + test.guards.length === 0) {
      errors.push(`${where}: "${test.title}" has no @story or @guard tag`);
    }
    for (const id of test.guards) {
      const row = invariants.get(id);
      if (!row) {
        errors.push(`${where}: unknown guard ${id}`);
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
        errors.push(`${where}: unknown story ${id}`);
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

function main() {
  const stories = parseStories(readFileSync(join(root, "test/STORIES.md"), "utf8"));
  const found = findTestsInFiles(
    ["test/playwright/tests", ...exampleE2eDirs()].flatMap((dir) =>
      readdirSync(join(root, dir), { recursive: true })
        .filter((name) => name.endsWith(".spec.ts"))
        .map((name) => {
          const path = join(root, dir, name);
          return { file: relative(root, path), source: readFileSync(path, "utf8") };
        }),
    ),
  );
  const tests = found.tests;
  const invariants = parseInvariants(readFileSync(join(root, "test/INVARIANTS.md"), "utf8"));
  const guarded = mutantGuards(readFileSync(join(root, "scripts/test/guard-mutants.mjs"), "utf8"));
  const errors = [
    ...stories.errors,
    ...found.errors,
    ...check(stories.criteria, invariants, guarded, tests),
  ];
  const counts = {};
  for (const { status } of stories.criteria.values()) {
    counts[status] = (counts[status] ?? 0) + 1;
  }
  console.log(
    `${tests.length} e2e tests, ${stories.criteria.size} criteria: ${Object.entries(counts)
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
