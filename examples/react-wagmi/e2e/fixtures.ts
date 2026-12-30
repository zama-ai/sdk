import { test as base, expect, type Page, type Route } from "@playwright/test";
import { decodeFunctionData, encodeAbiParameters, parseAbi, type Hex } from "viem";

// Networks the suite can mock: the wallet's chain ID, the RPC host the app's network table
// uses by default (so interceptRpc catches every read), and the on-chain WrappersRegistry
// address and token list file from the SDK's chain preset.
export const NETWORKS = {
  sepolia: {
    chainIdHex: "0xaa36a7", // 11155111
    rpc: "**/ethereum-sepolia-rpc.publicnode.com**",
    registry: "0x2f0750Bbb0A246059d80e94c454586a7F27a128e",
    tokenList: "**/tokenlist/ethereum_sepolia.tokenlist.json",
  },
  mainnet: {
    chainIdHex: "0x1",
    rpc: "**/ethereum-rpc.publicnode.com**",
    registry: "0xeb5015fF021DB115aCe010f23F55C2591059bBA0",
    tokenList: "**/tokenlist/ethereum.tokenlist.json",
  },
  // The test server has no relayer for it, so the app never serves it.
  polygon: {
    chainIdHex: "0x89", // 137
    rpc: "**/polygon-bor-rpc.publicnode.com**",
    registry: "0xc8908569868758dAF814B5a8b96bBc44D1653d54",
    tokenList: "**/tokenlist/polygon.tokenlist.json",
  },
  // A cleartext row: no relayer, every read still goes through the RPC mock.
  hoodi: {
    chainIdHex: "0x88bb0", // 560048
    rpc: "**/rpc.hoodi.ethpandaops.io**",
    registry: "0x1807aE2f693F8530DFB126D0eF98F2F2518F292f",
    // No token list: the SDK reads the registry's on-chain enumeration.
    tokenList: null,
  },
} as const;
export type MockNetwork = keyof typeof NETWORKS;

export const SEPOLIA_CHAIN_ID_HEX = NETWORKS.sepolia.chainIdHex;
export const WRONG_CHAIN_ID = "0x5"; // Goerli — not in the app's network table
export const TEST_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

// Mock ERC-20 and confidential token addresses returned by the registry mock.
// All-digit addresses avoid EIP-55 checksum ambiguity (digits are case-neutral).
export const MOCK_TOKEN1_ADDRESS = "0x1111111111111111111111111111111111111111";
export const MOCK_CTOKEN1_ADDRESS = "0x2222222222222222222222222222222222222222";
export const MOCK_TOKEN2_ADDRESS = "0x3333333333333333333333333333333333333333";
export const MOCK_CTOKEN2_ADDRESS = "0x4444444444444444444444444444444444444444";

declare global {
  interface Window {
    __sentTransactions: string[];
  }
}

export interface WalletConfig {
  /**
   * Accounts returned by `eth_accounts` (determines auto-connect state on page load).
   * Set to `[]` to show the "Connect Wallet" screen on load.
   */
  accounts: string[];
  chainId: string;
  /**
   * Accounts returned by `eth_requestAccounts` (the "connect wallet" RPC call).
   * Defaults to `accounts`. Set this to provide a different result for the
   * connect flow than what `eth_accounts` returns on page load.
   */
  requestAccounts?: string[];
}

export interface RpcOptions {
  /**
   * When true, the token list and the registry mock return 0 pairs.
   * The UI will show "No tokens available." and all action buttons will be disabled.
   */
  emptyRegistry?: boolean;
  /** The only grant every owner has, permanent: one per token, or one for all contracts. */
  delegation?: "token" | "wildcard";
  /** Which network's RPC host and registry address to mock. Defaults to Sepolia. */
  network?: MockNetwork;
  /** Raw `balanceOf` result for every ERC-20 read. Unset returns "0x" (shown as "—"). */
  erc20Balance?: bigint;
}

// ── ABI encoding helpers (Node.js) ────────────────────────────────────────────
// These run in the Playwright test process — Buffer and standard Node APIs are available.

/** Encode a non-negative integer as a 32-byte big-endian hex word (no 0x prefix). */
function abiU256(n: number | bigint): string {
  return BigInt(n).toString(16).padStart(64, "0");
}

/** Encode a 20-byte Ethereum address as a 32-byte ABI word (no 0x prefix). */
function abiAddr(a: string): string {
  return a.slice(2).toLowerCase().padStart(64, "0");
}

/** Encode a boolean as a 32-byte ABI word (no 0x prefix). */
function abiBool(b: boolean): string {
  return (b ? "1" : "0").padStart(64, "0");
}

/**
 * ABI-encode a UTF-8 string as a `string` dynamic type:
 *   [offset=32][length][data padded to next 32-byte boundary]
 */
