import {
  test,
  expect,
  SEPOLIA_CHAIN_ID_HEX,
  TEST_ADDRESS,
  MOCK_CTOKEN1_ADDRESS,
  MOCK_CTOKEN2_ADDRESS,
} from "./fixtures";

// All tests in this suite start from the connect screen and click Connect Wallet.
// WagmiSigner does not auto-connect without stored localStorage state, so each test
// goes through the explicit connect flow before reaching the main screen.
// The mock RPC returns ABI-encoded registry data so that useListPairs resolves
// with two token pairs (USDC Mock / USDT Mock).
test.describe("main screen", () => {
  test.beforeEach(async ({ page, mockRpc, mockWallet }) => {
    await mockRpc();
    await mockWallet({
      accounts: [],
      chainId: SEPOLIA_CHAIN_ID_HEX,
      requestAccounts: [TEST_ADDRESS],
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Connect Wallet" }).click({ force: true });
    await expect(page.getByText("Balances")).toBeVisible();
  });

  test(
    "disconnect returns to the connect screen",
    { tag: ["@story:S-CONNECT-6"] },
    async ({ page }) => {
      await page.getByRole("button", { name: "Disconnect" }).click();
      await expect(page.getByRole("button", { name: "Connect Wallet" })).toBeVisible();
      await expect(page.getByText(/Connected:/)).toHaveCount(0);
    },
  );

  test(
    "shows token selector populated from the registry",
    { tag: ["@story:S-REGISTRY-1"] },
    async ({ page }) => {
      // useListPairs resolves via the mock RPC eth_call handler: wait for the registry
      // to load before asserting option content.
      const select = page.getByRole("combobox", { name: "Confidential token" });
      await expect(select).toBeVisible();
      await expect(select.locator("option", { hasText: "USDC Mock" })).toHaveCount(1);
      await expect(select.locator("option", { hasText: "USDT Mock" })).toHaveCount(1);
    },
  );

  test(
    "mint button is enabled once the registry loads a token",
    { tag: ["@story:S-REGISTRY-1"] },
    async ({ page }) => {
      // actionsDisabled = !isSepolia || !token. Once the first pair is auto-selected,
      // actionsDisabled = false. Mint has no additional input conditions and transitions
      // directly from disabled to enabled.
      await expect(page.getByRole("button", { name: /Mint/ })).toBeEnabled();
    },
  );
});

// Tests for the registry empty state — simulates a registry that has no valid pairs.
test.describe("registry empty state", () => {
  test.beforeEach(async ({ page, mockRpc, mockWallet }) => {
    await mockRpc({ emptyRegistry: true });
    await mockWallet({
      accounts: [],
      chainId: SEPOLIA_CHAIN_ID_HEX,
      requestAccounts: [TEST_ADDRESS],
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Connect Wallet" }).click({ force: true });
    await expect(page.getByText("Balances")).toBeVisible();
  });

  test(
    "shows no tokens available when registry returns no pairs",
    { tag: ["@story:S-REGISTRY-3"] },
    async ({ page }) => {
      await expect(page.getByText("No tokens available.")).toBeVisible();
    },
  );

  test(
    "action buttons are disabled when no tokens are available",
    { tag: ["@story:S-REGISTRY-3"] },
    async ({ page }) => {
      // !token → actionsDisabled = true for all primary action buttons.
      await expect(page.getByRole("button", { name: "Shield", exact: true })).toBeDisabled();
      await expect(page.getByRole("button", { name: "Transfer", exact: true })).toBeDisabled();
      await expect(page.getByRole("button", { name: "Unshield", exact: true })).toBeDisabled();
      await expect(page.getByRole("button", { name: /Mint/ })).toBeDisabled();
    },
  );
});
