import { describe, expect, test } from "vitest";
import { check, findTests, findTestsInFiles, parseStories } from "../test/check-stories.mjs";

const covered = (id) => new Map([[id, { status: "covered", line: 1 }]]);

describe("findTests", () => {
  test("finds a test whose title is a template literal and quotes its source", () => {
    const tests = findTests(
      `import { test } from "@playwright/test";
for (const id of ["a"]) {
  test(\`rejects \${id}\`, () => {});
}`,
      "loop.spec.ts",
    );
    expect(tests).toMatchObject([{ title: "`rejects ${id}`", line: 3, stories: [], guards: [] }]);
  });

  test("finds tests through an aliased fixtures export and a local extend", () => {
    const tests = findTests(
      `import { worldTest } from "../fixtures/world";
import { test as base } from "@playwright/test";
const custom = base.extend({});
worldTest("one", () => {});
custom.only("two", () => {});
custom.fail("three", () => {});`,
      "alias.spec.ts",
    );
    expect(tests.map((found) => found.title)).toEqual(["one", "two", "three"]);
  });

  test("ignores describe, step, hooks, conditional skips and unrelated calls", () => {
    const tests = findTests(
      `import { test } from "@playwright/test";
import { other } from "./helpers";
test.describe("group", () => {
  test.beforeEach(async () => {});
  test.skip(true, "reason");
  other("not a test", () => {});
  test("real", async () => {
    await test.step("step", async () => {});
  });
});`,
      "shape.spec.ts",
    );
    expect(tests.map((found) => found.title)).toEqual(["real"]);
  });

  test("marks test.skip, test.fixme and test.fail tests as skipped", () => {
    const tests = findTests(
      `import { test } from "@playwright/test";
test("runs", () => {});
test.skip("skipped", () => {});
test.fixme("fixme", () => {});
test.fail("fail", () => {});`,
      "skip.spec.ts",
    );
    expect(tests.map((found) => [found.title, found.skipped])).toEqual([
      ["runs", false],
      ["skipped", true],
      ["fixme", true],
      ["fail", true],
    ]);
  });

  test("applies tags and skips from nested describes to the tests inside", () => {
    const tests = findTests(
      `import { test } from "@playwright/test";
test.describe("outer", { tag: "@story:S-A-1" }, () => {
  test.describe.skip("inner", { tag: ["@guard:R-X"] }, () => {
    test("leaf", { tag: ["@story:S-A-2"] }, () => {});
  });
});`,
      "nested.spec.ts",
    );
    expect(tests).toMatchObject([
      { title: "leaf", skipped: true, stories: ["S-A-1", "S-A-2"], guards: ["R-X"] },
    ]);
  });
});

describe("findTestsInFiles", () => {
  test("reports a spec file in which no test is found", () => {
    const { tests, errors } = findTestsInFiles([
      {
        file: "found.spec.ts",
        source: 'import { test } from "@playwright/test";\ntest("t", () => {});',
      },
      { file: "unread.spec.ts", source: 'import { it } from "vitest";\nit("t", () => {});' },
    ]);
    expect(tests.map((found) => found.file)).toEqual(["found.spec.ts"]);
    expect(errors).toEqual([
      "unread.spec.ts: no tests found; the story check cannot read how this file defines its tests",
    ]);
  });
});

describe("check", () => {
  const fakeTest = (overrides) => ({
    file: "a.spec.ts",
    line: 1,
    title: "t",
    skipped: false,
    stories: [],
    guards: [],
    ...overrides,
  });

  test("a skipped test does not cover a criterion but still needs a tag", () => {
    const errors = check(covered("S-A-1"), new Map(), new Set(), [
      fakeTest({ skipped: true, stories: ["S-A-1"] }),
      fakeTest({ line: 2, skipped: true }),
    ]);
    expect(errors).toEqual([
      'a.spec.ts:2: "t" has no @story or @guard tag',
      "test/STORIES.md:1: S-A-1 is marked covered but no running test tags it",
    ]);
  });

  test("a skipped test does not satisfy the guard row that names it", () => {
    const invariants = new Map([
      ["R-X", { line: 7, mutant: "no", e2e: { file: "a.spec.ts", title: "t" }, unitFiles: [] }],
    ]);
    expect(
      check(new Map(), invariants, new Set(), [fakeTest({ skipped: true, guards: ["R-X"] })]),
    ).toEqual(['test/INVARIANTS.md:7: R-X names "t", which is skipped']);
  });

  test("a guard tag on a test the row does not name says which test the row names", () => {
    const invariants = new Map([
      ["R-X", { line: 7, mutant: "no", e2e: { file: "b.spec.ts", title: "other" }, unitFiles: [] }],
    ]);
    expect(check(new Map(), invariants, new Set(), [fakeTest({ guards: ["R-X"] })])).toEqual([
      'a.spec.ts:1: tagged @guard:R-X, but test/INVARIANTS.md:7 names "other" in b.spec.ts. Move the tag to that test, or name this test in the row.',
      'test/INVARIANTS.md:7: R-X names "other", which has no @guard:R-X tag',
    ]);
  });

  test("a guard tag whose row names only unit tests asks to remove the tag", () => {
    const invariants = new Map([
      [
        "R-X",
        { line: 7, mutant: "no", e2e: undefined, unitFiles: ["scripts/test/check-stories.mjs"] },
      ],
    ]);
    expect(check(new Map(), invariants, new Set(), [fakeTest({ guards: ["R-X"] })])).toEqual([
      "a.spec.ts:1: tagged @guard:R-X, but test/INVARIANTS.md:7 names a unit test, not an e2e test. Remove the tag, or name this test in the row.",
    ]);
  });

  test("a test.fail test does not cover a criterion or satisfy a guard row", () => {
    const tests = findTests(
      `import { test } from "@playwright/test";
test.fail("t", { tag: ["@story:S-A-1", "@guard:R-X"] }, () => {});`,
      "a.spec.ts",
    );
    const invariants = new Map([
      ["R-X", { line: 7, mutant: "no", e2e: { file: "a.spec.ts", title: "t" }, unitFiles: [] }],
    ]);
    expect(check(covered("S-A-1"), invariants, new Set(), tests)).toEqual([
      "test/STORIES.md:1: S-A-1 is marked covered but no running test tags it",
      'test/INVARIANTS.md:7: R-X names "t", which is skipped',
    ]);
  });

  test("a running test covers its criterion", () => {
    expect(
      check(covered("S-A-1"), new Map(), new Set(), [fakeTest({ stories: ["S-A-1"] })]),
    ).toEqual([]);
  });
});

describe("parseStories", () => {
  test("reports criterion lines that do not parse and duplicate IDs", () => {
    const { criteria, errors } = parseStories(
      [
        "- S-A-1 [covered]: fine",
        "- S-A-2 covered: missing brackets",
        "- S-A-1 [gap]: duplicate",
        "- not a criterion",
      ].join("\n"),
    );
    expect([...criteria.keys()]).toEqual(["S-A-1"]);
    expect(errors).toEqual([
      'test/STORIES.md:2: criterion line does not read "- S-<AREA>-<n> [<status>]: ..."',
      "test/STORIES.md:3: S-A-1 is already defined on line 1",
    ]);
  });

  test("reports an unknown status", () => {
    const { errors } = parseStories("- S-A-1 [done]: unknown status");
    expect(errors).toEqual(['test/STORIES.md:1: S-A-1 has unknown status "done"']);
  });
});
