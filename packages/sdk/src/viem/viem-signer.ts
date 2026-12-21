import type {
  Account,
  Address,
  Abi,
  ContractFunctionArgs,
  ContractFunctionName,
  EIP1193Provider,
  WalletClient,
  Hex,
} from "viem";
import { getAddress, isAddressEqual } from "viem";
import type { writeContract } from "viem/actions";
import { ConfigurationError } from "../errors";
import type { EIP712TypedData } from "../relayer/types";
import { BaseSigner } from "../signer/base-signer";
import { eip1193Subscribe } from "../signer/eip1193-subscribe";
import { tagTelemetryAdapter } from "../telemetry";
import type { WalletAccount, WriteContractConfig } from "../types";
import { toViemTypedData } from "./typed-data";

/**
 * Configuration for {@link ViemSigner}.
 *
 * Pass `ethereum` explicitly: viem's `custom()` transport does not expose the provider's
 * `on` / `removeListener`. For automatic wallet lifecycle handling, consider using
 * `WagmiSigner` instead.
 */
export interface ViemSignerConfig {
  /** Wallet client for signing and write operations; create it with an `account` and a `chain`. */
  walletClient: WalletClient;
  /** EIP-1193 provider whose account and chain changes the signer reports. */
  ethereum?: EIP1193Provider;
}

function walletAccountFromWalletClient(walletClient: WalletClient): WalletAccount | undefined {
  if (!walletClient.account || !walletClient.chain) {
    return undefined;
  }
  const address = getAddress(walletClient.account.address);
  return { address, chainId: walletClient.chain.id };
}

/**
 * {@link GenericSigner} backed by a viem `WalletClient` for EIP-712 signing and
 * write transactions. Pass `ethereum` in {@link ViemSignerConfig} to track
 * wallet lifecycle events.
 */
export class ViemSigner extends BaseSigner {
  readonly #walletClient: WalletClient;
  readonly #ethereum?: EIP1193Provider;
  readonly #unsubscribeProvider: () => void;

  constructor(config: ViemSignerConfig) {
    super(walletAccountFromWalletClient(config.walletClient));
    this.#walletClient = config.walletClient;
    this.#ethereum = config.ethereum;
    this.#unsubscribeProvider = this.#subscribeToProvider();
  }

  /**
   * Only a JSON-RPC account follows wallet events; a local or smart account signs with
   * its own key, so it must be the reported account.
   *
   * @throws if no wallet account is connected. {@link WalletNotConnectedError}
   * @throws if a local or smart account is not the reported one. {@link ConfigurationError}
   */
  #requireAccount(operation: string): Account | Address {
    const { address } = this.requireWalletAccount(operation);
    const account = this.#walletClient.account;
    if (!account || account.type === "json-rpc") {
      return address;
    }
    if (!isAddressEqual(account.address, address)) {
      throw new ConfigurationError(
        `Cannot ${operation} as ${address}: the wallet client holds the ${account.type} account ${account.address}.`,
      );
    }
    return account;
  }

  /** Sign EIP-712 typed data (used for decrypt authorization). */
  async signTypedData(typedData: EIP712TypedData): Promise<Hex> {
    return this.#walletClient.signTypedData({
      account: this.#requireAccount("signTypedData"),
      ...toViemTypedData(typedData),
    });
  }

  /** Send a write transaction and return the tx hash. */
  async writeContract<
    const TAbi extends Abi | readonly unknown[],
    TFunctionName extends ContractFunctionName<TAbi, "nonpayable" | "payable">,
    const TArgs extends ContractFunctionArgs<TAbi, "nonpayable" | "payable", TFunctionName>,
  >(config: WriteContractConfig<TAbi, TFunctionName, TArgs>): Promise<Hex> {
    return this.#walletClient.writeContract({
      chain: this.#walletClient.chain,
      account: this.#requireAccount("writeContract"),
      ...config,
    } as Parameters<typeof writeContract>[1]);
  }

  #subscribeToProvider(): () => void {
    if (!this.#ethereum) {
      return () => {};
    }
    return eip1193Subscribe({
      provider: this.#ethereum,
      getInitialWalletAccount: () => walletAccountFromWalletClient(this.#walletClient),
      onWalletAccountChange: ({ next }) => {
        this.walletAccount.setSnapshot(next);
      },
    });
  }

  /** Unsubscribe from the EIP-1193 provider's wallet lifecycle events. */
  protected override onDispose(): void {
    this.#unsubscribeProvider();
  }
}

tagTelemetryAdapter(ViemSigner, "viem");
