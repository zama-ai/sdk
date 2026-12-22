# Confidential Token Quickstart (react-wagmi)

Next.js 16 example app demonstrating how to integrate `@zama-fhe/react-sdk` with
[wagmi v3](https://wagmi.sh/) on every network the SDK ships a chain preset for. A network
picker switches the wallet between them; nothing else in the app changes per chain.

Covers: connect wallet (browser wallet, or a Dynamic-backed connect dialog with WalletConnect for a Safe), pick a network, shield ERC-20 → confidential, confidential transfer, unshield, grant/revoke/use delegation, pending unshield recovery, confidential vault deposits and redemptions.

The connected app has three tabs:

- **Tokens**: balances, shield, confidential transfer, unshield and pending unshield recovery for the selected token. The core of the SDK.
- **Delegation**: grant, revoke and use decryption delegation for the selected token.
- **Vaults**: deposit into and redeem from a confidential ERC-4626 vault with `@zama-fhe/react-sdk/vaults`. The top of the tab shows your shares in every vault and every batch still in progress, with one view per batch state: cancel, settle a late batch, claim, take a canceled amount back. The Deposit and Redeem boxes below hold the chosen vault's forms. The joined batches live in localStorage. It implements the [Building a vault UI](../../docs/gitbook/src/guides/vaults/building-a-ui.md) guide. Set each network's vaults in `.env.local` (`NEXT_PUBLIC_<NETWORK>_VAULTS`) to use it; with several, a picker chooses the vault.

This app replaces the former `example-bnb`, `example-hoodi`, `example-polygon-amoy` and `example-zenith` apps, which were copies of it pinned to one chain each.

## Networks

| Network           | Chain ID   | Transport         | Gas token                                                  | Listed when                  |
| ----------------- | ---------- | ----------------- | ---------------------------------------------------------- | ---------------------------- |
| Sepolia (default) | `11155111` | `web()` via proxy | Sepolia ETH, any public faucet                             | always                       |
| BNB Testnet       | `97`       | `web()` via proxy | tBNB, [faucet](https://www.bnbchain.org/en/testnet-faucet) | always                       |
| Hoodi · Cleartext | `560048`   | `cleartext()`     | Hoodi ETH, [faucet](https://hoodi-faucet.pk910.de)         | always                       |
| Ethereum          | `1`        | `web()` via proxy | ETH                                                        | `MAINNET_RELAYER_URL` is set |
| Polygon           | `137`      | `web()` via proxy | POL                                                        | `POLYGON_RELAYER_URL` is set |

The table lives in [`src/lib/networks.ts`](src/lib/networks.ts). Each row pairs a viem chain with the matching preset from `@zama-fhe/sdk/chains` (protocol addresses, registry, public RPC) and a few flags: the transport, the explorer, whether the test tokens can be minted from the app, and the Vaults tab's batchers.

**Cleartext rows** run against a _cleartext_ FHEVM deployment: a stand-in for the full FHE stack where the "encrypted" values are stored in cleartext on-chain and there is no relayer or KMS. They exist to integrate and test the SDK on chains without the full protocol. Do not use them for anything real. Hoodi publishes no token list, so its token tab lists no tokens.

**Mainnet rows** are hidden until the server has a relayer URL for them (see [Mainnet access](#mainnet-access)). Nothing points at mainnet by default.

Token pairs on every network come from the on-chain `WrappersRegistry` at runtime; no token addresses are hardcoded. On testnets, the underlying mock tokens expose `mint(address,uint256)`, which the **Mint** button calls.

**Custom environment.** `NEXT_PUBLIC_ZAMA_ENV=custom` adds a second Zama deployment on Sepolia to the picker, configured from the `NEXT_PUBLIC_ZAMA_*` variables (see `.env.example`). Used internally; you can ignore it.

## Stack

- **Next.js 16** (App Router, Webpack; Turbopack not yet supported with WASM)
- **React 19** + **wagmi v3** + **viem v2**
- **Dynamic** (optional): `@dynamic-labs-sdk/client` and `@dynamic-labs-sdk/evm`, Dynamic's headless SDK in connect-only mode: it supplies the wallet catalogue and the connect step (browser wallets + WalletConnect, which is how a Safe pairs from the Safe web app). A wagmi connector of the app's own wraps the authorized wallet, so wagmi alone owns the session
- **TanStack Query v5** for async state
- **@zama-fhe/react-sdk**: `ZamaProvider`, `useConfidentialBalance`, `useShield`, `useUnshield`, `useDelegateDecryption`, etc.
- **@zama-fhe/react-sdk/vaults**: `useDeposit`, `useRedeem`, `useOpenBatches`, `useBatch`, `useClaim`, `useQuit`, `useFinalize`; `defineVault` from `@zama-fhe/sdk/vaults` describes the vault (`defineVaultGroup` describes a group of several, see the walkthrough)
- **@zama-fhe/react-sdk/wagmi**: `createConfig` adapter for wagmi signer/provider wiring
- **@zama-fhe/sdk/web**: browser FHE worker transport via `web()`, routed through the local Next.js proxy (`/api/relayer/<network>`)
- **@zama-fhe/sdk** `cleartext()`: transport for the cleartext deployments, no relayer involved

## Setup

```bash
cp .env.example .env.local
# No changes needed for the testnets: defaults are pre-configured.
# For the Dynamic connect dialog (WalletConnect, Safe), set NEXT_PUBLIC_DYNAMIC_ENVIRONMENT_ID.

npm install
npm run dev
```

Open [http://localhost:3004](http://localhost:3004) and connect a wallet.

- With `NEXT_PUBLIC_DYNAMIC_ENVIRONMENT_ID` set, **Connect Wallet** opens a connect dialog that
  lists the wallets in Dynamic's catalogue. Pick a browser wallet, or **WalletConnect** and paste
  the pairing code into the Safe web app to connect a Safe. The connection is wallet-only (no
  Dynamic sign-in or SIWE signature). In the Dynamic dashboard, set the environment to
  connect-only, allow this app's origin, and keep a WalletConnect project ID.
- Without it, the app connects MetaMask (or any EIP-1193 browser wallet) through wagmi's
  injected connector.

If the wallet is on a chain the app does not support, the app shows a **Choose a Network** screen. A chain that is in the table but that the deployment has no relayer for (mainnet, until you configure one) gets the same screen with a note on how to run the app with a relayer. Picking a network asks the wallet to switch, and to add the chain first if the wallet does not know it (Hoodi, typically). Once connected, the same picker sits above the tabs.

## Passkey account

On Sepolia, the connect screen also offers **Use a passkey account**. It connects an ERC-4337 smart account (EntryPoint v0.8) owned by a passkey in your browser, and the whole app (shield, transfer, unshield, decrypt) then runs as that account. Messages and typed data are signed with the passkey as ERC-7739 signatures, which the account accepts through ERC-1271.

- **Your browser wallet pays the gas.** There is no bundler or paymaster: the app asks your browser wallet (MetaMask or any EIP-1193 wallet) for its account and has it submit each passkey-signed UserOperation to the EntryPoint (`handleOps`). The passkey account never needs ETH. The wallet must be on Sepolia; the app asks it to switch.
- **The same passkey comes back on reload.** The first connect creates a passkey; its credential ID and public key (nothing secret) are kept in localStorage, so the account address stays the same. Clearing site data creates a new passkey and a new account.
- **Networks.** A network offers the option when its row in [`src/lib/networks.ts`](src/lib/networks.ts) sets `passkeyFactory`, the `TestAccountFactory` from [`contracts/src/mocks/SmartAccounts.sol`](../../contracts/src/mocks/SmartAccounts.sol). Only Sepolia sets it. The connector is [`src/lib/passkeyConnector.ts`](src/lib/passkeyConnector.ts). It works in both connection modes, with or without `NEXT_PUBLIC_DYNAMIC_ENVIRONMENT_ID`, but the gas payer is always the injected browser wallet (`window.ethereum`), also in Dynamic mode.

The account contract and factory are test contracts, not audited wallets. Use the passkey account for testnet funds only.

## Mainnet access

Ethereum and Polygon mainnet appear in the picker only when you give the server a relayer for them. The public testnet relayer does not serve mainnet, so a self-run instance has two options:

1. **A Zama relayer API key.** Set `MAINNET_RELAYER_URL=https://relayer.mainnet.zama.org` and `MAINNET_RELAYER_API_KEY` to a key from the [API key request form](https://docs.zama.org/protocol/sdk/guides/relayer-api-keys). Keys are issued after manual review.
2. **A self-hosted relayer.** To get access to the relayer for self-hosting, contact [support@zama.ai](mailto:support@zama.ai). Then set `MAINNET_RELAYER_URL` to your relayer, no key needed. A relayer needs ETH and $ZAMA on the Gateway chain.

Without one of these the wallet can still connect to mainnet, but the app hides the network, because every encrypt and decrypt request would fail. A wallet that switches to mainnet anyway sees the **Choose a Network** screen with these two options spelled out.

The browser downloads the FHE public key and CRS straight from the storage the relayer's `keyurl` names. The SDK does that on the page thread, before it starts its encrypt worker, so the storage origin has to be in the page's Content Security Policy or every encryption fails. The server reads it for you: `src/lib/relayers.ts` asks each enabled relayer's `/v2/keyurl`, with its API key, and `src/proxy.ts` adds the origins it names to the policy. The answer is cached for an hour; if a relayer does not answer, the server logs a warning and asks again a minute later.

## Environment variables

All server-side variables are read by the proxy only and never reach the browser.

| Variable                             | Required           | Description                                                                                                                                                           |
| ------------------------------------ | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MAINNET_RELAYER_URL`                | No                 | Enables Ethereum mainnet. Bare relayer host, no `/v2` suffix. Unset hides the network; there is no fallback.                                                          |
| `MAINNET_RELAYER_API_KEY`            | No                 | Added as `x-api-key` by the proxy. Needed for the Zama-hosted mainnet relayer, not for a self-hosted one.                                                             |
| `POLYGON_RELAYER_URL`                | No                 | Same for Polygon mainnet.                                                                                                                                             |
| `POLYGON_RELAYER_API_KEY`            | No                 | Same for Polygon mainnet.                                                                                                                                             |
| `SEPOLIA_RELAYER_URL`                | No                 | Defaults to the public testnet relayer `https://relayer.testnet.zama.org`, which needs no key.                                                                        |
| `SEPOLIA_RELAYER_API_KEY`            | No                 | Only for a private Sepolia relayer.                                                                                                                                   |
| `BNB_TESTNET_RELAYER_URL`            | No                 | Same for BNB Testnet.                                                                                                                                                 |
| `BNB_TESTNET_RELAYER_API_KEY`        | No                 | Only for a private BNB Testnet relayer.                                                                                                                               |
| `SEPOLIA_CUSTOM_RELAYER_URL`         | Custom             | Relayer of the custom environment. No default: the custom environment is hidden while unset.                                                                          |
| `SEPOLIA_CUSTOM_RELAYER_API_KEY`     | No                 | Only for a custom-environment relayer that needs a key.                                                                                                               |
| `ENABLED_NETWORKS`                   | No                 | Comma-separated table keys to offer, e.g. `mainnet,sepolia`. Unset offers every network the server can serve. `sepolia` also covers the custom environment's Sepolia. |
| `NEXT_PUBLIC_ZAMA_ENV`               | No                 | `custom` adds a custom environment whose Sepolia uses the `NEXT_PUBLIC_ZAMA_*` protocol contracts, offered next to Sepolia itself.                                    |
| `NEXT_PUBLIC_ZAMA_*`                 | Custom             | Gateway chain ID and protocol contract addresses of the custom environment. See `.env.example`.                                                                       |
| `NEXT_PUBLIC_REGISTRY_ADDRESS`       | Custom             | Wrapper registry of the custom environment, which usually has no registry deployment.                                                                                 |
| `NEXT_PUBLIC_DYNAMIC_ENVIRONMENT_ID` | No                 | Environment ID from the Dynamic dashboard. Enables the Dynamic connect dialog; unset = injected connector only.                                                       |
| `NEXT_PUBLIC_COMMIT_SHA`             | No                 | Commit shown in the footer. Vercel's `VERCEL_GIT_COMMIT_SHA` is used when this is unset.                                                                              |
| `NEXT_PUBLIC_SOURCE_REPO_URL`        | No                 | Repository the footer links to. Defaults to `https://github.com/zama-ai/sdk`; a fork must set its own.                                                                |
| `NEXT_PUBLIC_<NETWORK>_RPC_URL`      | No                 | RPC override per network: `SEPOLIA`, `BNB_TESTNET`, `HOODI`, `MAINNET`, `POLYGON`.                                                                                    |
| `NEXT_PUBLIC_<NETWORK>_VAULTS`       | For the Vaults tab | Vaults per network, same keys as the RPC overrides: `0xDeposit:0xRedeem` per vault, comma-separated. Several vaults add a vault picker; none shows a setup hint.      |

Earlier versions of this app, and the per-chain apps it replaces, read `RELAYER_URL`, `RELAYER_API_KEY`, `NEXT_PUBLIC_AMOY_RPC_URL` and `NEXT_PUBLIC_BSC_TESTNET_RPC_URL`. Those names are no longer read: a stale `.env.local` silently falls back to the public testnet relayer, so rename them to the per-network names above. `CSP_CONNECT_SRC` and `RELAYER_PROXY_ALLOWED_ORIGINS` are no longer read either: the server reads each relayer's key storage from its `keyurl`, and the proxy compares the request's `Origin` with the host the browser asked for.

## Relayer proxy

Relayer traffic for `web()` networks goes through `src/app/api/relayer/[network]/[...path]/route.ts`, following the pattern in the [SDK authentication guide](https://docs.zama.org/protocol/sdk/beta/guides/authentication). The route looks the network up in [`src/lib/relayers.ts`](src/lib/relayers.ts), adds the API key server-side, forwards only the headers the SDK sends and the relayer routes it calls (plus their job polling paths), and:

- returns `404` for a network it has no upstream for (never a default relayer),
- returns `403` when the host in the request's `Origin` is not the one the browser asked for: `X-Forwarded-Host` behind a reverse proxy, else `Host`. Only hosts are compared, so a TLS terminator in front of the app needs no setting,
- never logs request bodies, which carry user addresses and handles.

Rate limiting belongs at the hosting layer; a public deployment that adds its own API key should add it.

`GET /api/networks` returns `{ enabled, custom }`: the networks the server can serve, and those it also serves in the custom environment. The picker lists both.

## Hosting

The app is built to be hosted as-is, with the user's browser wallet doing all signing and the proxy the only server-side code. What a deployment gets:

- **Security headers.** `src/proxy.ts` sets a per-request Content Security Policy on every page: scripts need the request's nonce, `connect-src` is limited to this origin, the RPCs of the networks in the table, the hosts of their token lists and the relayers' key storage, `worker-src 'self' blob:` and `'wasm-unsafe-eval'` are what the FHE runtime needs, and `frame-ancestors 'none'` blocks framing. The policy governs the page and the workers it spawns; the SDK downloads the FHE key on the page thread, so the server adds the key storage each relayer's `keyurl` names to `connect-src` (see [Mainnet access](#mainnet-access)). `next.config.ts` adds `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and HSTS. There are no third-party scripts, fonts or analytics. With `NEXT_PUBLIC_DYNAMIC_ENVIRONMENT_ID` set, the policy additionally allows Dynamic's API and wallet catalogue, WalletConnect's relay and verification iframes, and wallet icons from Dynamic's icon host. Dynamic's headless SDK renders no UI, so styles stay nonce-only in production either way. HSTS covers the app's own host only, so a copy on an apex domain does not pin its subdomains, and the policy does not upgrade `http://` requests, so an RPC override on a private `http://` node keeps working.
- **Mainnet banner.** A wallet on Ethereum or Polygon mainnet sees a banner saying transactions move real funds.
- **Deployed commit in the footer.** The footer links the source repository (`NEXT_PUBLIC_SOURCE_REPO_URL`) and the commit the build was made from (`NEXT_PUBLIC_COMMIT_SHA`, filled from `VERCEL_GIT_COMMIT_SHA` on Vercel), so anyone can check what they are running.
- **Pinned dependencies.** `package.json` pins exact versions and the lockfile is committed; `npm ci` installs exactly what was reviewed.
- **Network subset.** `ENABLED_NETWORKS=mainnet,sepolia` offers only those rows; the proxy refuses the rest. An unknown key stops the server at boot (`src/instrumentation.ts`), so a typo cannot silently hide a network.

To host on Vercel: import the repository, set the root directory to `examples/react-wagmi`, and set `MAINNET_RELAYER_URL`, `MAINNET_RELAYER_API_KEY` and `ENABLED_NETWORKS`. Use a relayer key with its own quota, and add a per-IP rate limit on `/api/relayer/*` in the hosting layer (a Vercel Firewall rate-limit rule, say): the origin check stops other sites' pages from using the proxy, not scripted abuse. Vercel deploys every push to the production branch by default; to deploy from tags instead, turn automatic Git deployments off (`"git": { "deploymentEnabled": false }` in a `vercel.json`, or the project's Git settings) and deploy a checked-out tag with `vercel deploy --prod`.

A `.env.local` on your own machine is enough to run the same app yourself (see [Setup](#setup) and [Mainnet access](#mainnet-access)).

## Adding a network

1. Add a row to `networks` in `src/lib/networks.ts`: the viem chain, the `@zama-fhe/sdk/chains` preset, the transport, the explorer, the flags, and `vaults` (`vaultsFromEnv("NEXT_PUBLIC_<KEY>_VAULTS", process.env.NEXT_PUBLIC_<KEY>_VAULTS)`; write the variable name in full so Next.js inlines it).
2. For a `relayer` network, add an upstream entry in `src/lib/relayers.ts` (and the env vars it reads).
3. If the suite should cover it, add the chain to `NETWORKS` in `e2e/fixtures.ts`.

## Running e2e tests

```bash
npm run test:e2e        # runs Playwright (starts its own dev server; port 3004 must be free)
```

Tests mock `window.ethereum` and the RPC of the network under test, and abort every relayer request, so no wallet or real network is required. The suite forces the injected-wallet stack (`NEXT_PUBLIC_DYNAMIC_ENVIRONMENT_ID` cleared), since the Dynamic connect dialog needs Dynamic's API. `dynamicConnector.spec.ts` covers the Dynamic path below the dialog: it drives the connector in the test process with a fake WalletConnect wallet (the chains a session approved, a wallet's own chain switch, a closed session), so it needs no page, Dynamic account or paired phone. The config enables the Ethereum mainnet row with an unreachable relayer URL so the picker and the mainnet feature flags are covered.

With `CI` set, Playwright builds the app and runs the suite against `next start` instead of the dev server, because the production CSP is stricter than the development one (no `'unsafe-eval'`, no inline styles). `security.spec.ts` checks the headers and that the app loads without a CSP violation; encryption is not exercised, since every relayer call is aborted. `allowlist.spec.ts` covers `ENABLED_NETWORKS` by loading the relayer table in the test process, since the server under test runs with it unset, and with `CI` set it also checks that `next start` refuses to boot on an unknown key, and the key storage lookup. `security.spec.ts` also checks that the storage origin a stub relayer (`e2e/stub-relayer.mjs`) returns from `/v2/keyurl` lands in the page's `connect-src`. `tabs.spec.ts` covers the tabs and the Vaults setup hint, and `vaults-env.spec.ts` covers parsing `NEXT_PUBLIC_<NETWORK>_VAULTS`. No test renders a configured vault: that needs a deployed vault and a relayer.

## Architecture at a glance

See [WALKTHROUGH.md](WALKTHROUGH.md) for a full developer walkthrough.
