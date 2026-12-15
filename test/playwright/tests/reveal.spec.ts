import { test, expect } from "../fixtures";
import { formatUnits } from "viem";

test(
  "should show masked balances until reveal is clicked",
  { tag: ["@story:S-BALANCE-1", "@story:S-BALANCE-7"] },
  async ({ page, confidentialBalances }) => {
    await page.goto("/wallet");
    const cUsdtRow = page.getByTestId("token-row-cUSDT");
    await expect(cUsdtRow).toBeVisible();

    // Balances should be masked before reveal
    await expect(cUsdtRow.getByTestId("balance")).toHaveText("****");

    // Click reveal
    await page.getByTestId("reveal-button").click();

    // Balance should show the exact initial value
    await expect(cUsdtRow.getByTestId("balance")).toHaveText(
      formatUnits(confidentialBalances.cUSDT, 6),
    );
  },
);

test(
  "should hide balances again after clicking hide",
  { tag: ["@story:S-BALANCE-5"] },
  async ({ page, confidentialBalances }) => {
    await page.goto("/wallet");
    const row = page.getByTestId("token-row-cUSDT");
    const cUSDTBefore = confidentialBalances.cUSDT;

    // Reveal
    await page.getByTestId("reveal-button").click();
    await expect(row.getByTestId("balance")).toHaveText(formatUnits(cUSDTBefore, 6));

    // Hide
    await page.getByTestId("reveal-button").click();
    await expect(row.getByTestId("balance")).toHaveText("****");
  },
);

test(
  "should show cached balance immediately after page reload",
  { tag: ["@story:S-BALANCE-3"] },
  async ({ page, confidentialBalances }) => {
    await page.goto("/wallet");

    // Reveal and wait for decryption to complete
    await page.getByTestId("reveal-button").click();
    const row = page.getByTestId("token-row-cUSDT");
    const cUSDTBefore = confidentialBalances.cUSDT;
    await expect(row.getByTestId("balance")).toHaveText(formatUnits(cUSDTBefore, 6));

    // Reload page: cache should persist in IndexedDB
    await page.reload();
    await page.waitForLoadState("networkidle");

    // Reveal again: should show balance without "Decrypting..." intermediate
    await page.getByTestId("reveal-button").click();

    // The balance should appear quickly from cache, not go through "Decrypting..."
    // Use a short timeout to prove it's instant from cache
    await expect(row.getByTestId("balance")).toHaveText(formatUnits(cUSDTBefore, 6), {
      timeout: 3000,
    });
  },
);
