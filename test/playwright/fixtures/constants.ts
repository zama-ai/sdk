export const TEST_PRIVATE_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as const;

/** Amount minted to the test account per token (ERC-20 units with 6 decimals). */
export const MINTED = 1_000n * 10n ** 6n;

export const mintAbi = [
  {
    type: "function",
    name: "mint",
    stateMutability: "nonpayable",
    inputs: [
      { name: "account", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
] as const;

/** Dev-server port for the Next.js test app. */
export const NEXTJS_PORT = 3100;

/** Dev-server port for the Vite test app. */
export const VITE_PORT = 3200;

/** Anvil port assigned to the nextjs project. */
export const NEXTJS_ANVIL_PORT = 8545;

/** Anvil port assigned to the vite project. */
export const VITE_ANVIL_PORT = 8546;

/** Anvil port assigned to the node project. */
export const NODE_ANVIL_PORT = 8547;

/** Anvil deployment timeout */
export const ANVIL_DEPLOY_TIMEOUT_MS = 300_000;

/**
 * What a hermetic browser lane skips: node-only specs, plus `*-live.spec.ts`,
 * which needs real testnet infrastructure and belongs to the non-required live
 * lane.
 */
export const HERMETIC_TEST_IGNORE: string[] = [
  "**/node/**",
  "**/*.node.spec.ts",
  "**/*-live.spec.ts",
];

/** First anvil port of the per-worker chains in the node world lane. */
export const WORLD_ANVIL_BASE_PORT = 8600;
