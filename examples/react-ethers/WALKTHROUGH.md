# Developer Walkthrough — react-ethers

A step-by-step guide to how this app integrates `@zama-fhe/react-sdk` using ethers v6.

---

## Architecture at a glance

```
page.tsx                         — wallet connect, token selector, layout
├── providers.tsx                — createConfig + ZamaProvider wiring
│   └── /api/relayer/[...path]   — Next.js proxy (keeps RELAYER_API_KEY server-side)
├── BalancesCard.tsx             — ETH / ERC-20 / confidential balance display
├── ShieldCard.tsx               — ERC-20 → confidential via useShield
├── TransferCard.tsx             — confidential → confidential
├── UnshieldCard.tsx             — confidential → ERC-20 (2-phase)
├── PendingUnshieldCard.tsx      — recover an interrupted unshield from IndexedDB
├── DelegateDecryptionCard.tsx   — grant another wallet the right to decrypt your balance
├── RevokeDelegationCard.tsx     — revoke that right
└── DecryptAsCard.tsx            — decrypt another wallet's balance (as a delegate)
```

---

## 1. Wiring the SDK (`providers.tsx`)

The app builds one SDK config and passes it to `ZamaProvider`:

```ts
// The relayer requires an absolute URL, so resolve the same-origin proxy at runtime.
// The SSR placeholder never issues requests.
const relayerProxyUrl =
  typeof window === "undefined"
    ? "http://localhost/api/relayer"
    : `${window.location.origin}/api/relayer`;

const zamaSepolia = {
  ...fheSepolia,
  relayerUrl: relayerProxyUrl,
  network: SEPOLIA_RPC_URL,
} as const;

const config = createConfig({
  chains: [zamaSepolia],
  ethereum,
  provider: new JsonRpcProvider(SEPOLIA_RPC_URL),
  relayers: { [zamaSepolia.id]: web() },
  storage: indexedDBStorage,
  permitStorage: permitDBStorage,
  onEvent,
});
```

```tsx
<ZamaProvider config={config}>{children}</ZamaProvider>
```

`createConfig` comes from `@zama-fhe/sdk/ethers`. The injected EIP-1193 wallet powers signatures and writes; the ethers `JsonRpcProvider` powers chain reads and receipt polling. `web()` is the browser FHE relayer factory from `@zama-fhe/sdk/web`.

`storage` and `permitStorage` use separate IndexedDB instances here for clarity, but sharing one is safe — the SDK namespaces the keys internally (and defaults `permitStorage` to `storage` when omitted).

### Relayer proxy (`/api/relayer/[...path]/route.ts`)

`relayerUrl` must be an **absolute** URL. The SDK validates it with `new URL(relayerUrl)` — no base argument — so a bare path like `/api/relayer` is rejected before any request is made. Deriving it from `window.location.origin` at runtime keeps the app working on whatever port or host it happens to be served from.

```
Browser → http://localhost:3002/api/relayer/v2/keyurl
                   ↓
Next.js API route → RELAYER_URL/v2/keyurl  (+ x-api-key header if set)
                   ↓
                 https://relayer.testnet.zama.org/v2/keyurl
```

The `v2/` prefix comes from the SDK, not from the proxy.

The proxy defaults to the public Sepolia testnet relayer. No `RELAYER_URL` or `RELAYER_API_KEY` is required for testnet.

### Wallet reactivity

`ZamaProvider` stores wallet-scoped state. To avoid cross-account state leaks, the provider is remounted on wallet switch:

```ts
const [walletKey, setWalletKey] = useState(0);

// On accountsChanged: bump walletKey → ZamaProvider remounts with fresh ethers adapter state.
// refSeededRef guards against spurious events fired by some wallets before
// eth_accounts resolves on page load.
```

---

## 2. Wallet connect (`page.tsx`)

Four screens, driven by `isInitializing`, `address`, and `chainId` state:

| Screen            | Condition               | What's shown                                     |
| ----------------- | ----------------------- | ------------------------------------------------ |
| 0 — Initializing  | `isInitializing`        | Blank (prevents flash of Screen 1 on remount)    |
| 1 — No wallet     | `!address`              | "Connect Wallet" button                          |
| 2 — Wrong network | `address && !isSepolia` | "Switch to Sepolia" button (+ error if rejected) |
| 3 — Main UI       | `address && isSepolia`  | All operation cards                              |

Screen 0 covers the brief re-initialization that follows a ZamaProvider remount (wallet switch or chain change). Without it, the UI flashes "Connect Wallet" for one render cycle even though the wallet is still connected.

`wallet_switchEthereumChain` is called on two explicit user actions only: clicking "Switch to Sepolia" on Screen 2, or during the connect flow. There is no automatic switch on page load. If the wallet does not know Sepolia (error code 4902), `wallet_addEthereumChain` is called as a fallback. If the user rejects the switch, the screen stays on Screen 2 and shows a "Could not switch" message. The `chainChanged` event updates the UI automatically when the user switches in their wallet.

