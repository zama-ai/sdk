import type {
  Address,
  ContractAbi,
  GenericLogger,
  GenericProvider,
  Hex,
  MulticallReturnType,
  ReadContractArgs,
  ReadContractConfig,
  ReadContractReturnType,
  ReadFunctionName,
  TransactionReceipt,
  WriteContractArgs,
  WriteContractConfig,
  WriteFunctionName,
} from "@zama-fhe/sdk";
import {
  ConfigurationError,
  TransactionOutcomeUnknownError,
  TransactionRevertedError,
} from "@zama-fhe/sdk";
import {
  encodeFunctionData,
  serializeTransaction,
  TransactionReceiptNotFoundError,
  WaitForTransactionReceiptTimeoutError,
  type Abi,
  type ReplacementReason,
} from "viem";
import type { Config } from "wagmi";
import {
  getBlock,
  getChainId,
  getConnectorClient,
  getPublicClient,
  getTransactionReceipt,
  multicall,
  readContract,
} from "wagmi/actions";

/** Configuration for {@link WagmiProvider}. */
export interface WagmiProviderConfig {
  /** Wagmi `Config` — same instance passed to {@link WagmiSigner}. */
  config: Config;
  /** Receives unexpected failures of the best-effort wallet receipt probe. Silent when omitted. */
  logger?: GenericLogger;
}

/** Explicit so the unknown-outcome error can state how long the wait lasted. */
const RECEIPT_TIMEOUT_MS = 180_000;

/** EIP-1193 / JSON-RPC codes a wallet answers with when it does not implement a method. */
const UNSUPPORTED_METHOD_CODES = new Set([4200, -32601, -32004]);

/**
 * Read-only {@link GenericProvider} backed by wagmi.
 *
 * Uses the same `Config` as {@link WagmiSigner}, sharing the transport the
 * application has already configured. Pair with a {@link WagmiSigner} when
 * wallet authority is required.
 *
 * @example
 * ```ts
 * const provider = new WagmiProvider({ config: wagmiConfig });
 * const signer   = new WagmiSigner({ config: wagmiConfig });
 * ```
 */
export class WagmiProvider implements GenericProvider {
  readonly #config: Config;
  readonly #logger: GenericLogger | undefined;

  constructor(providerConfig: WagmiProviderConfig) {
    this.#config = providerConfig.config;
    this.#logger = providerConfig.logger;
  }

