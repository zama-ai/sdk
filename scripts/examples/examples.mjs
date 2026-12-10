// Lists the example apps and the SDK packages each one depends on.
// `--json` prints the list for the CI matrix; `--install` runs `npm ci` in each example that has e2e tests.

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const examplesDir = resolve(import.meta.dirname, "../../examples");
export const sdkPackages = ["@zama-fhe/sdk", "@zama-fhe/react-sdk"];

// An example is a directory in examples/ whose package.json depends on the SDK.
export function listExamples() {
  return readdirSync(examplesDir, { withFileTypes: true })
    .flatMap((entry) => {
      const dir = join(examplesDir, entry.name);
      const manifest = join(dir, "package.json");
      if (!entry.isDirectory() || !existsSync(manifest)) {
        return [];
      }
      const { dependencies = {}, scripts = {} } = JSON.parse(readFileSync(manifest, "utf8"));
      const sdk = Object.fromEntries(
        sdkPackages
          .filter((name) => name in dependencies)
          .map((name) => [name, dependencies[name]]),
      );
      if (Object.keys(sdk).length === 0) {
        return [];
      }
      return [{ name: entry.name, dir, manifest, sdk, e2e: "test:e2e" in scripts }];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  if (mode === "--json") {
    console.log(JSON.stringify(listExamples().map(({ name, e2e }) => ({ name, e2e }))));
  } else if (mode === "--install") {
    for (const { dir } of listExamples().filter((example) => example.e2e)) {
      execFileSync("npm", ["ci", "--prefix", dir], { stdio: "inherit" });
    }
  } else {
    console.error("Usage: node scripts/examples/examples.mjs --json | --install");
    process.exit(1);
  }
}
