import {
  test,
  expect,
  SEPOLIA_CHAIN_ID_HEX,
  TEST_ADDRESS,
  MOCK_CTOKEN1_ADDRESS,
  MOCK_CTOKEN2_ADDRESS,
} from "./fixtures";

// All tests in this suite start with the wallet already connected on Sepolia.
// The mock RPC returns ABI-encoded registry data so that useListPairs resolves
// with two token pairs (USDC Mock / USDT Mock).
test.describe("main screen", () => {
  test.beforeEach(async ({ page, mockRpc, mockWallet }) => {
    await mockRpc();
    await mockWallet({ accounts: [TEST_ADDRESS], chainId: SEPOLIA_CHAIN_ID_HEX });
    await page.goto("/");
  });

  test(
    "shows token selector populated from the registry",
    { tag: ["@story:S-REGISTRY-1"] },
    async ({ page }) => {
      // useListPairs resolves via the mock RPC eth_call handler: wait for the registry
      // to load before asserting option content.
      const select = page.getByRole("combobox");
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
    await mockWallet({ accounts: [TEST_ADDRESS], chainId: SEPOLIA_CHAIN_ID_HEX });
    await page.goto("/");
  });

  test(
    "shows no tokens available when registry returns no pairs",
    { tag: ["@story:S-REGISTRY-3"] },
    async ({ page }) => {
      await expect(page.getByText("No tokens available.")).toBeVisible();
    },
  );

  test(
    "operation cards are hidden when no tokens are available",
    { tag: ["@story:S-REGISTRY-3"] },
    async ({ page }) => {
      // Token-scoped SDK hooks are only rendered once a real registry token exists.
      await expect(page.getByText("Balances")).not.toBeVisible();
      await expect(page.getByText("Shield \u2014 ERC-20 → Confidential")).not.toBeVisible();
      await expect(page.getByText("Confidential Transfer")).not.toBeVisible();
      await expect(page.getByText("Unshield \u2014 Confidential → ERC-20")).not.toBeVisible();
    },
  );
});
