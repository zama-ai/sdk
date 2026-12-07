#!/usr/bin/env node
// Puts back one known bug at a time in a guard or refusal and checks that a test lane fails.
// A surviving mutant means no test checks that guard any more.
// Usage: node scripts/test/guard-mutants.mjs [unit|e2e]
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../..", import.meta.url).pathname;

const LANES = {
  unit: "pnpm vitest run --project sdk --project react-sdk --bail 1",
  e2e: "pnpm build:sdk && pnpm --filter @zama-fhe/playwright exec playwright test --config playwright.node.config.ts --max-failures 1",
};

const MUTANTS = [
  {
    guard: "R-SHIELD-BALANCE",
    file: "packages/sdk/src/token/wrapped-token.ts",
    find: "    if (erc20Balance < amount) {\n      throw new InsufficientERC20BalanceError(\n        `Insufficient ERC-20 balance: requested ${amount}, available ${erc20Balance} (token: ${underlying})`,\n        { requested: amount, available: erc20Balance, token: underlying },\n      );\n    }\n\n    if (isPayableToken)",
    replace: "    if (isPayableToken)",
  },
  {
    guard: "R-UNSHIELD-BALANCE",
    file: "packages/sdk/src/utils/assert-balance.ts",
    find: "  if (balance < amount) {",
    replace: "  if (balance < 0n) {",
  },
  {
    guard: "R-ALLOWANCE",
    file: "packages/sdk/src/token/wrapped-token.ts",
    find: "    if (allowance < amount) {",
    replace: "    if (allowance < 0n) {",
  },
  {
    guard: "R-WALLET-REJECT",
    file: "packages/sdk/src/utils/submit-transaction.ts",
    find: "  if (signing instanceof SigningRejectedError) {",
    replace: "  if (signing instanceof SigningRejectedError && false) {",
  },
  {
    guard: "R-RESUME-FINALIZED",
    file: "packages/sdk/src/token/wrapped-token.ts",
    find: 'if ((await this.#unwrapRequestState(unwrapRequestId)) === "settled") {',
    replace: "if (false) {",
  },
  {
    guard: "I-UNSHIELD-ONCE",
    file: "packages/sdk/src/token/wrapped-token.ts",
    find: "await this.submitTransaction({ operation, config, beforeReceipt });",
    replace: "await this.submitTransaction({ operation, config });",
  },
  {
    guard: "R-CHAIN",
    file: "packages/sdk/src/utils/alignment.ts",
    find: "  if (account.chainId !== providerChainId) {",
    replace: "  if (false) {",
  },
];

const lanes = process.argv.slice(2).length > 0 ? process.argv.slice(2) : Object.keys(LANES);
for (const lane of lanes) {
  try {
    execSync(LANES[lane], { cwd: root, stdio: "ignore" });
  } catch {
    console.error(`The ${lane} lane fails without a mutant, so a failure cannot show a kill.`);
    process.exit(1);
  }
}
let survivors = 0;
for (const mutant of MUTANTS) {
  const path = join(root, mutant.file);
  const original = readFileSync(path, "utf8");
  if (original.split(mutant.find).length !== 2) {
    console.error(
      `${mutant.guard}: the mutated code no longer matches exactly once in ${mutant.file}`,
    );
    process.exitCode = 1;
    continue;
  }
  writeFileSync(path, original.replace(mutant.find, mutant.replace));
  const killedBy = [];
  try {
    for (const lane of lanes) {
      try {
        execSync(LANES[lane], { cwd: root, stdio: "ignore" });
      } catch {
        killedBy.push(lane);
      }
    }
  } finally {
    writeFileSync(path, original);
  }
  console.log(
    `${mutant.guard}: ${killedBy.length > 0 ? `killed by ${killedBy.join(", ")}` : "SURVIVED"}`,
  );
  if (killedBy.length === 0) {
    survivors++;
  }
}
if (lanes.includes("e2e")) {
  execSync("pnpm build:sdk", { cwd: root, stdio: "ignore" });
}
if (survivors > 0) {
  process.exitCode = 1;
}