---

## 3. Token selection (`page.tsx`)

Registered token pairs are fetched from the on-chain `WrappersRegistry` contract via `useListPairs`:

```ts
const { data: pairsData, isPending: isRegistryPending } = useListPairs({ metadata: true });
```

`metadata: true` fetches name, symbol, and decimals for both the underlying ERC-20 and the confidential wrapper in a single call — no separate `useMetadata` calls needed. The first valid pair is auto-selected:

```ts
useEffect(() => {
  if (validPairs.length > 0 && selectedTokenAddress === null) {
    setSelectedTokenAddress(validPairs[0].confidentialTokenAddress);
  }
}, [validPairs, selectedTokenAddress]);
```

**EthersSigner compat (`normalizePair`)**: `useListPairs` returns objects that may have spread an ethers `Result`. `Result` named fields (`tokenAddress`, `confidentialTokenAddress`, `isValid`) are non-enumerable prototype getters — they survive direct access but are lost after a spread. `normalizePair` reads named fields first and falls back to numeric index access (`t[0]`, `t[1]`, `t[2]`) for the ethers case. This is an ethers v6 interop quirk; viem does not require the fallback.

**Token-dependent hooks live in `SelectedTokenPanel`**: hooks such as `useHasPermit`, `useConfidentialBalance`, and operation cards are mounted only after a real registry token is selected. This avoids passing placeholder zero addresses into SDK hooks.

**`actionsDisabled`** is `!isSepolia` inside `SelectedTokenPanel` — the component only renders once a token exists.

---

## 4. Shield (`ShieldCard.tsx`)

```ts
const shield = useShield({ address: tokenAddress }, { onSuccess });
shield.mutate({
  amount: parsedAmount,
  approvalStrategy: "exact",
  onApprovalSubmitted: () => setPhase("approve"),
  onShieldSubmitted: () => setPhase("submit"),
});
```

`useShield` owns the approval + wrap flow. The SDK automatically routes through ERC-1363 `transferAndCall` when supported, or through approve + wrap otherwise. `approvalStrategy: "exact"` approves exactly the shielded amount while leaving USDT-style reset handling and transaction routing inside the SDK.

---

## 5. Confidential Transfer (`TransferCard.tsx`)

```ts
const transfer = useConfidentialTransfer({ address: tokenAddress }, { onSuccess });
transfer.mutate({ to: recipient, amount: parsedAmount, onEncryptComplete: () => setStep(2) });
```

Two phases: encrypting the amount locally (step 1), then submitting the transaction (step 2). `onEncryptComplete` fires between them so the UI can update the button label.

---

## 6. Unshield (`UnshieldCard.tsx`)

```ts
const unshield = useUnshield(tokenAddress, { onSuccess });
```

For ERC-7984 tokens the wrapper IS the token, so `tokenAddress === wrapperAddress`.

Unshield is a 2-phase on-chain operation:

- **Phase 1**: Submit the unwrap transaction. `onFinalizing` fires when Phase 1 is mined and Phase 2 is about to start.
- **Phase 2**: Finalization transaction.