function abiStr(s: string): string {
  const buf = Buffer.from(s, "utf8");
  const hex = buf.toString("hex");
  const padded = hex.padEnd(Math.ceil(buf.length / 32) * 64, "0");
  return "0x" + abiU256(32) + abiU256(buf.length) + padded;
}

// ── Mock contract addresses (lowercase for case-insensitive comparison) ───────

const MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11";

const MULTICALL3_ABI = parseAbi([
  "function aggregate3((address target,bool allowFailure,bytes callData)[] calls) view returns ((bool success, bytes returnData)[] returnData)",
]);

const T1 = MOCK_TOKEN1_ADDRESS.toLowerCase();
const CT1 = MOCK_CTOKEN1_ADDRESS.toLowerCase();
const T2 = MOCK_TOKEN2_ADDRESS.toLowerCase();
const CT2 = MOCK_CTOKEN2_ADDRESS.toLowerCase();

const TOKEN_META: Record<string, { name: string; symbol: string; decimals: number }> = {
  [T1]: { name: "USD Coin Mock", symbol: "USDC Mock", decimals: 6 },
  [CT1]: { name: "Confidential USD Coin", symbol: "cUSDC", decimals: 6 },
  [T2]: { name: "Tether USD Mock", symbol: "USDT Mock", decimals: 6 },
  [CT2]: { name: "Confidential Tether USD", symbol: "cUSDT", decimals: 6 },
};

/** The registry's wrapper of each mock ERC-20. */
const CONFIDENTIAL_TOKENS: Record<string, string> = { [T1]: CT1, [T2]: CT2 };

/** The network preset's token list, which the SDK lists pairs from. */
function tokenList(options: RpcOptions) {
  const chainId = Number(NETWORKS[options.network ?? "sepolia"].chainIdHex);
  const tokens = Object.entries(CONFIDENTIAL_TOKENS).map(([underlying, address]) => ({
    chainId,
    address,
    extensions: { underlying },
  }));
  return { name: "Mock", tokens: options.emptyRegistry ? [] : tokens };
}

/**
 * Route a single `eth_call` request to the correct ABI-encoded response.
 *
 * For react-wagmi, ALL contract reads (useListPairs, useReadContract, etc.) go
 * through the wagmi HTTP transport — not through window.ethereum. This is the
 * opposite of react-ethers (EthersSigner routes reads through BrowserProvider →
 * window.ethereum). Routing happens here in interceptRpc, not in injectMockWallet.
 */
function resolveDirectEthCall(to: string, data: string, options: RpcOptions): Hex {
  const hex = (value: string) => value as Hex;
  const sel = data.slice(0, 10).toLowerCase();
  if (to === NETWORKS[options.network ?? "sepolia"].registry.toLowerCase()) {
    // getConfidentialTokenAddress(address) → (bool isValid, address confidentialToken)
    if (sel === "0xdd5ab629") {
      const wrapper = CONFIDENTIAL_TOKENS["0x" + data.slice(34, 74).toLowerCase()];
      return hex("0x" + abiBool(wrapper !== undefined) + abiAddr(wrapper ?? `0x${"0".repeat(40)}`));
    }
    // getTokenConfidentialTokenPairsLength() → uint256
    if (sel === "0x483cdcf4") {
      return hex("0x" + abiU256(options.emptyRegistry ? 0 : 2));
    }
    // getTokenConfidentialTokenPairsSlice(uint256,uint256) → tuple[]
    if (sel === "0x90c60535") {
      if (options.emptyRegistry) {
        // ABI encoding of empty tuple[]: offset + length=0
        return hex("0x" + abiU256(32) + abiU256(0));
      }
      return hex(
        "0x" +
          abiU256(32) + // offset to array data
          abiU256(2) + // array length
          abiAddr(T1) +
          abiAddr(CT1) +
          abiBool(true) + // pair[0]
          abiAddr(T2) +
          abiAddr(CT2) +
          abiBool(true), // pair[1]
      );
    }
  }

  // getUserDecryptionDelegationExpirationDate(delegator, delegate, contract) → uint64
  if (sel === "0x3f462dbe" && options.delegation) {
    const isWildcard = data.toLowerCase().endsWith("f".repeat(40));
    return hex(
      "0x" + abiU256(isWildcard === (options.delegation === "wildcard") ? 2n ** 64n - 1n : 0),
    );
  }

  // Token metadata: name(), symbol(), decimals(), totalSupply()
  // Called by the SDK on both underlying and confidential token addresses.
  const meta = TOKEN_META[to];
  if (meta) {
    if (sel === "0x06fdde03") return hex(abiStr(meta.name)); // name()
    if (sel === "0x95d89b41") return hex(abiStr(meta.symbol)); // symbol()
    if (sel === "0x313ce567") return hex("0x" + abiU256(meta.decimals)); // decimals()
  }
  // totalSupply() — called only on the underlying ERC-20; returns uint256
  if (sel === "0x18160ddd") return hex("0x" + abiU256(0));
  // balanceOf(address) — the public ERC-20 balance shown in BalancesCard
  if (sel === "0x70a08231" && options.erc20Balance !== undefined) {
    return hex("0x" + abiU256(options.erc20Balance));
  }

  // All other eth_call requests (e.g. balanceOf) return empty data,
  // causing the caller to fail gracefully (query error → "—" in UI).
  return "0x";
}

