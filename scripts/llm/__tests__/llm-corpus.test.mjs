import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  apiReportGlobs,
  approvedExamples,
  buildCorpusManifest,
  corpusConfig,
  docsSummaryPath,
  excludedExamples,
  forbiddenPaths,
  loadGitbookSource,
  normalizeGitbookMarkdown,
  parseSummary,
  rawGithubBaseUrl,
  rawGithubUrl,
  repoRoot,
} from "../lib/corpus.mjs";
import { ALPHA_PAGE_PATH } from "../../docs/paths.mjs";
import { buildLlmsFull, buildLlmsTxt, cleanGeneratedMarkdown } from "../build-llms.mjs";

const manifest = buildCorpusManifest();

function entriesBySourceType(sourceType) {
  return manifest.entries.filter((entry) => entry.source_type === sourceType);
}

describe("LLM corpus config", () => {
  test("points at existing source roots and keeps approved/excluded examples disjoint", () => {
    expect(rawGithubBaseUrl).toMatch(/^https:\/\/raw\.githubusercontent\.com\/zama-ai\/sdk\//u);
    expect(existsSync(docsSummaryPath)).toBe(true);

    const excluded = new Set(excludedExamples);
    for (const exampleName of approvedExamples) {
      expect(excluded.has(exampleName)).toBe(false);
      expect(existsSync(join(repoRoot, "examples", exampleName))).toBe(true);
    }

    for (const readme of corpusConfig.readmes) {
      expect(existsSync(join(repoRoot, readme.path))).toBe(true);
      expect(readme.title.length).toBeGreaterThan(0);
      expect(readme.description.length).toBeGreaterThan(0);
    }
  });

  test("keeps API reports as fallback-only sources", () => {
    const existingApiReports = apiReportGlobs.filter((sourcePath) =>
      existsSync(join(repoRoot, sourcePath)),
    );
    const apiReportSourcePaths = entriesBySourceType("api-report").map(
      (entry) => entry.source_path,
    );

    expect(apiReportSourcePaths.toSorted((a, b) => a.localeCompare(b))).toEqual(
      existingApiReports.toSorted((a, b) => a.localeCompare(b)),
    );

    for (const entry of entriesBySourceType("api-report")) {
      expect(entry.include_in_llms_txt).toBe(false);
      expect(entry.include_in_llms_full).toBe(false);
    }
  });
});

describe("LLM corpus manifest", () => {
  test("publishes native docs and client READMEs in the discovery index", () => {
    const nativeEntries = entriesBySourceType("official-doc").filter((entry) =>
      entry.source_path.startsWith("docs/gitbook/src/native/"),
    );
    expect(nativeEntries.length).toBeGreaterThan(0);
    const index = buildLlmsTxt(manifest);
    expect(index).toContain("### Go, Rust, and Daemon Reference");
    expect(index).toContain("### Go and Rust Daemon Deployment");
    for (const entry of nativeEntries) {
      const expectedCategory = entry.source_path.includes("/tutorials/")
        ? "tutorials"
        : entry.source_path.includes("/concepts/")
          ? "concepts"
          : entry.source_path.includes("/operations/")
            ? "daemon-operations"
            : entry.source_path.includes("/reference/")
              ? "reference-native"
              : "guides";
      expect(entry.category).toBe(expectedCategory);
      expect(index).toContain(entry.source_url);
      expect(entry.description).toMatch(/Go|Rust/);
    }
    for (const sourcePath of ["clients/go/README.md", "clients/rust/README.md"]) {
      expect(entriesBySourceType("package-readme").map((entry) => entry.source_path)).toContain(
        sourcePath,
      );
      expect(index).toContain(rawGithubUrl(sourcePath));
    }
  });

  test("includes every published docs page from SUMMARY.md, and the alpha changelog if present", () => {
    const expected = parseSummary().map((entry) => entry.sourcePath);
    if (existsSync(join(repoRoot, ALPHA_PAGE_PATH))) {
      expected.push(ALPHA_PAGE_PATH);
    }
    const docsEntries = entriesBySourceType("official-doc");

    expect(new Set(docsEntries.map((entry) => entry.source_path))).toEqual(new Set(expected));
    expect(docsEntries).toHaveLength(expected.length);
    expect(docsEntries.map((entry) => entry.source_path)).toContain(
      "docs/gitbook/src/tutorials/build-with-an-llm.md",
    );
  });

  test("includes approved example docs and excludes explicitly rejected examples", () => {
    const sourcePaths = manifest.entries.map((entry) => entry.source_path);

    for (const exampleName of approvedExamples) {
      for (const fileName of corpusConfig.examples.docFiles) {
        const sourcePath = `examples/${exampleName}/${fileName}`;
        if (existsSync(join(repoRoot, sourcePath))) {
          // oxlint-disable-next-line jest/no-conditional-expect
          expect(sourcePaths).toContain(sourcePath);
        }
      }
    }

    for (const exampleName of excludedExamples) {
      expect(
        sourcePaths.some((sourcePath) => sourcePath.startsWith(`examples/${exampleName}/`)),
      ).toBe(false);
    }
  });

  test("does not include forbidden paths", () => {
    for (const entry of manifest.entries) {
      for (const forbiddenPath of forbiddenPaths) {
        expect(entry.source_path.startsWith(forbiddenPath)).toBe(false);
      }
    }
  });

  test("is deterministic", () => {
    expect(JSON.stringify(buildCorpusManifest())).toBe(JSON.stringify(buildCorpusManifest()));
  });
});

describe("LLM artifact rendering", () => {
  test("renders llms.txt as a raw GitHub URL index", () => {
    const llms = buildLlmsTxt(manifest);

    expect(llms).toContain("# Zama SDK");
    expect(llms).toContain("<!-- DO NOT EDIT: generated by `pnpm llm:build`. -->");
    expect(llms).toContain("> Zama SDK is a suite of TypeScript libraries");
    expect(llms).toContain(`${rawGithubBaseUrl}/docs/gitbook/src/tutorials/build-with-an-llm.md`);
    expect(llms).toContain(`${rawGithubBaseUrl}/examples/react-wagmi/WALKTHROUGH.md`);
    expect(llms).not.toContain("packages/sdk/etc/sdk.api.md");
    expect(llms).not.toContain("examples/react-ledger");
  });

  test("renders llms-full.txt with source metadata and large-context guidance", () => {
    const llmsFull = cleanGeneratedMarkdown(buildLlmsFull(manifest));

    expect(llmsFull).toContain("<!-- DO NOT EDIT: generated by `pnpm llm:build`. -->");
    expect(llmsFull).toContain("> Zama SDK is a suite of TypeScript libraries");
    expect(llmsFull).toContain("large context window");
    expect(llmsFull).toContain("source_path: docs/gitbook/src/guides/configuration.md");
    expect(llmsFull).toContain("source_path: examples/react-wagmi/WALKTHROUGH.md");
    expect(llmsFull).not.toContain("source_path: packages/sdk/etc/sdk.api.md");
    expect(llmsFull).not.toContain("source_path: examples/react-ledger");
    expect(llmsFull).not.toContain("Missing include:");
    expect(llmsFull.split("\n").some((line) => /\s$/u.test(line))).toBe(false);
  });

  test("resolves GitBook include paths in generated markdown", () => {
    const content = normalizeGitbookMarkdown(
      "docs/gitbook/src/reference/react/useConfidentialBalance.md",
      loadGitbookSource("docs/gitbook/src/reference/react/useConfidentialBalance.md"),
    );

    expect(content).not.toContain("Missing include:");
    expect(content).toContain("The last successfully resolved data for the query.");
  });

  test("generated artifacts include and exclude manifest entries consistently", () => {
    const llms = cleanGeneratedMarkdown(buildLlmsTxt(manifest));
    const llmsFull = cleanGeneratedMarkdown(buildLlmsFull(manifest));

    for (const entry of manifest.entries.filter((item) => item.include_in_llms_txt)) {
      expect(llms).toContain(entry.source_url ?? rawGithubUrl(entry.source_path));
    }

    for (const entry of manifest.entries.filter((item) => item.include_in_llms_full)) {
      expect(llmsFull).toContain(`source_path: ${entry.source_path}`);
      expect(llmsFull).toContain(
        `source_url: ${entry.source_url ?? rawGithubUrl(entry.source_path)}`,
      );
    }

    for (const entry of manifest.entries.filter((item) => !item.include_in_llms_txt)) {
      expect(llms).not.toContain(entry.source_url ?? rawGithubUrl(entry.source_path));
    }

    for (const entry of manifest.entries.filter((item) => !item.include_in_llms_full)) {
      expect(llmsFull).not.toContain(`source_path: ${entry.source_path}`);
    }

    for (const exampleName of approvedExamples) {
      expect(llms).toContain(`examples/${exampleName}`);
      expect(llmsFull).toContain(`examples/${exampleName}`);
    }

    for (const forbiddenPath of forbiddenPaths) {
      expect(llms).not.toContain(`source_path: ${forbiddenPath}`);
      expect(llms).not.toContain(`(${forbiddenPath}`);
      expect(llmsFull).not.toContain(`source_path: ${forbiddenPath}`);
      expect(llmsFull).not.toContain(`(${forbiddenPath}`);
    }

    expect(llmsFull).not.toContain("Missing include:");
  });

  test("generated files match renderer output", () => {
    expect(readFileSync(join(repoRoot, "llms.txt"), "utf8")).toBe(
      cleanGeneratedMarkdown(buildLlmsTxt(manifest)),
    );
    expect(readFileSync(join(repoRoot, "llms-full.txt"), "utf8")).toBe(
      cleanGeneratedMarkdown(buildLlmsFull(manifest)),
    );
  });
});
