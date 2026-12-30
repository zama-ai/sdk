import {
  test,
  expect,
  sentTransactions,
  MOCK_CTOKEN1_ADDRESS,
  SEPOLIA_CHAIN_ID_HEX,
  TEST_ADDRESS,
} from "./fixtures";

// A valid Ethereum address different from TEST_ADDRESS — used to fill delegate inputs.
const VALID_DELEGATE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const WILDCARD_CONTRACT = "0xffffffffffffffffffffffffffffffffffffffff";

// All tests start from the connect screen and click Connect Wallet.
// WagmiSigner does not auto-connect without stored localStorage state.
test.describe("delegation section", () => {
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
    await page.getByRole("tab", { name: "Delegation" }).click();
  });

  test(
    "Grant Access is enabled when a valid address is entered",
    { tag: ["@story:S-APP-8"] },
    async ({ page }) => {
      // Wait for the registry to load and the first token to be auto-selected before
      // filling the input. The delegation cards have keys that include selectedTokenAddress,
      // so they remount when the registry resolves: filling before that clears the input.
      await expect(page.getByRole("combobox", { name: "Confidential token" })).not.toHaveValue("");
      const grantCard = page.locator(".card", { hasText: "Grant Decryption Access" });
      await grantCard.getByPlaceholder("Delegate address (0x…)").fill(VALID_DELEGATE);
      await expect(page.getByRole("button", { name: "Grant Access", exact: true })).toBeEnabled();
    },
  );

  test(
    "Revoke Access is enabled when a valid address is entered",
    { tag: ["@story:S-APP-8"] },
    async ({ page }) => {
      // Same guard as Grant Access: wait for stable component state before filling.
      await expect(page.getByRole("combobox", { name: "Confidential token" })).not.toHaveValue("");
      const revokeCard = page.locator(".card", { hasText: "Revoke Decryption Access" });
      await revokeCard.getByPlaceholder("Delegate address (0x…)").fill(VALID_DELEGATE);
      await expect(page.getByRole("button", { name: "Revoke Access", exact: true })).toBeEnabled();
    },
  );

  for (const { title, button } of [
    { title: "Grant Decryption Access", button: "Grant Access" },
    { title: "Revoke Decryption Access", button: "Revoke Access" },
  ]) {
    for (const { scope, allContracts, contract } of [
      { scope: "the selected token", allContracts: false, contract: MOCK_CTOKEN1_ADDRESS },
      { scope: "all contracts", allContracts: true, contract: WILDCARD_CONTRACT },
    ]) {
      test(`${button} targets ${scope}`, { tag: ["@story:S-APP-9"] }, async ({ page }) => {
        await expect(page.getByRole("combobox", { name: "Confidential token" })).not.toHaveValue(
          "",
        );
        const card = page.locator(".card", { hasText: title });
        await card.getByPlaceholder("Delegate address (0x…)").fill(VALID_DELEGATE);
        await card
          .getByRole("checkbox", { name: /all confidential contracts/i })
          .setChecked(allContracts);
        await card.getByRole("button", { name: button, exact: true }).click();

        await expect.poll(() => sentTransactions(page)).toHaveLength(1);
        const [data] = await sentTransactions(page);
        // Both ACL calls take (delegate, contract, …): the contract is the second word.
        expect(`0x${data.slice(98, 138)}`).toBe(contract);
      });
    }
  }

  test(
    "Decrypt As shows a grant for all contracts",
    { tag: ["@story:S-APP-10"] },
    async ({ page, mockRpc }) => {
      await mockRpc({ wildcardDelegation: true });
      await expect(page.getByRole("combobox", { name: "Confidential token" })).not.toHaveValue("");
      const card = page.locator(".card", { hasText: "Decrypt Balance On Behalf Of" });
      await card.getByPlaceholder("Owner address (0x…)").fill(VALID_DELEGATE);
      await card.getByRole("button", { name: "Decrypt Balance", exact: true }).click();
      await expect(
        card.getByText("Granted for all confidential contracts · Permanent"),
      ).toBeVisible();
    },
  );
});
