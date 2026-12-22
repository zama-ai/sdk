import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BETA_EMPTY_PLACEHOLDER,
  BETA_PAGE_PATH,
  RAW_START,
  stripFrontmatter,
  stripPageTitle,
} from "./changelog.mjs";
import { headings } from "./check-links.mjs";
import { ALPHA_PAGE_PATH } from "./paths.mjs";

/** Split markdown into the text before the first `##` heading and its `##` topics. */
function splitTopics(markdown) {
  const lines = markdown.split("\n");
  // `headings` also returns headings nested in quotes and lists, which are not topics.
  const starts = headings(markdown)
    .map(({ line }) => line - 1)
    .filter((index) => lines[index].startsWith("## "));
  return {
    intro: lines.slice(0, starts[0]).join("\n").trim(),
    topics: starts.map((start, i) => ({
      heading: lines[start].trim(),
      body: lines
        .slice(start + 1, starts[i + 1])
        .join("\n")
        .trim(),
    })),
  };
}

/** Text in the alpha page's intro other than its front matter, title and `>` banner. */
function strayNotes(intro) {
  return stripPageTitle(stripFrontmatter(`${intro}\n`))
    .split("\n")
    .filter((line) => line.trim() !== "" && !line.startsWith(">"))
    .join("\n");
}

/**
 * Move the alpha changelog's `##` topics into the Beta page and delete the alpha file, for
 * the alpha → beta merge. A topic both pages have is merged under one heading, beta's notes
 * first. The alpha page's own title and banner are dropped.
 *
 * @param {{ root?: string }} [opts]
 * @returns {string[]} Absolute paths to format; empty when there is no alpha changelog.
 * @throws if the alpha page has notes outside a `##` topic, before anything is written.
 */
export function moveAlphaToBeta({ root = process.cwd() } = {}) {
  const alphaPath = join(root, ALPHA_PAGE_PATH);
  if (!existsSync(alphaPath)) {
    return [];
  }
  const alpha = splitTopics(
    readFileSync(alphaPath, "utf8")
      .replaceAll("\r\n", "\n")
      .replaceAll("](../gitbook/src/", "](../"),
  );
  const stray = strayNotes(alpha.intro);
  if (stray) {
    throw new Error(`${ALPHA_PAGE_PATH}: put these notes under a \`##\` topic first:\n${stray}`);
  }

  const betaPath = join(root, BETA_PAGE_PATH);
  const betaContent = readFileSync(betaPath, "utf8");
  const rawStart = betaContent.indexOf(RAW_START);
  const prose = rawStart === -1 ? betaContent : betaContent.slice(0, rawStart);
  const rawMaterial = rawStart === -1 ? "" : betaContent.slice(rawStart);
  const beta = splitTopics(prose);

  for (const { heading, body } of alpha.topics) {
    const existing = beta.topics.find((topic) => topic.heading === heading);
    if (existing) {
      existing.body = [existing.body, body].filter(Boolean).join("\n\n");
    } else {
      beta.topics.push({ heading, body });
    }
  }

  const intro =
    alpha.topics.length > 0 ? beta.intro.replace(BETA_EMPTY_PLACEHOLDER, "").trim() : beta.intro;
  const sections = [
    intro,
    ...beta.topics.flatMap(({ heading, body }) => [heading, body]),
    rawMaterial.trim(),
  ];
  writeFileSync(betaPath, `${sections.filter(Boolean).join("\n\n")}\n`);
  rmSync(alphaPath);
  return [betaPath];
}
