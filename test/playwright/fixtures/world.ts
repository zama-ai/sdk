// oxlint-disable no-empty-pattern
/* eslint-disable react-hooks/rules-of-hooks */
/**
 * One isolated chain per Playwright worker, one fresh account per user.
 *
 * The `anvil-node` web server deploys the contracts once. Each worker copies
 * that chain state into its own anvil, so workers run in parallel. Each test
 * runs between a snapshot and a revert of its worker's chain.
 *
 * Faults are injected only at production interfaces: the wallet account, the
 * `RelayerSDK` backend and the app's storage.
 */
import { test as base } from "@playwright/test";
import {
  type Address,
  type FheChain,
  type GenericStorage,
  type RelayerConfig,
  type RelayerSDK,
  type WrappedToken,
  ZamaSDK,
} from "@zama-fhe/sdk";
import { anvil } from "@zama-fhe/sdk/chains";
import { cleartext } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  http,
  parseUnits,
  publicActions,
  UserRejectedRequestError,
  walletActions,
} from "viem";
import { generatePrivateKey, privateKeyToAccount, toAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import deployments from "../../../contracts/deployments.json" with { type: "json" };
import { NODE_ANVIL_PORT, WORLD_ANVIL_BASE_PORT } from "./constants";

/** Underlying ERC-20 and its confidential wrapper, by symbol. */
export const TOKENS = {
  USDT: { underlying: deployments.USDT, wrapper: deployments.cUSDT },
  USDC: { underlying: deployments.erc20, wrapper: deployments.cToken },
  ERC1363: { underlying: deployments.ERC1363, wrapper: deployments.cERC1363 },
} as Record<"USDT" | "USDC" | "ERC1363", { underlying: Address; wrapper: Address }>;

export type TokenSymbol = keyof typeof TOKENS;

const DECIMALS = 6;
export const units = (whole: number | string) => parseUnits(String(whole), DECIMALS);

const erc20Abi = [
  {
    type: "function",
    name: "mint",
    stateMutability: "nonpayable",
    inputs: [
      { name: "account", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

/** Fault switches. Each `*Next` fault fires once, on the next matching call. */
export class Faults {
  #relayer = new Map<string, Error>();
  #signatures = 0;

  /** The relayer refuses the next call to `method` (e.g. `decryptPublicValuesWithSignatures`). */
  refuseNextRelayer(method: keyof RelayerSDK, error = new Error(`relayer refused ${method}`)) {
    this.#relayer.set(method, error);
  }

  /** The relayer answers the next call to `method` with an unexpected HTTP status, as `@fhevm/sdk` reports it. */
  failNextRelayer(method: keyof RelayerSDK, status: number) {
    const error = Object.assign(new Error(`relayer answered HTTP ${status}`), {
      name: "RelayerResponseStatusError",
      status,
    });
    this.refuseNextRelayer(method, error);
  }

  /** The relayer times out on the next call to `method`, as `@fhevm/sdk` reports it. */
  timeOutNextRelayer(method: keyof RelayerSDK) {
    const error = Object.assign(new Error(`relayer timed out on ${method}`), {
      name: "RelayerTimeoutError",
    });
    this.refuseNextRelayer(method, error);
  }

  /** The user rejects the next `count` signature prompts in their wallet. */
  rejectNextSignatures(count = 1) {
    this.#signatures += count;
  }

  takeRelayer(method: string): Error | undefined {
    const error = this.#relayer.get(method);
    this.#relayer.delete(method);
    return error;
  }

  takeSignatureRejection(): boolean {
    if (this.#signatures === 0) return false;
    this.#signatures--;
    return true;
  }
}

function faultyRelayer(config: RelayerConfig, faults: Faults): RelayerConfig {
  return {
    type: config.type,
    createRelayer: (...args) => {
      const relayer = config.createRelayer(...args);
      return new Proxy(relayer, {
        get(target, prop) {
          const value = Reflect.get(target, prop, target);
          if (typeof value !== "function" || typeof prop !== "string") return value;
          return (...params: unknown[]) => {
            const fault = faults.takeRelayer(prop);
            if (fault) return Promise.reject(fault);
            return value.apply(target, params);
          };
        },
      });
    },
  };
}

/** A device's saved data, as the app's storage keeps it. */
export class DeviceStorage implements GenericStorage {
  readonly #entries = new Map<string, unknown>();

  async get<T = unknown>(key: string): Promise<T | null> {
    return (this.#entries.get(key) as T) ?? null;
  }

  async set<T = unknown>(key: string, value: T): Promise<void> {
    this.#entries.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.#entries.delete(key);
  }

  /** Every saved entry becomes unreadable, as data written by another app or SDK version. */
  corrupt() {
    for (const key of this.#entries.keys()) this.#entries.set(key, "\u0000unreadable");
  }
}

export interface UserOptions {
  /** The network the user's wallet is on, when it differs from the app's chain. */
  walletChainId?: number;
}

export interface WalletPrompts {
  message: number;
  typedData: number;
  transaction: number;
}

/** An app user: their own key, wallet, storage and SDK instance. */
export class User {
  readonly address: Address;
  readonly sdk: ZamaSDK;
  /** Wallet prompts this user has seen, by kind. */
  readonly prompts: WalletPrompts = { message: 0, typedData: 0, transaction: 0 };

  constructor(
    readonly name: string,
    private readonly world: World,
    readonly privateKey: `0x${string}`,
    readonly storage: DeviceStorage,
    private readonly options: UserOptions = {},
  ) {
    const key = privateKeyToAccount(privateKey);
    this.address = key.address;
    const faults = world.faults;
    const prompt = (kind: keyof WalletPrompts) => {
      this.prompts[kind]++;
      if (faults.takeSignatureRejection()) {
        throw new UserRejectedRequestError(new Error(`${name} rejected the request`));
      }
    };
    const account = toAccount({
      address: key.address,
      signMessage: async (args) => {
        prompt("message");
        return key.signMessage(args);
      },
      signTypedData: async (args) => {
        prompt("typedData");
        return key.signTypedData(args);
      },
      signTransaction: async (tx, options) => {
        prompt("transaction");
        return key.signTransaction(tx, options);
      },
    });
    const transport = http(world.rpcUrl);
    const walletChain =
      options.walletChainId === undefined ? foundry : { ...foundry, id: options.walletChainId };
    const config = createConfig({
      chains: [world.chain],
      publicClient: createPublicClient({ chain: foundry, transport }),
      walletClient: createWalletClient({ account, chain: walletChain, transport }),
      relayers: { [world.chain.id]: faultyRelayer(cleartext(), faults) },
      storage,
    });
    this.sdk = new ZamaSDK(config);
  }

  token(symbol: TokenSymbol): WrappedToken {
    return this.sdk.createWrappedToken(TOKENS[symbol].wrapper);
  }

  /** Mints public `symbol` to this user, as the test token allows anyone to. */
  async fund(symbol: TokenSymbol, amount: bigint) {
    await this.world.mint(TOKENS[symbol].underlying, this.address, amount);
  }

  publicBalance(symbol: TokenSymbol): Promise<bigint> {
    return this.world.admin.readContract({
      address: TOKENS[symbol].underlying,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [this.address],
    });
  }

  /** What the user sees after decrypting their confidential balance. */
  confidentialBalance(symbol: TokenSymbol): Promise<bigint> {
    return this.token(symbol).balanceOf(this.address);
  }

  /** The same user after a page reload: new SDK instance, same key and storage. */
  reload(): User {
    this.sdk.terminate();
    return this.world.adopt(
      new User(this.name, this.world, this.privateKey, this.storage, this.options),
    );
  }

  /** The same account on another device: same key, its own empty storage. */
  otherDevice(): User {
    return this.world.adopt(
      new User(this.name, this.world, this.privateKey, new DeviceStorage(), this.options),
    );
  }
}

export class World {
  readonly faults = new Faults();
  readonly chain: FheChain;
  readonly admin;
  readonly #users: User[] = [];

  constructor(readonly rpcUrl: string) {
    this.chain = { ...anvil, relayerUrl: rpcUrl, network: rpcUrl };
    this.admin = createTestClient({ chain: foundry, mode: "anvil", transport: http(rpcUrl) })
      .extend(publicActions)
      .extend(walletActions);
  }

  /** A fresh account with gas, an empty memory storage and its own SDK. */
  async user(
    name: string,
    funds: Partial<Record<TokenSymbol, bigint>> = {},
    options: UserOptions = {},
  ): Promise<User> {
    const user = this.adopt(
      new User(name, this, generatePrivateKey(), new DeviceStorage(), options),
    );
    await this.admin.setBalance({ address: user.address, value: 10n ** 20n });
    for (const [symbol, amount] of Object.entries(funds))
      await user.fund(symbol as TokenSymbol, amount);
    return user;
  }

  async advanceTime(seconds: number) {
    await this.admin.increaseTime({ seconds });
    await this.admin.mine({ blocks: 1 });
  }

  /** The timestamp of the latest block, in seconds. */
  async now(): Promise<number> {
    return Number((await this.admin.getBlock()).timestamp);
  }

  adopt(user: User): User {
    this.#users.push(user);
    return user;
  }

  async mint(token: Address, to: Address, amount: bigint) {
    const [sender] = await this.admin.getAddresses();
    const hash = await this.admin.writeContract({
      account: sender!,
      chain: foundry,
      address: token,
      abi: erc20Abi,
      functionName: "mint",
      args: [to, amount],
    });
    await this.admin.waitForTransactionReceipt({ hash });
  }

  dispose() {
    for (const user of this.#users) user.sdk.terminate();
  }
}

async function startWorkerChain(port: number): Promise<ChildProcess> {
  const template = createTestClient({
    chain: foundry,
    mode: "anvil",
    transport: http(`http://127.0.0.1:${NODE_ANVIL_PORT}`),
  });
  const state = await template.dumpState();
  const child = spawn(
    "anvil",
    ["--port", String(port), "--chain-id", "31337", "--disable-code-size-limit", "--silent"],
    { stdio: "ignore" },
  );
  const client = createTestClient({
    chain: foundry,
    mode: "anvil",
    transport: http(`http://127.0.0.1:${port}`, { retryCount: 50, retryDelay: 100 }),
  });
  const exited = once(child, "exit").then(() => {
    throw new Error(`anvil on port ${port} exited before it loaded the chain state`);
  });
  exited.catch(() => {});
  try {
    await Promise.race([client.loadState({ state }), exited]);
  } catch (error) {
    child.kill();
    throw error;
  }
  return child;
}

export interface WorldWorkerFixtures {
  worldRpcUrl: string;
}

export interface WorldFixtures {
  world: World;
}

export const worldTest = base.extend<WorldFixtures, WorldWorkerFixtures>({
  worldRpcUrl: [
    async ({}, use, workerInfo) => {
      const port = WORLD_ANVIL_BASE_PORT + workerInfo.parallelIndex;
      const chain = await startWorkerChain(port);
      await use(`http://127.0.0.1:${port}`);
      if (chain.exitCode === null) {
        chain.kill();
        await once(chain, "exit");
      }
    },
    { scope: "worker", timeout: 60_000 },
  ],
  world: async ({ worldRpcUrl }, use) => {
    const world = new World(worldRpcUrl);
    const id = await world.admin.snapshot();
    await use(world);
    world.dispose();
    await world.admin.revert({ id });
  },
});

export { expect } from "@playwright/test";
