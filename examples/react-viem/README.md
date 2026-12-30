# Sepolia Confidential Token Quickstart — react-viem

Next.js 16 example app demonstrating how to integrate `@zama-fhe/react-sdk` with
[viem v2](https://viem.sh/) on Sepolia testnet.

Covers: connect wallet, shield ERC-20 → confidential, confidential transfer, unshield, grant/revoke/use delegation, pending unshield recovery.

## Stack

- **Next.js 16** (App Router, Webpack — Turbopack not yet supported with WASM)
- **React 19** + **viem v2** (`isAddress`, `parseAbi`, `parseUnits`, `formatUnits`, `createPublicClient`, `createWalletClient`)
- **TanStack Query v5** for async state
- **@zama-fhe/react-sdk** — `ZamaProvider`, `useShield`, `useConfidentialBalance`, `useUnshield`, `useDelegateDecryption`, etc.
- **@zama-fhe/sdk** — `createConfig` (root), the Sepolia preset (`/chains`), `ViemProvider` / optional `ViemSigner` (`/viem`), and the `web()` relayer factory (`/web`)
- **Next.js relayer proxy** — routes browser relayer requests through `/api/relayer` so API credentials stay server-side

## Setup

```bash
cp .env.example .env.local
# No changes needed for Sepolia testnet — defaults are pre-configured.
# Set RELAYER_URL + RELAYER_API_KEY in .env.local only if using a private relayer.

npm install
npm run dev
```

If you copied this app from the repository's `beta` or `alpha` branch, its code may need a newer SDK than the version in `package.json`. Install the prerelease that matches the branch, for example for `alpha`:

```bash
npm install @zama-fhe/sdk@alpha @zama-fhe/react-sdk@alpha
```

Open [http://localhost:3000](http://localhost:3000) and connect MetaMask (or any EIP-1193 wallet) on **Sepolia**.

If your wallet is on the wrong network, the app shows a message — switch to Sepolia manually in your wallet.

## Environment variables

| Variable                      | Required | Description                                                                         |
| ----------------------------- | -------- | ----------------------------------------------------------------------------------- |
| `RELAYER_URL`                 | No       | Relayer base URL, no `/v2` suffix. Defaults to `https://relayer.testnet.zama.org`.  |
| `RELAYER_API_KEY`             | No       | API key added as `x-api-key` header by the proxy. Not required for Sepolia testnet. |
| `NEXT_PUBLIC_SEPOLIA_RPC_URL` | No       | Sepolia RPC override. Defaults to the public PublicNode endpoint.                   |

## Running e2e tests

```bash
npm run test:e2e        # runs Playwright (starts the dev server automatically)
```

Tests mock `window.ethereum` and the Sepolia RPC — no wallet or real network required.

## Architecture at a glance

See [WALKTHROUGH.md](WALKTHROUGH.md) for a full developer walkthrough.