The SDK saves the pending state automatically, so it survives a tab close between the two phases (see [Handle interrupted unshields](../../docs/gitbook/src/guides/unshield-tokens.md#4-handle-interrupted-unshields)). See §"Pending unshield" below.

---

## 7. Pending unshield recovery (`PendingUnshieldCard.tsx`)

If the user closes the tab between Phase 1 and Phase 2, the pending state is persisted in IndexedDB automatically by `WrappedToken`. On next load:

```ts
const { data: pendingTxHash } = usePendingUnshield(tokenAddress);
// → non-null: show a "Finalize" button
const resume = useResumeUnshield(tokenAddress, { onSuccess });
resume.mutate({ unwrapTxHash: pendingTxHash });
```

`usePendingUnshield` and the unshield/resume mutations share a query key, so finalizing automatically clears the pending state — no manual save/load/clear wiring needed.

---

## 8. Delegation

Three cards cover the full delegation lifecycle.

### Grant access (`DelegateDecryptionCard.tsx`)

```ts
const delegate = useDelegateDecryption(tokenAddress, { onSuccess });
delegate.mutate({
  delegateAddress,
  expirationDate: noExpiry ? undefined : new Date(expirationInput),
  // Without an expiration date, the SDK grants permanent access
});
```

The ACL contract enforces a minimum expiry of **1 hour** from now. Anything shorter is rejected at the UI level before the wallet is prompted.

Checking **All confidential contracts** passes `WILDCARD_CONTRACT` instead of the token address. One grant then covers every confidential contract, including ones deployed later:

```ts
import { WILDCARD_CONTRACT } from "@zama-fhe/sdk";

const delegateAll = useDelegateDecryption(WILDCARD_CONTRACT);
```

The delegate can still only read what the owner can read on each contract.

### Revoke access (`RevokeDelegationCard.tsx`)

```ts
const revoke = useRevokeDelegation(tokenAddress, { onSuccess });
revoke.mutate({ delegateAddress });
```

Token grants and the all-contracts grant are separate. Revoking a token's grant doesn't end access that comes from the all-contracts grant: revoke that one with `useRevokeDelegation(WILDCARD_CONTRACT)`.

### Decrypt on behalf of (`DecryptAsCard.tsx`)

Shows the delegation status after the user submits the owner address:

```ts
const delegationStatus = useDelegationStatus({
  contractAddress: tokenAddress,
  delegatorAddress: ownerAddress, // the owner who granted access
  delegateAddress: connectedAddress, // us
});
```

For a token, the status is also active when only the all-contracts grant covers it. A second query with `contractAddress: WILDCARD_CONTRACT` tells the card whether that grant exists.

Then decrypts:

```ts
const decryptAs = useDecryptBalanceAs(tokenAddress);
decryptAs.mutate({ delegatorAddress: ownerAddress });
```

Note: `useDecryptBalanceAs` takes the token address as its first argument. `useDelegateDecryption` and `useRevokeDelegation` take a contract address: a token or `WILDCARD_CONTRACT`. `DelegationNotFoundError` and `DelegationExpiredError` from `@zama-fhe/sdk` are used to show user-friendly error messages.

---

## 9. Balance display (`page.tsx` + `BalancesCard.tsx`)

Three balances are shown:

| Balance      | Source                         | Hook / method                                                  |
| ------------ | ------------------------------ | -------------------------------------------------------------- |
| ETH          | Direct RPC (`JsonRpcProvider`) | `useQuery` → `rpcProvider.getBalance()`                        |
| ERC-20       | Direct RPC via SDK signer      | `useQuery` → `sdk.signer.readContract(balanceOfContract(...))` |
| Confidential | Relayer decryption             | `useConfidentialBalance({ address })`                          |

**Explicit decrypt pattern**: `useConfidentialBalance` is only enabled after the user has authorized FHE decryption via an EIP-712 wallet signature (`useHasPermit({ contractAddresses })` → `useGrantPermit()`). Until then, `BalancesCard` shows a "Decrypt Balance" button rather than a balance value. This avoids blind-signing prompts on mount.

```ts
const { data: hasPermit } = useHasPermit({
  contractAddresses: token ? [token.confidentialTokenAddress] : [],
  query: { enabled: Boolean(token) },
});
// In BalancesCard: shows "Decrypt Balance" button when !hasPermit,
// otherwise shows the balance (or "Decrypting…" while loading).
```

`useConfidentialBalance` has two loading phases:

- `balance.handleQuery.isLoading` — fetching the encrypted handle from chain
- `balance.isLoading` — decrypting it via the relayer

Both are OR'd to drive the "Decrypting…" display in `BalancesCard`.

---

## 10. Amounts

All user inputs are parsed with:

```ts
// src/lib/parseAmount.ts
parseAmount(value, decimals); // wraps ethers' parseUnits — returns 0n on invalid or empty input
// (ethers' parseUnits itself throws on invalid input; parseAmount catches that and returns 0n)
```

And displayed with:

```ts
formatUnits(balance, decimals); // ethers v6
```

Never use raw `BigInt(string)` for token amounts — it ignores decimal precision.

---

## 11. Notes

### `||` not `??` for `NEXT_PUBLIC_*` env vars

Next.js replaces unset `NEXT_PUBLIC_*` variables with an **empty string** at build time, not `undefined`. The nullish coalescing operator (`??`) treats `""` as a valid value and would use it as the RPC URL, causing a runtime `UrlRequiredError`:

```ts
// ✗ Wrong — empty string passes through ?? and becomes the RPC URL
export const SEPOLIA_RPC_URL = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL ?? SEPOLIA_RPC_DEFAULT;

// ✓ Correct — || treats empty string as falsy and falls back to the default
export const SEPOLIA_RPC_URL = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || SEPOLIA_RPC_DEFAULT;
```

---

## 12. E2E tests

Tests use Playwright with a mock EIP-1193 provider injected via `page.addInitScript` (see `e2e/fixtures.ts`). No wallet extension or real network is needed.

- `mockWallet` — injects `window.ethereum` with configurable `eth_accounts`, `eth_requestAccounts`, and `eth_chainId`; exposes `window.__emitChainChanged(chainId)` to simulate wallet network switches
- `mockRpc` — intercepts Sepolia RPC calls, returns static responses; `eth_call → "0x"` so `useMetadata` fails gracefully and `actionsDisabled` stays true
- `_autoMockRelayer` — Playwright `auto` fixture (applied to every test automatically) that aborts all `/api/relayer/**` requests; no real network calls to the Zama relayer in CI

```bash
npm run test:e2e   # starts dev server and runs all specs
```
