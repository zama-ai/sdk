---
title: Network presets
description: Pre-configured chain objects and legacy network configs for supported networks.
---

# Network presets

## Chain objects (recommended)

Import pre-configured chain objects from `@zama-fhe/sdk/chains`. Each chain includes contract addresses, relayer URLs, chain IDs, and an `id` alias for use in relayer config keys.

```ts
import {
  sepolia,
  mainnet,
  polygon,
  polygonAmoy,
  hoodi,
  bscTestnet,
  hardhat,
  anvil,
} from "@zama-fhe/sdk/chains";
```

### Available chains

| Chain         | Chain ID   | Network                 |
| ------------- | ---------- | ----------------------- |
| `mainnet`     | `1`        | Ethereum Mainnet        |
| `polygon`     | `137`      | Polygon Mainnet         |
| `sepolia`     | `11155111` | Sepolia Testnet         |
| `polygonAmoy` | `80002`    | Polygon Amoy Testnet    |
| `hoodi`       | `560048`   | Hoodi Testnet           |
| `bscTestnet`  | `97`       | BNB Smart Chain Testnet |
| `hardhat`     | `31337`    | Local Hardhat node      |
| `anvil`       | `31337`    | Alias for `hardhat`     |

### What each chain includes

Each chain object implements the `FheChain` interface:

