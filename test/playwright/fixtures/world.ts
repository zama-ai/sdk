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
import { expect, test as base } from "@playwright/test";
import {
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
import { spawn, type ChildProcess, type ChildProcessByStdio } from "node:child_process";
import { once } from "node:events";
import type { Readable } from "node:stream";
import {
  type Address,
  createPublicClient,
  createTestClient,
  createWalletClient,
  type Hex,
  http,
  parseUnits,
  publicActions,
  UserRejectedRequestError,
  walletActions,
} from "viem";
import {
  generatePrivateKey,
  type LocalAccount,
  privateKeyToAccount,
  toAccount,
} from "viem/accounts";
import { foundry } from "viem/chains";
import { NODE_ANVIL_PORT, WORLD_ANVIL_BASE_PORT } from "./constants";
import { DEPLOYED, testErc20Abi } from "./deployments";

/** Underlying ERC-20 and its confidential wrapper, by symbol. */
export const TOKENS = {
  USDT: { underlying: DEPLOYED.USDT, wrapper: DEPLOYED.cUSDT },
  USDC: { underlying: DEPLOYED.USDC, wrapper: DEPLOYED.cUSDC },
  ERC1363: { underlying: DEPLOYED.ERC1363, wrapper: DEPLOYED.cERC1363 },
} as const;

export type TokenSymbol = keyof typeof TOKENS;

const DECIMALS = 6;
export const units = (whole: number | string) => parseUnits(String(whole), DECIMALS);

/** Relayer faults. Each fires on the next call to its method only. */
export class Faults {
  readonly #relayer = new Map<string, Error>();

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

  /** Wraps `config` so each relayer it creates fails the calls queued on these faults. */
  wrap(config: RelayerConfig): RelayerConfig {
    return {
      type: config.type,
      createRelayer: (...args) => {
        const relayer = config.createRelayer(...args);
        return new Proxy(relayer, {
          get: (target, prop) => {
            const value = Reflect.get(target, prop, target);
            if (typeof value !== "function" || typeof prop !== "string") return value;
            return (...params: unknown[]) => {
              const fault = this.#take(prop);
              if (fault) return Promise.reject(fault);
              return value.apply(target, params);
            };
          },
        });
      },
    };
  }

  #take(method: string): Error | undefined {
    const error = this.#relayer.get(method);
    this.#relayer.delete(method);
    return error;
  }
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

/** One sign-in's wallet connection: signs with the user's key, counts its prompts and rejects them on demand. */
export class WalletConnection {
  readonly account: LocalAccount;
  /** Prompts shown since this sign-in, by kind. */
  readonly prompts: WalletPrompts = { message: 0, typedData: 0, transaction: 0 };
  readonly #owner: string;
  #rejections = 0;

  constructor(owner: string, privateKey: `0x${string}`) {
    this.#owner = owner;
    const key = privateKeyToAccount(privateKey);
    this.account = toAccount({
      address: key.address,
      signMessage: async (args) => {
        this.#prompt("message");
        return key.signMessage(args);
      },
      signTypedData: async (args) => {
        this.#prompt("typedData");
        return key.signTypedData(args);
      },
      signTransaction: async (tx, options) => {
        this.#prompt("transaction");
        return key.signTransaction(tx, options);
      },
    });
  }

  /** The user rejects the next `count` prompts of this connection. */
  rejectNext(count = 1) {
    this.#rejections += count;
  }

  #prompt(kind: keyof WalletPrompts) {
    this.prompts[kind]++;
    if (this.#rejections === 0) return;
    this.#rejections--;
    throw new UserRejectedRequestError(new Error(`${this.#owner} rejected the request`));
  }
}

/** An app user: their own key, wallet, storage and SDK instance. */
export class User {
  readonly address: Address;
  readonly sdk: ZamaSDK;
  readonly wallet: WalletConnection;
  /** The transaction a receipt wait last looked up, which viem needs to recognise its replacement. */
  #awaitedTx: Hex | undefined;

  constructor(
    readonly name: string,
    private readonly world: World,
    readonly privateKey: `0x${string}`,
    readonly storage: DeviceStorage,
    private readonly options: UserOptions = {},
  ) {
    this.wallet = new WalletConnection(name, privateKey);
    const { account } = this.wallet;
    this.address = account.address;
    const transport = http(world.rpcUrl);
    const walletChain =
      options.walletChainId === undefined ? foundry : { ...foundry, id: options.walletChainId };
    const config = createConfig({
      chains: [world.chain],
      publicClient: createPublicClient({
        chain: foundry,
        pollingInterval: 100,
        transport: http(world.rpcUrl, {
          onFetchRequest: (_request, init) => {
            const { method, params } = JSON.parse(String(init.body));
            if (method === "eth_getTransactionByHash") this.#awaitedTx = params[0];
          },
        }),
      }),
      walletClient: createWalletClient({ account, chain: walletChain, transport }),
      relayers: { [world.chain.id]: world.faults.wrap(cleartext()) },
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
      abi: testErc20Abi,
      functionName: "balanceOf",
      args: [this.address],
    });
  }

  /** What the user sees after decrypting their confidential balance. */
  confidentialBalance(symbol: TokenSymbol): Promise<bigint> {
    return this.token(symbol).balanceOf(this.address);
  }

  /** Runs `send`, and speeds its first transaction up in the wallet: same nonce and call, higher fees. */
  async speedUp<T>(send: () => Promise<T>): Promise<T> {
    const { admin } = this.world;
    this.#awaitedTx = undefined;
    await admin.setAutomine(false);
    const result = send();
    result.catch(() => {});
    try {
      await expect.poll(() => this.#awaitedTx).toBeDefined();
      const tx = await admin.getTransaction({ hash: this.#awaitedTx! });
      await admin.sendRawTransaction({
        serializedTransaction: await privateKeyToAccount(this.privateKey).signTransaction({
          chainId: foundry.id,
          nonce: tx.nonce,
          to: tx.to,
          data: tx.input,
          value: tx.value,
          gas: tx.gas,
          maxFeePerGas: tx.maxFeePerGas! * 2n,
          maxPriorityFeePerGas: tx.maxPriorityFeePerGas! * 2n,
        }),
      });
    } finally {
      await admin.setAutomine(true);
      await admin.mine({ blocks: 1 });
    }
    return result;
  }

  /** The same user after a page reload: new SDK instance, same key and storage. */
  reload(): User {
    this.sdk.terminate();
    return this.world.signIn(this.name, this.privateKey, this.storage, this.options);
  }

  /** The same account on another device: same key, its own empty storage. */
  otherDevice(): User {
    return this.world.signIn(this.name, this.privateKey, new DeviceStorage(), this.options);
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

  /** A fresh account with gas, `funds` of public tokens, an empty memory storage and its own SDK. */
  async user(
    name: string,
    funds: Partial<Record<TokenSymbol, bigint>> = {},
    options: UserOptions = {},
  ): Promise<User> {
    const user = this.signIn(name, generatePrivateKey(), new DeviceStorage(), options);
    await this.admin.setBalance({ address: user.address, value: 10n ** 20n });
    for (const [symbol, amount] of Object.entries(funds))
      await user.fund(symbol as TokenSymbol, amount);
    return user;
  }

  /** Signs `name` in with `privateKey` and `storage`; the world terminates the SDK when the test ends. */
  signIn(
    name: string,
    privateKey: `0x${string}`,
    storage: DeviceStorage,
    options: UserOptions = {},
  ): User {
    const user = new User(name, this, privateKey, storage, options);
    this.#users.push(user);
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

  async mint(token: Address, to: Address, amount: bigint) {
    const [sender] = await this.admin.getAddresses();
    const hash = await this.admin.writeContract({
      account: sender!,
      chain: foundry,
      address: token,
      abi: testErc20Abi,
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
    [
      "--port",
      String(port),
      "--chain-id",
      "31337",
      "--disable-code-size-limit",
      // The dumped state is larger than anvil's 2 MB request limit.
      "--no-request-size-limit",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  try {
    await listening(child, port);
    const client = createTestClient({
      chain: foundry,
      mode: "anvil",
      transport: http(`http://127.0.0.1:${port}`),
    });
    await client.loadState({ state });
  } catch (error) {
    child.kill();
    throw error;
  }
  return child;
}

/** Resolves once `child` itself listens on `port`, so a foreign process on that port never answers for it. */
function listening(
  child: ChildProcessByStdio<null, Readable, Readable>,
  port: number,
): Promise<void> {
  const ready = `Listening on 127.0.0.1:${port}`;
  let stdout = "";
  let stderr = "";
  return new Promise((resolve, reject) => {
    const onStderr = (chunk: string) => (stderr += chunk);
    const onStdout = (chunk: string) => {
      stdout += chunk;
      if (!stdout.includes(ready)) return;
      clearTimeout(deadline);
      child.off("exit", onExit);
      child.off("error", onError);
      // Anvil logs every request once ready; reading without a listener keeps its pipes from filling.
      child.stdout.off("data", onStdout).resume();
      child.stderr.off("data", onStderr).resume();
      resolve();
    };
    const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
      clearTimeout(deadline);
      const status = signal ?? `code ${code}`;
      const reason = stderr.trim() || "no stderr";
      reject(new Error(`anvil on port ${port} exited (${status}) before listening: ${reason}`));
    };
    const onError = (error: Error) => {
      clearTimeout(deadline);
      reject(error);
    };
    const deadline = setTimeout(
      () => reject(new Error(`anvil on port ${port} printed no "${ready}" within 30 s`)),
      30_000,
    );
    child.stderr.setEncoding("utf8").on("data", onStderr);
    child.stdout.setEncoding("utf8").on("data", onStdout);
    child.once("exit", onExit);
    child.once("error", onError);
  });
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
      if (chain.exitCode === null && chain.signalCode === null) {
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
