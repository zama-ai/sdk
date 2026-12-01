# Conventions

## Naming

The SDK serves any confidential contract, not only tokens, so names say which one they mean.

- **SDK-level operations use "contracts":** `contractAddress`, `contractAddresses`, generic operations such as permits and delegation, package descriptions, and README language.
- **Token-specific operations use "tokens":** `Token` / `WrappedToken`, `shield`, `unshield`, `transfer`, `balanceOf`, and the ERC-7984 and ERC-20 interfaces.
- **Public surfaces say "encrypted value", not "handle".** Public APIs and docs use `encryptedValue(s)` / `EncryptedValue` and the verbs `decryptValues`, `decryptPublicValues`, and `delegatedDecryptValues`, never `userDecrypt` or `publicDecrypt`. Keep `handle` only where it mirrors an on-chain term (ABI fragments, `isHandleDelegatedForUserDecryption`, KMS `ctHandles`). Internal code and the `@fhevm/sdk` boundary may keep `handle` and `userDecrypt`; public barrels re-export those types under the public names.
- **Key terms follow the same glossary:** `TransportKeyPair` / `generateTransportKeyPair()` and "FHE encryption key" / `fetchFheEncryptionKeyBytes()`, not `keypair` or `getPublicKey`. A rename is a clean break, with no back-compat alias.
- **User-facing docs have no Slack links or internal tool references.** Linear refs (`SDK-42`) are fine in code comments and PR titles.
- **Docs use stage gates, not calendar dates.** Write "once deployed to testnet" or "after mainnet launch", not "in Q2 2026". Release datelines in the changelog are the exception.

Hook naming rules are in [`packages/react-sdk/AGENTS.md`](../../packages/react-sdk/AGENTS.md).

## Design decisions

- **The signer is optional.** `ZamaSDK` reads the chain through the provider, so read-only flows work without a signer. Writes and user decryption need one.
- **`WrappedToken` extends `Token`.** `Token` covers any ERC-7984 token (balances, transfers, operators). `WrappedToken` adds the ERC-20 wrapper operations: `shield`, `unshield`, `unwrap`, and `allowance`.
- **Contract call builders are pure.** Functions in `packages/sdk/src/contracts/` return `{ address, abi, functionName, args }` and never send a transaction. The `/viem` and `/ethers` subpaths compose them. The `/vaults` builders are internal, because composing a join by hand can reveal the chosen vault; hosts get calls from the `prepare*` methods of `VaultClient`.
- **Framework dependencies go through `Generic*` interfaces.** Wallet, RPC, and storage are typed as `GenericSigner`, `GenericProvider`, and `GenericStorage` in the core. New framework-touching code reuses or adds a `Generic*` interface, and framework-specific code lives in an adapter subpath.
- **Every contract abstraction has a `create*` factory, and docs use it.** Use `sdk.createToken` / `sdk.createWrappedToken` for tokens and `createVaultClient(sdk)` for vaults. `createVaultClient` is standalone so the root entry doesn't pull in `/vaults`. React object hooks (`useToken`, `useVaultClient`) call the factory, never `new`. Token classes stay exported for types and `instanceof`; `VaultClient` is exported as a type only. Its methods take a `defineVault(...)` vault or a `defineVaultGroup(...)` group to join, and a batch to claim, quit, or finalize.
- **Token method parameters mirror Solidity, per method.** Argument order and names follow the contract ABI of each method, except where the SDK method does something different. Don't make them consistent across methods: callers cross-reference the Solidity source.
- **Callers never pick a backend.** `ChainRouter` routes each chain to the runtime built from its `web()`, `node()`, or `cleartext()` config, and every runtime implements `RelayerSDK`. SDK and `Token` code never branches on the runtime.

## Keeping docs consistent

One behavior is often described on several pages: a reference page, a guide, the reference page of a related hook, and the changelog. When a PR changes documented behavior, search `docs/gitbook/src/` for every page that states the old behavior and update them all. `pnpm docs:check-links` checks links and anchors, not whether the prose is still true.
