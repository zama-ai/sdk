import { defineConfig } from "@playwright/test";
import { ANVIL_DEPLOY_TIMEOUT_MS, NODE_ANVIL_PORT } from "./fixtures/constants";

const CI = !!process.env.CI;

export default defineConfig({
  tsconfig: "./tsconfig.node.json",
  testDir: "./tests/node",
  testMatch: ["**/node/**", "**/*.node.spec.ts"],
  outputDir: "./test-results/node/",
  fullyParallel: true,
  forbidOnly: CI,
  retries: 0,
  reporter: CI ? "github" : "list",
  expect: { timeout: 10000 },
  // Speed budget: a node test that runs longer than 5 s fails.
  projects: [{ name: "node", timeout: 5000 }],
  webServer: [
    {
      command: `./start-anvil.sh ${NODE_ANVIL_PORT}`,
      name: "anvil-node",
      wait: { stdout: /Anvil ready on port (\d+)/ },
      timeout: ANVIL_DEPLOY_TIMEOUT_MS,
    },
  ],
});
