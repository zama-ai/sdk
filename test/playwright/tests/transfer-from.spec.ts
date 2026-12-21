import { test, expect } from "../fixtures";

const operator = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"; // Hardhat account #0 (test wallet)
const recipient = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"; // Hardhat account #1

test(
  "should shield, approve, then transfer-from on cUSDT",
  { tag: ["@story:S-TRANSFERFROM-3"] },
  async ({ page, contracts, formatUnits, confidentialBalances }) => {
    const shieldAmount = 1000n;
    const transferAmount = 100n;

    const cUSDTBefore = confidentialBalances.cUSDT;

    // Shield first to ensure balance
    await page.goto(`/shield?token=${contracts.USDT}&wrapper=${contracts.cUSDT}`);
    await page.getByTestId("amount-input").fill(shieldAmount.toString());
    await page.getByTestId("shield-button").click();
    await expect(page.getByTestId("shield-success")).toContainText("Tx: 0x");

    // Approve the operator (self-approve so we can transferFrom our own tokens)
    await page.goto(`/approve?token=${contracts.cUSDT}&spender=${operator}`);
    await page.getByTestId("set-operator-button").click();
    await expect(page.getByTestId("set-operator-success")).toContainText("Tx: 0x");

    // Transfer from
    await page.goto(`/transfer-from?token=${contracts.cUSDT}&from=${operator}`);
    await page.getByTestId("to-input").fill(recipient);
    await page.getByTestId("amount-input").fill(transferAmount.toString());
    await page.getByTestId("transfer-from-button").click();

    await expect(page.getByTestId("transfer-from-success")).toContainText("Tx: 0x");

    // Verify balance decreased by transfer amount
    await page.goto("/wallet");
    await page.getByTestId("reveal-button").click();
    const expectedBalance = cUSDTBefore + shieldAmount - transferAmount;
    await expect(page.getByTestId("token-row-cUSDT").getByTestId("balance")).toHaveText(
      formatUnits(expectedBalance, 6),
    );
  },
);

test(
  "should surface an error when transfer-from is called without operator approval",
  { tag: ["@story:S-TRANSFERFROM-2", "@story:S-ERR-5"] },
  async ({ page, contracts, account }) => {
    // `from` is another account that never approved us as operator: the token
    // rejects the transfer with UnauthorizedSpender. (Self transfer-from needs no
    // approval, so the holder here must NOT be the connected wallet.)
    await page.goto(`/transfer-from?token=${contracts.cUSDT}&from=${recipient}`);
    await page.getByTestId("to-input").fill(account.address);
    await page.getByTestId("amount-input").fill("100");
    await page.getByTestId("transfer-from-button").click();

    await expect(page.getByTestId("transfer-from-error")).toContainText("Error:");
    await expect(page.getByTestId("transfer-from-success")).not.toBeVisible();
  },
);
