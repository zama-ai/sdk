import { getAddress, isAddressEqual, type Address, type EIP1193Provider, type Hex } from "viem";
import { afterAll, describe, expect, test, vi } from "vitest";
import type { EIP712TypedData } from "../../relayer/types";
import type { GenericProvider } from "../../types";
import type { EthersSigner as EthersSignerType } from "../ethers-signer";

// Uses the real ethers BrowserProvider over a fake EIP-1193 wallet, so the
// tests see which account each request goes out for.
//
// The vmForks pool shares evaluated modules between the files of a worker, and
// ethers.test.ts mocks `ethers`. Load the signer afresh here, and drop it after,
// so neither file gets the other's `ethers`.
vi.resetModules();
const { EthersSigner } = await import("../ethers-signer");
const { WalletAccountChangedError, WalletNotConnectedError } = await import("../../errors");
const { submitTransaction } = await import("../../utils/submit-transaction");
afterAll(() => {
  vi.resetModules();
});

const A = getAddress("0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
const B = getAddress("0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
const TOKEN = getAddress("0x6666666666666666666666666666666666666666");
const CHAIN_ID = 31337;
const TX_HASH = `0x${"11".repeat(32)}` as Hex;
const SIGNATURE = `0x${"22".repeat(65)}` as Hex;

const TRANSFER_ABI = [
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

const WRITE = {
  address: TOKEN,
  abi: TRANSFER_ABI,
  functionName: "transfer",
  args: [TOKEN, 1n],
} as const;

const TYPED_DATA: EIP712TypedData = {
  domain: { name: "Test", version: "1", chainId: BigInt(CHAIN_ID), verifyingContract: TOKEN },
  types: {
    EIP712Domain: [
      { name: "name", type: "string" },
      { name: "version", type: "string" },
      { name: "chainId", type: "uint256" },
      { name: "verifyingContract", type: "address" },
    ],
    Mail: [{ name: "contents", type: "string" }],
  },
  primaryType: "Mail",
  message: { contents: "hello" },
};

interface RecordedRequest {
  method: string;
  params: readonly unknown[];
}

function createWallet(initial: Address[]) {
  let accounts: Address[] = initial;
  const requests: RecordedRequest[] = [];
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  let lastFrom: Address = A;

  async function request({ method, params = [] }: { method: string; params?: unknown[] }) {
    requests.push({ method, params });
    switch (method) {
      case "eth_accounts":
      case "eth_requestAccounts":
        return [...accounts];
      case "eth_chainId":
        return `0x${CHAIN_ID.toString(16)}`;
      case "eth_blockNumber":
        return "0x1";
      case "eth_estimateGas":
        return "0x5208";
      case "eth_sendTransaction":
        lastFrom = (params[0] as { from: Address }).from;
        return TX_HASH;
      case "eth_getTransactionByHash":
        return {
          hash: TX_HASH,
          type: "0x0",
          blockHash: null,
          blockNumber: null,
          transactionIndex: null,
          from: lastFrom,
          to: TOKEN,
          gas: "0x5208",
          gasPrice: "0x1",
          value: "0x0",
          nonce: "0x0",
          input: "0x",
          chainId: `0x${CHAIN_ID.toString(16)}`,
          r: `0x${"00".repeat(31)}01`,
          s: `0x${"00".repeat(31)}01`,
          v: "0x1b",
        };
      case "eth_signTypedData_v4":
        return SIGNATURE;
      default:
        throw new Error(`unexpected request ${method}`);
    }
  }

  const ethereum = {
    request,
    on(event: string, listener: (...args: unknown[]) => void) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(listener);
    },
    removeListener(event: string, listener: (...args: unknown[]) => void) {
      listeners.get(event)?.delete(listener);
    },
  } as unknown as EIP1193Provider;

  return {
    ethereum,
    requests,
    /** Change what `eth_accounts` returns, without emitting `accountsChanged`. */
    setAccounts(next: Address[]) {
      accounts = next;
    },
    emitAccountsChanged(next: Address[]) {
      accounts = next;
      for (const listener of listeners.get("accountsChanged") ?? []) {
        listener(next);
      }
    },
    called(method: string) {
      return requests.filter((r) => r.method === method);
    },
  };
}

type Wallet = ReturnType<typeof createWallet>;

/** Resolves once the signer reports `address`. */
function reported(signer: EthersSignerType, address: Address): Promise<void> {
  return new Promise((resolve) => {
    const unsubscribe = signer.walletAccount.subscribe(({ next }) => {
      if (next && isAddressEqual(next.address, address)) {
        queueMicrotask(() => unsubscribe());
        resolve();
      }
    });
  });
}

/** A signer over a wallet where A is connected, once it reports A. */
async function connected(): Promise<{ signer: EthersSignerType; wallet: Wallet }> {
  const wallet = createWallet([A]);
  const signer = new EthersSigner({ ethereum: wallet.ethereum });
  await reported(signer, A);
  return { signer, wallet };
}

function sentFrom(wallet: Wallet): string[] {
  return wallet
    .called("eth_sendTransaction")
    .map((r) => (r.params[0] as { from: string }).from.toLowerCase());
}

function signedAs(wallet: Wallet): string[] {
  return wallet.called("eth_signTypedData_v4").map((r) => String(r.params[0]).toLowerCase());
}

const a = A.toLowerCase();
const b = B.toLowerCase();

describe("EthersSigner with { ethereum } acts as the account it reports", () => {
  test("writeContract sends from the reported account after the wallet puts another first", async () => {
    const { signer, wallet } = await connected();
    wallet.setAccounts([B, A]);

    await expect(signer.writeContract(WRITE)).resolves.toBe(TX_HASH);
    expect(sentFrom(wallet)).toEqual([a]);
  });

  test("signTypedData signs as the reported account after the wallet puts another first", async () => {
    const { signer, wallet } = await connected();
    wallet.setAccounts([B, A]);

    await expect(signer.signTypedData(TYPED_DATA)).resolves.toBe(SIGNATURE);
    expect(signedAs(wallet)).toEqual([a]);
  });

  test("both methods throw WalletAccountChangedError when the wallet no longer gives the reported account", async () => {
    const { signer, wallet } = await connected();
    wallet.setAccounts([B]);

    for (const call of [
      () => signer.writeContract(WRITE),
      () => signer.signTypedData(TYPED_DATA),
    ]) {
      const error = await call().then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(WalletAccountChangedError);
      const changed = error as InstanceType<typeof WalletAccountChangedError>;
      expect(changed.expectedAddress.toLowerCase()).toBe(a);
      expect(changed.actualAddress.toLowerCase()).toBe(b);
    }
    expect(wallet.called("eth_sendTransaction")).toEqual([]);
    expect(wallet.called("eth_signTypedData_v4")).toEqual([]);
    expect(wallet.called("eth_requestAccounts")).toEqual([]);
  });

  test("both methods throw WalletNotConnectedError without a connect prompt when no account is left", async () => {
    const { signer, wallet } = await connected();
    wallet.setAccounts([]);

    await expect(signer.writeContract(WRITE)).rejects.toBeInstanceOf(WalletNotConnectedError);
    await expect(signer.signTypedData(TYPED_DATA)).rejects.toBeInstanceOf(WalletNotConnectedError);
    expect(wallet.called("eth_requestAccounts")).toEqual([]);
  });

  test("both methods throw WalletNotConnectedError without a connect prompt when the signer reports no account", async () => {
    const { signer, wallet } = await connected();
    const disconnected = new Promise<void>((resolve) => {
      signer.walletAccount.subscribe(({ next }) => {
        if (!next) {
          resolve();
        }
      });
    });
    wallet.emitAccountsChanged([]);
    await disconnected;

    await expect(signer.writeContract(WRITE)).rejects.toBeInstanceOf(WalletNotConnectedError);
    await expect(signer.signTypedData(TYPED_DATA)).rejects.toBeInstanceOf(WalletNotConnectedError);
    expect(wallet.called("eth_requestAccounts")).toEqual([]);
  });

  test("submitTransaction sends nothing when the wallet switched away from the checked account", async () => {
    const { signer, wallet } = await connected();
    wallet.setAccounts([B]);
    const provider = {
      waitForTransactionReceipt: async () => ({ status: "success", logs: [] }),
    } as unknown as GenericProvider;
    const noop = () => {};

    await expect(
      submitTransaction({
        operation: "transfer",
        signer,
        provider,
        config: WRITE,
        checked: { address: A, chainId: CHAIN_ID },
        emit: noop,
        logger: { debug: noop, info: noop, warn: noop, error: noop },
      }),
    ).rejects.toBeInstanceOf(WalletAccountChangedError);
    expect(wallet.called("eth_sendTransaction")).toEqual([]);
  });

  test("uses the reported account without a switch, and the new one after accountsChanged", async () => {
    const { signer, wallet } = await connected();

    await signer.writeContract(WRITE);
    await signer.signTypedData(TYPED_DATA);
    expect(sentFrom(wallet)).toEqual([a]);
    expect(signedAs(wallet)).toEqual([a]);

    const switched = reported(signer, B);
    wallet.emitAccountsChanged([B]);
    await switched;

    await signer.writeContract(WRITE);
    await signer.signTypedData(TYPED_DATA);
    expect(sentFrom(wallet)).toEqual([a, b]);
    expect(signedAs(wallet)).toEqual([a, b]);
  });

  test("writeContract works right after construction", async () => {
    const wallet = createWallet([A]);
    const signer = new EthersSigner({ ethereum: wallet.ethereum });

    await expect(signer.writeContract(WRITE)).resolves.toBe(TX_HASH);
    expect(sentFrom(wallet)).toEqual([a]);
  });
});