function resolveEthCall(params: unknown[] | undefined, options: RpcOptions): string {
  const [tx = {}] = (params ?? []) as Array<{ to?: string; data?: string }>;
  const to = (tx.to ?? "").toLowerCase();
  const data = tx.data ?? "0x";
  const sel = data.slice(0, 10).toLowerCase();

  if (to === MULTICALL3 && sel === "0x82ad56cb") {
    try {
      const { args } = decodeFunctionData({ abi: MULTICALL3_ABI, data: data as Hex });
      const [calls] = args;
      const results = calls.map((call) => ({
        success: true,
        returnData: resolveDirectEthCall(call.target.toLowerCase(), call.callData, options),
      }));

      return encodeAbiParameters(
        [
          {
            type: "tuple[]",
            components: [
              { name: "success", type: "bool" },
              { name: "returnData", type: "bytes" },
            ],
          },
        ],
        [results],
      );
    } catch {
      return "0x";
    }
  }

  return resolveDirectEthCall(to, data, options);
}

/**
 * Injects a stateful mock EIP-1193 provider into the page before load.
 *
 * Key design decisions:
 * - `eth_accounts` and `eth_requestAccounts` are kept separate so that wagmi's
 *   auto-reconnect path (eth_accounts) and explicit connect (eth_requestAccounts)
 *   can behave independently.
 * - `wallet_switchEthereumChain` updates the internal chainId state and emits
 *   `chainChanged` so wagmi's `useChainId()` updates reactively — without this,
 *   picking a network would not leave the "Choose a Network" screen.
 * - `window.__emitChainChanged(chainId)` is exposed so tests can simulate a
 *   user switching networks in their wallet without going through the picker.
 * - `eth_sign`/`personal_sign`/`eth_signTypedData_v4` return a 65-byte hex string
 *   (32 bytes r + 32 bytes s + 1 byte v = ECDSA signature).
 * - NOTE: eth_call is NOT routed here. For react-wagmi, all contract reads
 *   (useListPairs, useReadContract, etc.) go through the wagmi HTTP transport,
 *   not window.ethereum. Registry and metadata mocking happens in interceptRpc.
 */
async function injectMockWallet(page: Page, config: WalletConfig) {
  await page.addInitScript((cfg: WalletConfig) => {
    let chainId = cfg.chainId;
    const listeners: Record<string, ((...args: unknown[]) => void)[]> = {};

    function emit(event: string, ...args: unknown[]) {
      for (const listener of listeners[event] ?? []) {
        listener(...args);
      }
    }

    const sentTransactions: string[] = [];
    window.__sentTransactions = sentTransactions;

    const mockEthereum = {
      isMetaMask: true,
      request({ method, params }: { method: string; params?: unknown[] }) {
        switch (method) {
          case "eth_chainId":
            return Promise.resolve(chainId);
          case "eth_accounts":
            // Read-only: returns the configured accounts as they are on page load.
            return Promise.resolve([...cfg.accounts]);
          case "eth_requestAccounts":
            // Connect flow: returns requestAccounts if configured, otherwise accounts.
            return Promise.resolve([...(cfg.requestAccounts ?? cfg.accounts)]);
          case "eth_sendTransaction":
            sentTransactions.push((params as [{ data: string }])[0].data);
            return Promise.resolve("0x" + "1".repeat(64));
          case "net_version":
            return Promise.resolve(String(parseInt(chainId, 16)));
          case "eth_blockNumber":
            return Promise.resolve("0x1");
          case "eth_getTransactionReceipt":
          case "eth_getTransactionByHash":
            return Promise.resolve(null);
          case "eth_signTypedData_v4":
          case "personal_sign":
          case "eth_sign":
            // 65 bytes = ECDSA signature (32 bytes r + 32 bytes s + 1 byte v)
            return Promise.resolve("0x" + "a".repeat(130));
          case "wallet_switchEthereumChain": {
            // Update chainId state and emit chainChanged so wagmi's useChainId()
            // updates reactively after useSwitchChain() is called.
            const newChainId = (params as [{ chainId: string }])[0].chainId;
            chainId = newChainId;
            // setTimeout(0) defers the event so the Promise resolves before wagmi
            // processes the chainChanged event — mirrors real wallet behavior.
            setTimeout(() => emit("chainChanged", newChainId), 0);
            return Promise.resolve(null);
          }
          default:
            return Promise.resolve(null);
        }
      },
      on(event: string, listener: (...args: unknown[]) => void) {
        (listeners[event] ??= []).push(listener);
      },
      removeListener(event: string, listener: (...args: unknown[]) => void) {
        listeners[event] = (listeners[event] ?? []).filter((l) => l !== listener);
      },
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).ethereum = mockEthereum;

    // Simulate the user switching networks in their wallet externally (without clicking
    // the switch button). Useful for network.spec tests that verify chainChanged handling.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).__emitChainChanged = (id: string) => {
      chainId = id;
      emit("chainChanged", id);
    };
  }, config);
}

