import {
  test,
  expect,
  failNetworksRequest,
  MOCK_CTOKEN1_ADDRESS,
  NETWORKS,
  WRONG_CHAIN_ID,
  SEPOLIA_CHAIN_ID_HEX,
  TEST_ADDRESS,
} from "./fixtures";

// All tests in this suite need to connect first (wagmi does not auto-connect without
// stored localStorage state). The dev server is started by playwright.config.ts with
// MAINNET_RELAYER_URL set, so the picker lists Ethereum mainnet; POLYGON_RELAYER_URL is
// unset, so Polygon mainnet stays hidden.
test.describe("network picker on an unsupported chain", () => {
  test.beforeEach(async ({ page, mockRpc, mockWallet }) => {
    await mockRpc();
    // chainId: WRONG_CHAIN_ID → after connecting, the chain is not in the network table
    //   → Screen 2 ("Choose a Network") renders.
    await mockWallet({ accounts: [], chainId: WRONG_CHAIN_ID, requestAccounts: [TEST_ADDRESS] });
    await page.goto("/");
    await page.getByRole("button", { name: "Connect Wallet" }).click({ force: true });
  });

  test(
    "shows the picker with the wallet's chain ID",
    { tag: ["@story:S-CONNECT-3"] },
    async ({ page }) => {
      await expect(page.getByRole("heading", { name: "Choose a Network" })).toBeVisible();
      await expect(page.getByText(/chain ID 5\b/)).toBeVisible();
      await expect(page.getByRole("combobox", { name: "Network" })).toHaveValue("");
    },
  );

  test(
    "lists cleartext networks and configured relayer networks only",
    { tag: ["@story:S-APP-6"] },
    async ({ page }) => {
      const picker = page.getByRole("combobox", { name: "Network" });
      await expect(picker.locator("option", { hasText: "Sepolia" })).toHaveCount(1);
      await expect(picker.locator("option", { hasText: "Hoodi · Cleartext" })).toHaveCount(1);
      await expect(picker.locator("option", { hasText: "Ethereum" })).toHaveCount(1);
      await expect(picker.locator("option", { hasText: /^Polygon$/ })).toHaveCount(0);
    },
  );

  test("switches to Sepolia from the picker", { tag: ["@story:S-CONNECT-3"] }, async ({ page }) => {
    // Selecting an option calls useSwitchChain() → wallet_switchEthereumChain → the mock
    // updates chainId + emits chainChanged → wagmi's chainId becomes Sepolia → Screen 3.
    await page.getByRole("combobox", { name: "Network" }).selectOption("sepolia");
    await expect(page.getByText("Balances")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Network" })).toHaveValue("sepolia");
  });

  test(
    "transitions to main screen when user switches chain in their wallet",
    { tag: ["@story:S-CONNECT-3"] },
    async ({ page }) => {
      await expect(page.getByRole("heading", { name: "Choose a Network" })).toBeVisible();

      // Simulate the user switching to Sepolia directly in their wallet: fires chainChanged
      // without going through the picker.
      await page.evaluate((chainId) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (window as any).__emitChainChanged(chainId);
      }, SEPOLIA_CHAIN_ID_HEX);

      await expect(page.getByText("Balances")).toBeVisible();
    },
  );
});

test.describe("network in the table without a relayer", () => {
  test(
    "explains that the deployment does not serve it and how to run one",
    { tag: ["@story:S-CONFIG-3", "@story:S-APP-1"] },
    async ({ page, mockRpc, mockWallet, cspViolations }) => {
      // Polygon mainnet is in the table, but POLYGON_RELAYER_URL is unset for the test server.
      // The SDK probes the wallet's chain on connect (within the CSP), but the token list must
      // not be read on this screen: no request to the chain may name its registry.
      const polygonReads: string[] = [];
      page.on("request", (request) => {
        if (request.url().includes("polygon-bor-rpc")) polygonReads.push(request.postData() ?? "");
      });
      await mockRpc();
      await mockRpc({ network: "polygon" });
      await mockWallet({
        accounts: [],
        chainId: NETWORKS.polygon.chainIdHex,
        requestAccounts: [TEST_ADDRESS],
      });
      await page.goto("/");
      await page.getByRole("button", { name: "Connect Wallet" }).click({ force: true });

      await expect(page.getByText("This deployment does not serve Polygon.")).toBeVisible();
      await expect(page.getByRole("link", { name: "API key" })).toBeVisible();
      await expect(page.getByRole("link", { name: "support@zama.ai" })).toHaveAttribute(
        "href",
        "mailto:support@zama.ai",
      );
      await expect(page.getByText(/unsupported network/)).toHaveCount(0);
      expect(await cspViolations()).toEqual([]);
      expect(polygonReads.join().toLowerCase()).not.toContain(
        NETWORKS.polygon.registry.toLowerCase(),
      );

      await page.getByRole("combobox", { name: "Network" }).selectOption("sepolia");
      await expect(page.getByText("Balances")).toBeVisible();
    },
  );
});

