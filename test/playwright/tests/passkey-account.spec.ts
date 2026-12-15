import { PASSKEY_CREDENTIAL_KEY } from "@zama-fhe/test-components/storage-keys";
import { toTestSmartAccount } from "@zama-fhe/test-components/smart-account";
import { getAddress, type Hex } from "viem";
import { toWebAuthnAccount } from "viem/account-abstraction";
import deployments from "../../../contracts/deployments.json" with { type: "json" };
import { test, expect } from "../fixtures";
import { MINTED, mintAbi } from "../fixtures/constants";

test(
  "passkey smart account shields and reveals its balance",
  { tag: ["@story:S-BALANCE-1", "@story:S-CONNECT-2"] },
  async ({ page, contracts, viemClient }) => {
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

    const credential = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!) as { id: string; publicKey: Hex },
      PASSKEY_CREDENTIAL_KEY,
    );
    const { address: account } = await toTestSmartAccount({
      client: viemClient,
      factory: getAddress(deployments.smartAccountFactory),
      owner: toWebAuthnAccount({ credential }),
    });
    await expect(page.getByTestId("wallet-address")).toHaveText(
      `${account.slice(0, 6)}...${account.slice(-4)}`,
    );

    const mintHash = await viemClient.writeContract({
      address: contracts.USDT,
      abi: mintAbi,
      functionName: "mint",
      args: [account, MINTED],
    });
    await viemClient.waitForTransactionReceipt({ hash: mintHash });
    await page.goto("/wallet");
    await expect(page.getByTestId("token-row-USDT").getByTestId("balance")).toHaveText("1000");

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
  },
);
