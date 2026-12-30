---
title: GenericProvider
description: Interface that all provider adapters must implement for chain reads and unsigned transaction preparation.
---

# GenericProvider

Interface that all provider adapters must implement for chain reads and unsigned transaction preparation. You only need this if you are building a custom provider -- otherwise use [ViemProvider](./ViemProvider.md), [EthersProvider](./EthersProvider.md), or the wagmi `createConfig` which builds one internally.

## Import

```ts
import type { GenericProvider } from "@zama-fhe/sdk";
```

## Definition

```ts
interface GenericProvider {
  getChainId(): Promise<number>;
  readContract(config: ReadContractConfig): Promise<unknown>;
  waitForTransactionReceipt(hash: Hex): Promise<TransactionReceipt>;
  getBlockTimestamp(chainId?: number): Promise<bigint>;
  prepareTransaction(args: {
    from: Address;
    calldata: WriteContractConfig;
    nonce?: number;
    gasLimit?: bigint;
    fees?: { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint };
  }): Promise<Hex>;
}
```

## Usage with `createConfig`

Pass a custom provider to the generic `createConfig` from `@zama-fhe/sdk`:

```ts
import { createConfig, ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { node } from "@zama-fhe/sdk/node";
import { sepolia } from "@zama-fhe/sdk/chains";

const config = createConfig({
  chains: [sepolia],
  provider: myCustomProvider,
  storage: memoryStorage,
  relayers: { [sepolia.id]: node() },
});
const sdk = new ZamaSDK(config);
```

## Implementing a custom provider

```ts
import type { GenericProvider } from "@zama-fhe/sdk";

class MyProvider implements GenericProvider {
  async getChainId() {
    /* ... */
  }
  async readContract(config) {
    /* ... */
  }
  async waitForTransactionReceipt(hash) {
    /* ... */
  }
  async getBlockTimestamp(chainId) {
    /* ... */
  }
  async prepareTransaction(args) {
    /* ... */
  }
}
```

## Methods

### getChainId

```ts
getChainId(): Promise<number>
```

Return the chain ID this provider is connected to.

### readContract

```ts
readContract(config: ReadContractConfig): Promise<unknown>
```

Execute a read-only contract call. `ReadContractConfig` contains `address`, `abi`, `functionName`, `args`, and an optional `chainId`. Without `chainId`, read the provider's current chain. With one, `WagmiProvider` reads that chain through wagmi. `ViemProvider` and `EthersProvider` are bound to one chain and throw `ConfigurationError` for another. A custom provider must do one or the other, never answer from the wrong chain.

### multicall

```ts
multicall?(params: {
  calls: readonly ReadContractConfig[];
  chainId?: number;
}): Promise<MulticallReturnType<typeof calls>>
```

Optional. Run many reads in one Multicall3 call, on `chainId` when given, and return the results in call order. One reverted read rejects the whole call, and each call's own `chainId` is ignored. `ViemProvider`, `EthersProvider` and `WagmiProvider` implement it, including on chains with no deployed Multicall3. Leave it out of a custom provider and the SDK reads one call at a time with `readContract`.

### waitForTransactionReceipt

```ts
waitForTransactionReceipt(hash: Hex): Promise<TransactionReceipt>
```

Poll for a transaction receipt by hash. For a reverted transaction, return its receipt or throw [`TransactionRevertedError`](errors.md#transactionrevertederror); SDK write methods treat both as a revert. They report any other failure here that is not a `ZamaError`, such as a timeout, as [`TransactionOutcomeUnknownError`](errors.md#transactionoutcomeunknownerror). A direct call gets the provider's own error.

If the wait follows a transaction that the user sped up, set `transactionHash` on the receipt to the mined hash. The SDK then returns it as `txHash` and resumes an interrupted unshield from it, so `getTransactionReceipt` must accept it. Without it, the SDK keeps the submitted hash.

### getTransactionReceipt

```ts
getTransactionReceipt?(hash: Hex): Promise<TransactionReceipt | null>
```

Optional. Return the receipt of a mined transaction, or `null` when it is not mined, without waiting. `ViemProvider`, `EthersProvider` and `WagmiProvider` implement it; `WagmiProvider` also asks the connected wallet. `getPendingUnshield()` and `resumeUnshield()` use it to check saved unshields. Leave it out of a custom provider and the SDK waits for the receipt for at most 5 seconds instead; `resumeUnshield()` then throws `UnwrapNotMinedError`.

### getBlockTimestamp

```ts
getBlockTimestamp(chainId?: number): Promise<bigint>
```

Return the timestamp of the latest block, on `chainId` when given, with the same rules as `readContract`.

### prepareTransaction

```ts
prepareTransaction(args: {
  from: Address;
  calldata: WriteContractConfig;
  nonce?: number;
  gasLimit?: bigint;
  fees?: { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint };
}): Promise<Hex>
```

Build a fully populated, RLP-encoded unsigned EIP-1559 transaction without signing or broadcasting it. The provider reads the chain ID and fills any omitted nonce, gas limit, or fee values from chain state.

## Related

- [ViemProvider](./ViemProvider.md) -- viem implementation
- [EthersProvider](./EthersProvider.md) -- ethers implementation
- [GenericSigner](./GenericSigner.md) -- wallet authority interface
- [Configuration guide](../../guides/configuration.md) -- full setup walkthrough
