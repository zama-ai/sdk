import { getAddress, type Hex, slice } from "viem";
import deployments from "../../../contracts/deployments.json" with { type: "json" };
import { test, expect } from "../fixtures";

const factoryAbi = [
  {
    type: "function",
    name: "getAccountWebAuthn",
    stateMutability: "view",
    inputs: [
      { name: "qx", type: "bytes32" },
      { name: "qy", type: "bytes32" },
    ],
    outputs: [{ name: "", type: "address" }],
  },
] as const;

test("passkey smart account shields and reveals its balance", async ({
  page,
  contracts,
  viemClient,
}) => {
  // Chrome's virtual authenticator answers the app's WebAuthn calls without a person.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("button", { name: "Connect Passkey" }).click();
  await expect(page.getByTestId("wallet-address")).toBeVisible();

  const { publicKey } = await page.evaluate(
    () => JSON.parse(localStorage.getItem("passkeyWallet.credential")!) as { publicKey: Hex },
  );
  const account = await viemClient.readContract({
    address: getAddress(deployments.smartAccountFactory),
    abi: factoryAbi,
    functionName: "getAccountWebAuthn",
    args: [slice(publicKey, -64, -32), slice(publicKey, -32)],
  });
  await expect(page.getByTestId("wallet-address")).toHaveText(
    `${account.slice(0, 6)}...${account.slice(-4)}`,
  );

  await page.goto("/wallet");
  const usdtRow = page.getByTestId("token-row-USDT");
  await usdtRow.getByTestId("mint-button").click();
  await expect(usdtRow.getByTestId("balance")).toHaveText("1000");

  await page.goto(`/shield?token=${contracts.USDT}&wrapper=${contracts.cUSDT}`);
  await page.getByTestId("amount-input").fill("1000000");
  await page.getByTestId("shield-button").click();
  await expect(page.getByTestId("shield-success")).toBeVisible();

  await page.goto("/wallet");
  await page.getByTestId("reveal-button").click();
  await expect(page.getByTestId("token-row-cUSDT").getByTestId("balance")).toHaveText("1");

  // After a disconnect and reload, wagmi restores the passkey account, not the burner that pays for it.
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.reload();
  await expect(page.getByTestId("wallet-address")).toHaveText(
    `${account.slice(0, 6)}...${account.slice(-4)}`,
  );

  // Connect Wallet switches back to the burner account.
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("button", { name: "Connect Wallet" }).click();
  await expect(page.getByTestId("wallet-address")).toHaveText("0xf39F...2266");
});