/**
 * Intercepts HTTP requests to one network's RPC endpoint and returns minimal
 * valid JSON-RPC responses.
 *
 * eth_call is routed by contract address and function selector so that
 * useListPairs resolves with two token pairs in tests. All other eth_call
 * requests (e.g. balanceOf) return "0x", causing the corresponding queries
 * to fail gracefully and display "—" in the UI.
 *
 * For react-wagmi, ALL contract reads go through this HTTP transport — unlike
 * react-ethers where EthersSigner routes reads through BrowserProvider(window.ethereum).
 */
async function interceptRpc(page: Page, options: RpcOptions = {}) {
  const network = NETWORKS[options.network ?? "sepolia"];
  if (network.tokenList) {
    await page.route(network.tokenList, (route) => route.fulfill({ json: tokenList(options) }));
  }
  await page.route(network.rpc, async (route) => {
    const body = route.request().postDataJSON() as
      | { id?: number; method?: string; params?: unknown[] }
      | { id?: number; method?: string; params?: unknown[] }[]
      | null;

    function respond(req: { id?: number; method?: string; params?: unknown[] } | null) {
      let result: unknown = null;
      switch (req?.method) {
        case "eth_chainId":
          result = network.chainIdHex;
          break;
        case "eth_blockNumber":
          result = "0x1";
          break;
        case "eth_getBalance":
          result = "0x0";
          break;
        case "eth_getTransactionCount":
          result = "0x0";
          break;
        case "eth_estimateGas":
          result = "0x5208";
          break;
        case "net_version":
          result = String(parseInt(network.chainIdHex, 16));
          break;
        case "eth_call":
          result = resolveEthCall(req.params, options);
          break;
        default:
          result = null;
      }
      return { jsonrpc: "2.0", id: req?.id ?? 1, result };
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      // viem may send batch requests (array of JSON-RPC objects) — handle both forms.
      body: JSON.stringify(Array.isArray(body) ? body.map(respond) : respond(body)),
    });
  });
}

interface TestFixtures {
  /** Call with a WalletConfig to inject a mock EIP-1193 provider before page load. */
  mockWallet: (config: WalletConfig) => Promise<void>;
  /** Call to intercept a network's RPC requests with registry and metadata mocking. */
  mockRpc: (options?: RpcOptions) => Promise<void>;
  /**
   * Every load the page CSP blocked so far, as `<directive> <blocked URI>`. Collected from
   * before the first script runs, so it covers the whole page load.
   */
  cspViolations: () => Promise<string[]>;
}

/** Makes the app's network list endpoint answer 500 until the returned function is called. */
export async function failNetworksRequest(page: Page): Promise<() => Promise<void>> {
  const url = "**/api/networks";
  const fail = (route: Route) => route.fulfill({ status: 500 });
  await page.route(url, fail);
  return () => page.unroute(url, fail);
}

export const test = base.extend<TestFixtures>({
  // Auto-abort all relayer requests for every test — no real FHE operations in these tests.
  page: async ({ page }, use) => {
    await page.route("**/api/relayer/**", (route) => route.abort());
    await use(page);
  },
  mockWallet: async ({ page }, use) => {
    await use((config: WalletConfig) => injectMockWallet(page, config));
  },
  mockRpc: async ({ page }, use) => {
    await use((options?: RpcOptions) => interceptRpc(page, options));
  },
  cspViolations: async ({ page }, use) => {
    await page.addInitScript(() => {
      const violations: string[] = [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).__cspViolations = violations;
      document.addEventListener("securitypolicyviolation", (event) => {
        violations.push(`${event.violatedDirective} ${event.blockedURI}`);
      });
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await use(() => page.evaluate(() => (window as any).__cspViolations as string[]));
  },
});

/** Calldata of every transaction the app asked the mock wallet to send. */
export function sentTransactions(page: Page): Promise<string[]> {
  return page.evaluate(() => window.__sentTransactions);
}

export { expect };