| Field                                       | Type                              | Description                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                        | `number`                          | Chain identifier                                                                                                                                                                                                                                                                                                                                                                             |
| `gatewayChainId`                            | `number`                          | Chain ID of the gateway                                                                                                                                                                                                                                                                                                                                                                      |
| `relayerUrl`                                | `string`                          | Default relayer endpoint for this network                                                                                                                                                                                                                                                                                                                                                    |
| `network`                                   | `EIP1193Provider \| string`       | RPC URL or EIP-1193 provider for the SDK's FHE reads of the host chain. Hosted presets use a free public RPC. See [Override the RPC](#override-the-rpc)                                                                                                                                                                                                                                      |
| `aclContractAddress`                        | `Address`                         | ACL contract address                                                                                                                                                                                                                                                                                                                                                                         |
| `kmsContractAddress`                        | `Address`                         | KMS contract address                                                                                                                                                                                                                                                                                                                                                                         |
| `inputVerifierContractAddress`              | `Address`                         | Input verifier contract address                                                                                                                                                                                                                                                                                                                                                              |
| `protocolConfigContractAddress`             | `Address`                         | Required. `ProtocolConfig` contract address. The chain must be on protocol v0.14+, or permit requests fail with [`UnifiedPermitNotSupportedError`](errors.md#unifiedpermitnotsupportederror).                                                                                                                                                                                                |
| `verifyingContractAddressDecryption`        | `Address`                         | EIP-712 verifying contract for decrypt operations                                                                                                                                                                                                                                                                                                                                            |
| `verifyingContractAddressInputVerification` | `Address`                         | EIP-712 verifying contract for encrypt operations                                                                                                                                                                                                                                                                                                                                            |
| `keyVerification`                           | `FheKeyVerification \| undefined` | Where the relayer's FHE public key and CRS are checked: `{ contract }`, the `KMSGeneration` address on an Ethereum host chain, or `{ chain }`, the Ethereum chain holding it for other host chains (`polygon` uses `mainnet`, `polygonAmoy` and `bscTestnet` use `sepolia`).                                                                                                                 |
| `registryAddress`                           | `Address \| undefined`            | Token wrapper registry contract address (undefined for chains without a deployed registry, e.g. Hardhat and Polygon Amoy)                                                                                                                                                                                                                                                                    |
| `tokenListUrl`                              | `string \| undefined`             | URL of the chain's [Token Lists](https://tokenlists.org) file of confidential tokens. Set on Mainnet, Sepolia and BNB Smart Chain Testnet. `listPairs` reads it. `undefined` on Polygon, Hoodi, Hardhat and Polygon Amoy, which publish no list: `listPairs` throws `ConfigurationError` there. Registry lookups still work on Polygon and Hoodi; Hardhat and Polygon Amoy have no registry. |
| `vaultRouterAddress`                        | `Address \| undefined`            | Optional. The multi-vault router, one per chain. A multi-vault join of a [`defineVaultGroup`](VaultClient.md#definevaultgroup) group goes through it. Set it on a custom chain to join multi-vault groups there.                                                                                                                                                                             |
| `executorAddress`                           | `Address \| undefined`            | TFHEExecutor contract address (cleartext mode only, undefined for real FHE chains)                                                                                                                                                                                                                                                                                                           |
| `auth`                                      | `Auth \| undefined`               | Relayer authentication. Required for the Zama-hosted **mainnet** relayer (Ethereum, Polygon); leave unset on the shared Zama testnet relayer (Sepolia, Polygon Amoy, BNB Smart Chain Testnet), which needs no key.                                                                                                                                                                           |
| `kmsSignerPrivateKey`                       | `Hex \| undefined`                | KMS signer private key for EIP-712 verification (cleartext mode)                                                                                                                                                                                                                                                                                                                             |
| `inputSignerPrivateKey`                     | `Hex \| undefined`                | Input signer private key for EIP-712 verification (cleartext mode)                                                                                                                                                                                                                                                                                                                           |

Every custom chain needs `protocolConfigContractAddress`, including in cleartext mode. The field is `ProtocolConfigContractAddress` in Go and `protocol_config_contract_address` in Rust. Without it, TypeScript reports a type error, and the daemon behind the Go and Rust clients rejects the configuration.

A custom real-FHE chain also needs `keyVerification`, with a `KMSGeneration` contract on it (directly, or on the `{ chain }` it points to). Otherwise `createConfig` throws a `ConfigurationError`. A chain with a preset's id and ACL takes the preset's value. A chain spread from a preset keeps the preset's value, so set your own deployment's when you change its contracts.

### Usage with `createConfig`

Pass chain objects in the `chains` array and use `chain.id` as relayer keys:

```ts
import { createConfig } from "@zama-fhe/sdk/viem";
import { web } from "@zama-fhe/sdk/web";
import { sepolia, mainnet } from "@zama-fhe/sdk/chains";

const config = createConfig({
  chains: [sepolia, mainnet],
  publicClient,
  walletClient,
  relayers: { [sepolia.id]: web(), [mainnet.id]: web() },
});
```

Per-chain overrides (e.g. `relayerUrl`, `network`) are set by spreading the chain preset in the `chains` array. The chain object provides all contract addresses automatically.

### Override the RPC

The SDK reads the host chain through two RPCs. The provider you pass to `createConfig` (a viem `publicClient`, an ethers provider or a wagmi config) serves token reads, such as balances and allowances. The chain's `network` serves the FHE reads: the FHEVM contracts' configuration and the ACL and delegation checks for each decryption request. The presets for hosted networks set `network` to a free public RPC, such as `https://ethereum-sepolia-rpc.publicnode.com` for `sepolia`.

That default works for a quick test. For a backend, production traffic, or a delegation flow, set `network` to your own RPC, usually the same one your provider uses:

- A shared public RPC can rate-limit the ACL check, which then throws [`RpcRateLimitError`](errors.md#rpcratelimiterror).
- An RPC that lags behind the chain can miss a recent delegation grant, and delegated decryption throws [`DelegationNotPropagatedError`](errors.md#delegationnotpropagatederror) until it catches up.

```ts
import { sepolia, type FheChain } from "@zama-fhe/sdk/chains";

const mySepolia = {
  ...sepolia,
  network: "https://sepolia.infura.io/v3/YOUR_KEY",
} as const satisfies FheChain;
```

Pass `mySepolia` in `chains` and key `relayers` by `mySepolia.id`.

### Browser apps

When using the keyed **mainnet** relayer, proxy requests through your backend so the API key never reaches the client (the Sepolia testnet relayer needs no key, so this is mainnet-only). Override `relayerUrl` in the chain definition:

```ts
import { sepolia, type FheChain } from "@zama-fhe/sdk/chains";

const mySepolia = {
  ...sepolia,
  relayerUrl: "https://your-app.com/api/relayer/11155111",
} as const satisfies FheChain;
```

### Server apps

On the server, use `node()` and [set `network` to your own RPC](#override-the-rpc). `node()` also accepts an optional [options object](RelayerNode.md#parameters) for per-client tuning.

### Local development

Use the `hardhat` chain with a `cleartext()` relayer:

```ts
import { createConfig } from "@zama-fhe/sdk/viem";
import { cleartext } from "@zama-fhe/sdk";
import { hardhat } from "@zama-fhe/sdk/chains";

const config = createConfig({
  chains: [hardhat],
  publicClient,
  walletClient,
  relayers: { [hardhat.id]: cleartext() },
});
```

### Multiple networks

Support multiple networks by listing them in the `chains` array:

```ts
import { createConfig } from "@zama-fhe/react-sdk/wagmi";
import { web } from "@zama-fhe/sdk/web";
import { sepolia, mainnet, type FheChain } from "@zama-fhe/sdk/chains";

const mySepolia = { ...sepolia, relayerUrl: "/api/relayer/11155111" } as const satisfies FheChain;
const myMainnet = { ...mainnet, relayerUrl: "/api/relayer/1" } as const satisfies FheChain;

const config = createConfig({
  chains: [mySepolia, myMainnet],
  wagmiConfig,
  relayers: { [mySepolia.id]: web(), [myMainnet.id]: web() },
});
```

## Legacy preset configs (removed)

The legacy `SepoliaConfig`, `MainnetConfig`, and `HardhatConfig` objects are no longer exported from `@zama-fhe/sdk`. Use the chain presets from `@zama-fhe/sdk/chains` with `createConfig` instead:

```ts
// Before (removed)
// import { SepoliaConfig, MainnetConfig } from "@zama-fhe/sdk";

// After
import { sepolia, mainnet } from "@zama-fhe/sdk/chains";
```

## Registry addresses

{% hint style="info" %}
`hardhat` and `polygonAmoy` have no registry address by default. Pass one via `registryAddresses` when creating a [WrappersRegistry](./WrappersRegistry.md), or set `registryAddress` on the chain definition. To list pairs there, also set `tokenListUrl` on the chain or pass `tokenListUrls`.
{% endhint %}

## Related

- [WrappersRegistry](./WrappersRegistry.md): high-level registry query API
- [Configuration guide](../../guides/configuration.md): full chains, relayers, signer, and storage setup
- [ZamaSDK](./ZamaSDK.md): SDK constructor reference
