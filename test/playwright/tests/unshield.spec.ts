import { test, expect } from "../fixtures";

test(
  "should shield USDT then unshield back to ERC20",
  { tag: ["@story:S-UNSHIELD-1"] },
  async ({ page, contracts, formatUnits, readErc20Balance, confidentialBalances }) => {
    const shieldAmount = 1000n;
    const unshieldAmount = 500n;

    const usdtBefore = await readErc20Balance(contracts.USDT);
    const cUSDTBefore = confidentialBalances.cUSDT;

    await page.goto(`/shield?token=${contracts.USDT}&wrapper=${contracts.cUSDT}`);
    await page.getByTestId("amount-input").fill(shieldAmount.toString());
    await page.getByTestId("shield-button").click();
    await expect(page.getByTestId("shield-success")).toContainText("Tx: 0x");

    await page.goto(`/unshield?token=${contracts.cUSDT}`);
    await page.getByTestId("amount-input").fill(unshieldAmount.toString());
    await page.getByTestId("unshield-button").click();

    await expect(page.getByTestId("unshield-success")).toContainText("Tx: 0x");

    // Verify confidential balance decreased by unshield amount
    await page.goto("/wallet");
    await page.getByTestId("reveal-button").click();
    const expectedConfidential = cUSDTBefore + shieldAmount - unshieldAmount;
    await expect(page.getByTestId("token-row-cUSDT").getByTestId("balance")).toHaveText(
      formatUnits(expectedConfidential, 6),
    );

    // ERC-20 balance should increase by unshield amount
    const expectedErc20 = usdtBefore - shieldAmount + unshieldAmount;
    await expect(page.getByTestId("token-row-USDT").getByTestId("balance")).toHaveText(
      formatUnits(expectedErc20, 6),
    );

    // On-chain: ERC-20 balance should reflect shield then unshield
    const onChainUsdt = await readErc20Balance(contracts.USDT);
    expect(onChainUsdt).toBe(usdtBefore - shieldAmount + unshieldAmount);
  },
);