test.describe("mainnet", () => {
  test.beforeEach(async ({ page, mockRpc, mockWallet }) => {
    await mockRpc({ network: "mainnet" });
    await mockWallet({
      accounts: [],
      chainId: NETWORKS.mainnet.chainIdHex,
      requestAccounts: [TEST_ADDRESS],
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Connect Wallet" }).click({ force: true });
    await expect(page.getByText("Balances")).toBeVisible();
  });

  test("shows the real-funds banner", { tag: ["@story:S-APP-6"] }, async ({ page }) => {
    await expect(page.getByText(/Ethereum mainnet\./)).toBeVisible();
    await expect(page.getByText(/move real funds/)).toBeVisible();
  });

  test("hides the mint button", { tag: ["@story:S-APP-6"] }, async ({ page }) => {
    await expect(page.getByRole("combobox", { name: "Confidential token" })).not.toHaveValue("");
    await expect(page.getByRole("button", { name: /Mint/ })).toHaveCount(0);
    await expect(page.getByText("Shield — ERC-20 → Confidential")).toBeVisible();
  });
});

test.describe("chain switch", () => {
  test(
    "does not show the previous chain's ERC-20 balance",
    { tag: ["@story:S-CONNECT-4"] },
    async ({ page, mockRpc, mockWallet }) => {
      // Sepolia answers balanceOf with 990; mainnet answers "0x", so its read fails. A failed
      // refetch keeps the previous value in TanStack Query, which is why the balance key must
      // carry the chain id: otherwise the Sepolia number would survive the switch.
      await mockRpc({ erc20Balance: 990_000_000n });
      await mockRpc({ network: "mainnet" });
      await mockWallet({
        accounts: [],
        chainId: SEPOLIA_CHAIN_ID_HEX,
        requestAccounts: [TEST_ADDRESS],
      });
      await page.goto("/");
      await page.getByRole("button", { name: "Connect Wallet" }).click({ force: true });
      await expect(page.locator(".balance-value").first()).toHaveText(/990 USDC Mock/);

      await page.evaluate((chainId) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (window as any).__emitChainChanged(chainId);
      }, NETWORKS.mainnet.chainIdHex);

      await expect(page.getByRole("combobox", { name: "Network" })).toHaveValue("mainnet");
      await expect(page.locator(".balance-value").first()).toHaveText("\u2014");
    },
  );
});

test.describe("cleartext network", () => {
  test(
    "switches to Hoodi from the picker and loads its token list",
    { tag: ["@story:S-CONNECT-3", "@story:S-REGISTRY-1"] },
    async ({ page, mockRpc, mockWallet }) => {
      await mockRpc();
      await mockRpc({ network: "hoodi" });
      await mockWallet({
        accounts: [],
        chainId: SEPOLIA_CHAIN_ID_HEX,
        requestAccounts: [TEST_ADDRESS],
      });
      await page.goto("/");
      await page.getByRole("button", { name: "Connect Wallet" }).click({ force: true });
      await expect(page.getByText("Balances")).toBeVisible();

      await page.getByRole("combobox", { name: "Network" }).selectOption("hoodi");

      await expect(page.getByRole("combobox", { name: "Network" })).toHaveValue("hoodi");
      await expect(page.getByRole("combobox", { name: "Confidential token" })).toHaveValue(
        MOCK_CTOKEN1_ADDRESS,
      );
      await expect(page.getByRole("button", { name: /Mint/ })).toBeVisible();
    },
  );
});

test.describe("network list unavailable", () => {
  test(
    "offers a retry instead of calling the wallet's chain unsupported",
    { tag: ["@story:S-APP-7"] },
    async ({ page, mockRpc, mockWallet }) => {
      await mockRpc();
      await mockWallet({
        accounts: [],
        chainId: SEPOLIA_CHAIN_ID_HEX,
        requestAccounts: [TEST_ADDRESS],
      });
      const restoreNetworks = await failNetworksRequest(page);
      await page.goto("/");
      await page.getByRole("button", { name: "Connect Wallet" }).click({ force: true });

      // TanStack Query retries three times (about 7 s) before the query reports an error.
      await expect(page.getByText("Could not load the networks this app can serve.")).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText(/unsupported network/)).toHaveCount(0);

      await restoreNetworks();
      await page.getByRole("button", { name: "Retry" }).click();
      await expect(page.getByText("Balances")).toBeVisible();
    },
  );
});
