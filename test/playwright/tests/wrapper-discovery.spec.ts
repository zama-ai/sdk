import { test, expect } from "../fixtures";

test(
  "should discover wrapper via registry",
  { tag: ["@story:S-REGISTRY-4"] },
  async ({ page, contracts, viemClient }) => {
    const underlyingAbi = [
      {
        type: "function",
        name: "underlying",
        inputs: [],
        outputs: [{ type: "address" }],
        stateMutability: "view",
      },
    ] as const;

    // Read the actual underlying ERC20 address from the confidential wrapper contract
    const underlyingAddress = await viemClient.readContract({
      address: contracts.cUSDT,
      abi: underlyingAbi,
      functionName: "underlying",
    });

    await page.goto(`/wrapper-discovery?erc20Address=${underlyingAddress}`);

    await expect(page.getByTestId("wrapper-discovery-result")).toContainText(contracts.cUSDT, {
      ignoreCase: true,
    });
  },
);
