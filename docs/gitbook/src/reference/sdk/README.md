# Overview

**Welcome to the SDK reference!**

API reference for the core `@zama-fhe/sdk` package. Each page documents a single class or utility with constructor options, methods, properties, and working code examples.

## Where to go next

🟨 Go to [**ZamaSDK**](ZamaSDK.md) for the main entry point — creates tokens, manages sessions, and coordinates the relayer and signer.

🟨 Go to [**Token**](Token.md) for the base ERC-7984 confidential token operations — balance decryption, transfers, operator approvals.

🟨 Go to [**WrappedToken**](WrappedToken.md) for ERC-7984 ERC-20 wrapper operations — shield, unshield, allowance.

🟨 Go to [**VaultClient**](VaultClient.md) for confidential ERC-4626 vaults: `defineVault`, `defineVaultGroup`, `createVaultClient`, batched deposits and redemptions, batch reads, claims and quits, for a vault on its own or a group that hides which vault you chose.

🟨 Go to [**StakingClient**](StakingClient.md) for confidential staking pools: `defineStakingPool`, `createStakingClient`, stakes, unstakes and batch reads.

🟨 Go to [**web() transport**](RelayerWeb.md) for browser-side FHE encryption via bundled WASM.

🟨 Go to [**node() transport**](RelayerNode.md) for server-side FHE operations in Node.js.

🟨 Go to [**Network presets**](network-presets.md) for pre-configured contract addresses on Sepolia, Mainnet, and Hardhat.

🟨 Go to [**Errors**](errors.md) for the full list of SDK error types and codes.

## Help center

Ask technical questions, discuss with the community, or report a bug.

- [Community forum](https://community.zama.org/)
- [Discord channel](https://discord.com/invite/zama)
- [Open an issue](https://github.com/zama-ai/sdk/issues) on the SDK repository
