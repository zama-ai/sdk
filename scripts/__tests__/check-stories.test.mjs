import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { check, parseStories, readLists, root, unlistedSpecs } from "../test/check-stories.mjs";

const covered = (id) => new Map([[id, { status: "covered", line: 1 }]]);

const spec = (title, { file = "a.spec.ts", line = 1, tags = [], statuses = ["passed"] } = {}) => ({
  title,
  file,
  line,
  tags,
  tests: statuses.map((expectedStatus) => ({ expectedStatus })),
});
// A config's list output whose one loaded file, a.spec.ts, holds `specs` and `suites`.
const listing = (specs, { suites = [] } = {}) => ({
  config: "test/playwright/playwright.config.ts",
  list: {
    config: { rootDir: join(root, "test/playwright/tests") },
    suites: [{ file: "a.spec.ts", specs, suites }],
  },
});

describe("readLists", () => {
  test("reads tags merged from describe blocks, with repo-relative files", () => {
    const tests = readLists([
      listing([], { suites: [{ specs: [spec("t", { tags: ["story:S-A-1", "guard:R-X"] })] }] }),
    ]);
    expect(tests).toEqual([
      {
        file: "test/playwright/tests/a.spec.ts",
        where: "test/playwright/tests/a.spec.ts:1",
        title: "t",
        skipped: false,
        stories: ["S-A-1"],
        guards: ["R-X"],
      },
    ]);
  });

  test("marks tests not expected to pass as skipped", () => {
    const tests = readLists([
      listing([
        spec("skip", { line: 1, statuses: ["skipped"] }),
        spec("fail", { line: 2, statuses: ["failed"] }),
      ]),
    ]);
    expect(tests.map((found) => [found.title, found.skipped])).toEqual([
      ["skip", true],
      ["fail", true],
    ]);
  });

  test("keeps one test per spec across projects and configs, running when any project runs it", () => {
    const tests = readLists([
      listing([spec("t", { statuses: ["skipped", "passed"] })]),
      listing([spec("t", { statuses: ["skipped"] })]),
    ]);
    expect(tests).toMatchObject([{ title: "t", skipped: false }]);
  });

  test("files a test registered by a helper module under the spec that loads it", () => {
    const tests = readLists([listing([spec("t", { file: "helpers.ts", line: 4 })])]);
    expect(tests).toMatchObject([
      { file: "test/playwright/tests/a.spec.ts", where: "test/playwright/tests/helpers.ts:4" },
    ]);
  });

  test("keeps a test line registered under two describes as two tests", () => {
    const tests = readLists([
      listing([], {
        suites: [
          { title: "first", specs: [spec("t", { file: "helpers.ts", tags: ["story:S-A-1"] })] },
          { title: "second", specs: [spec("t", { file: "helpers.ts", tags: ["story:S-A-2"] })] },
        ],
      }),
    ]);
    expect(tests.map((found) => found.stories)).toEqual([["S-A-1"], ["S-A-2"]]);
  });
});

describe("unlistedSpecs", () => {
  test("reports a spec file that no config lists", () => {
    const tests = readLists([listing([spec("t")])]);
    expect(
      unlistedSpecs(["test/playwright/tests/a.spec.ts", "test/playwright/tests/b.spec.ts"], tests),
    ).toEqual(["test/playwright/tests/b.spec.ts: no Playwright config runs this spec"]);
  });
});

describe("check", () => {
  const fakeTest = (overrides) => ({
    file: "test/playwright/tests/a.spec.ts",
    where: "a.spec.ts:1",
    title: "t",
    skipped: false,
    stories: [],
    guards: [],
    ...overrides,
  });

  test("a skipped test does not cover a criterion but still needs a tag", () => {
    const errors = check(covered("S-A-1"), new Map(), new Set(), [
      fakeTest({ skipped: true, stories: ["S-A-1"] }),
      fakeTest({ where: "a.spec.ts:2", skipped: true }),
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
    expect(errors).toEqual([
      'test/STORIES.md:1: S-A-1 has unknown status "done"; use covered, gap, not-in-browser',
    ]);
  });
});