  async getChainId(): Promise<number> {
    return getChainId(this.#config);
  }

  async readContract<
    const TAbi extends ContractAbi,
    TFunctionName extends ReadFunctionName<TAbi>,
    const TArgs extends ReadContractArgs<TAbi, TFunctionName>,
  >(
    config: ReadContractConfig<TAbi, TFunctionName, TArgs>,
  ): Promise<ReadContractReturnType<TAbi, TFunctionName, TArgs>> {
    // wagmi routes a `chainId` to that chain's client, so the read need not be on the connected chain.
    return readContract(this.#config, config);
  }

  /**
   * Run many reads in one Multicall3 call, on `chainId`'s client. On a chain
   * whose definition names no Multicall3, such as a local Hardhat node, the
   * call carries its code.
   */
  async multicall<const TCalls extends readonly ReadContractConfig[]>(params: {
    readonly calls: TCalls;
    readonly chainId?: number;
  }): Promise<MulticallReturnType<TCalls>> {
    const { calls, chainId } = params;
    const results = await multicall(this.#config, {
      contracts: calls.map(({ chainId: _, ...call }) => call) as never,
      allowFailure: false,
      chainId,
      deployless:
        getPublicClient(this.#config, { chainId })?.chain.contracts?.multicall3 === undefined,
    });
    return results as MulticallReturnType<TCalls>;
  }

  /**
   * Races the public transport against the connected wallet: smart-contract
   * wallets such as Safe over WalletConnect answer `eth_sendTransaction` with
   * a wallet-side hash the chain never sees, so only the wallet can map it to
   * the mined receipt. A reverted transaction fails from either source.
   *
   * @throws if the transaction reverted, or the wallet cancelled it or replaced it with other calldata. {@link TransactionRevertedError}
   * @throws if no receipt arrived within the timeout. {@link TransactionOutcomeUnknownError}
   */
  async waitForTransactionReceipt(hash: Hex): Promise<TransactionReceipt> {
    const publicClient = getPublicClient(this.#config);
    if (!publicClient) {
      throw new ConfigurationError(
        "WagmiProvider.waitForTransactionReceipt: no public client configured for the active chain.",
      );
    }
    let settled = false;
    let replacement: ReplacementReason | undefined;
    try {
      // Use viem's action, not wagmi's. wagmi's throws a plain Error when the
      // receipt is reverted, so the SDK cannot tell a revert from a failed wait.
      const receipt = await Promise.race([
        publicClient.waitForTransactionReceipt({
          hash,
          timeout: RECEIPT_TIMEOUT_MS,
          onReplaced: ({ reason }) => {
            replacement = reason;
          },
        }),
        this.#pollWalletReceipt(hash, () => settled),
      ]);
      if (replacement === "cancelled" || replacement === "replaced") {
        throw new TransactionRevertedError(`Transaction ${hash} was ${replacement} by the wallet.`);
      }
      if (receipt.status === "reverted") {
        throw new TransactionRevertedError(`Transaction ${hash} reverted.`);
      }
      return receipt;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (
        error instanceof WaitForTransactionReceiptTimeoutError ||
        message.includes("could not be found") ||
        message.includes("Transaction not found")
      ) {
        throw new TransactionOutcomeUnknownError(
          `No receipt for transaction ${hash.slice(0, 10)}… within ${RECEIPT_TIMEOUT_MS / 1000}s; its outcome is unknown. ` +
            "It may still be pending (e.g. a Safe awaiting other signers), or the wallet may have returned a wallet-side hash.",
          hash,
          { cause: error },
        );
      }
      throw error;
    } finally {
      settled = true;
    }
  }

  /**
   * Return the receipt of a mined transaction, or `null` when neither the
   * public transport nor the connected wallet knows it yet. Does not wait.
   */
  async getTransactionReceipt(hash: Hex): Promise<TransactionReceipt | null> {
    const receipt = await getTransactionReceipt(this.#config, { hash }).catch((error: unknown) => {
      if (error instanceof TransactionReceiptNotFoundError) {
        return null;
      }
      throw error;
    });
    if (receipt) {
      return { logs: receipt.logs, status: receipt.status };
    }
    const client = await this.#walletClient();
    return (client && (await walletReceipt(client, hash, this.#logger))) ?? null;
  }

  // Every failure means there is no wallet to ask, so it only logs at debug level.
  #walletClient() {
    return getConnectorClient(this.#config).catch((error: unknown) => {
      this.#logger?.debug("no connected wallet to probe for receipts", { error });
      return undefined;
    });
  }

  /** Stays pending forever when no wallet is connected, so the public-transport wait alone decides. */
  async #pollWalletReceipt(hash: Hex, isSettled: () => boolean): Promise<TransactionReceipt> {
    const client = await this.#walletClient();
    if (client) {
      while (!isSettled()) {
        const receipt = await walletReceipt(client, hash, this.#logger);
        if (receipt?.status === "reverted") {
          throw new TransactionRevertedError(`Transaction ${hash} reverted.`);
        }
        if (receipt) {
          return receipt;
        }
        await new Promise((resolve) => setTimeout(resolve, client.pollingInterval));
      }
    }
    return new Promise<never>(() => {});
  }

  /** Reads `chainId` through wagmi's client for it, so it need not be the connected chain. */
  async getBlockTimestamp(chainId?: number): Promise<bigint> {
    const block = await getBlock(this.#config, { chainId });
    return block.timestamp;
  }

  async prepareTransaction<
    const TAbi extends ContractAbi,
    TFunctionName extends WriteFunctionName<TAbi>,
    const TArgs extends WriteContractArgs<TAbi, TFunctionName>,
  >(args: {
    from: Address;
    calldata: WriteContractConfig<TAbi, TFunctionName, TArgs>;
    nonce?: number;
    gasLimit?: bigint;
    fees?: { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint };
  }): Promise<Hex> {
    const publicClient = getPublicClient(this.#config);
    if (!publicClient) {
      throw new ConfigurationError(
        "WagmiProvider.prepareTransaction: no public client configured for the active chain.",
      );
    }
    const { from, calldata } = args;
    const data = encodeFunctionData({
      abi: calldata.abi as Abi,
      functionName: calldata.functionName as string,
      args: calldata.args as readonly unknown[],
    });
    // Wrap estimateGas — pre-flight revert is the high-value failure mode.
    // Skip the network round-trips entirely when the caller supplied
    // overrides — useful for custodians with their own nonce/fee managers.
    const chainIdPromise = publicClient.getChainId();
    const noncePromise =
      args.nonce !== undefined
        ? Promise.resolve(args.nonce)
        : publicClient.getTransactionCount({ address: from, blockTag: "pending" });
    const gasPromise =
      args.gasLimit !== undefined
        ? Promise.resolve(args.gasLimit)
        : (calldata.gas ??
          publicClient
            .estimateGas({ account: from, to: calldata.address, data, value: calldata.value ?? 0n })
            .catch((error: unknown) => {
              throw new TransactionRevertedError(
                `WagmiProvider.prepareTransaction: gas estimation reverted for ${calldata.functionName as string} on ${calldata.address}`,
                { cause: error },
              );
            }));
    const feesPromise = args.fees ?? publicClient.estimateFeesPerGas();
    const [chainId, nonce, gas, fees] = await Promise.all([
      chainIdPromise,
      noncePromise,
      gasPromise,
      feesPromise,
    ]);
    return serializeTransaction({
      type: "eip1559",
      chainId,
      nonce,
      to: calldata.address,
      data,
      value: calldata.value ?? 0n,
      gas,
      maxFeePerGas: fees.maxFeePerGas,
      maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    });
  }
}

/**
 * Safe answers `wallet_getCallsStatus` with its Safe transaction hash as the
 * bundle id, and WalletConnect forwards that method to the wallet while it
 * serves `eth_getTransactionReceipt` from its own RPC, so both are tried.
 * Returns `undefined` while the wallet has nothing yet.
 */
async function walletReceipt(
  client: Awaited<ReturnType<typeof getConnectorClient>>,
  hash: Hex,
  logger: GenericLogger | undefined,
): Promise<TransactionReceipt | undefined> {
  const receipt = await client
    .request({ method: "eth_getTransactionReceipt", params: [hash] })
    .catch(ignoreUnsupported("eth_getTransactionReceipt", logger));
  if (receipt) {
    return { logs: receipt.logs, status: receipt.status === "0x1" ? "success" : "reverted" };
  }
  const calls = await client
    .request({ method: "wallet_getCallsStatus", params: [hash] })
    .catch(ignoreUnsupported("wallet_getCallsStatus", logger));
  // EIP-5792 status codes: 1xx pending, 2xx confirmed, 3xx–6xx failed.
  if (!calls || calls.status < 200) {
    return undefined;
  }
  const logs = calls.receipts?.[0]?.logs;
  if (calls.status >= 300) {
    return { logs: logs ?? [], status: "reverted" };
  }
  return logs && { logs, status: "success" };
}

function ignoreUnsupported(method: string, logger: GenericLogger | undefined) {
  return (error: unknown): undefined => {
    const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
    const unsupported =
      UNSUPPORTED_METHOD_CODES.has(code as number) ||
      /unsupported|not supported|does not exist/i.test(String(message));
    if (!unsupported) {
      logger?.warn(`wallet ${method} failed`, { error });
    }
    return undefined;
  };
}
