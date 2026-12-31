// No vitest import: the node e2e lane runs this file against anvil (`fake-chain.node.spec.ts`).
import {
  type Address,
  decodeFunctionData,
  encodeFunctionData,
  type EncodeFunctionDataParameters,
  getAddress,
  type Hex,
  maxUint256,
  numberToHex,
  parseAbi,
  size,
  slice,
} from "viem";
import { ERC1363_INTERFACE_ID } from "../contracts/erc165";
import { BaseSigner } from "../signer/base-signer";
import type { GenericProvider, GenericSigner } from "../types";

const CHAIN_ID = 31337;
const ERC165_INTERFACE_ID = "0x01ffc9a7";

const abi = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)",
  "function supportsInterface(bytes4 interfaceId) view returns (bool)",
  "function transferAndCall(address to, uint256 value, bytes data) returns (bool)",
  "function underlying() view returns (address)",
  "function wrap(address to, uint256 amount) returns (bytes32)",
]);

type Contract = { kind: "erc20"; erc1363: boolean } | { kind: "wrapper"; underlying: Address };
type ContractCall = { address: Address; abi: unknown; functionName: string; args: unknown };

const revert = (reason: string) => new Error(`execution reverted: ${reason}`);

/** Decodes the call with the fake's own ABI, so a caller whose ABI differs from it fails. */
function decodeCall({ abi: callerAbi, functionName, args }: ContractCall) {
  const data = encodeFunctionData({
    abi: callerAbi,
    functionName,
    args,
  } as EncodeFunctionDataParameters);
  return decodeFunctionData({ abi, data });
}

/**
 * An in-memory chain of ERC-20s and their confidential wrappers (rate 1).
 *
 * As with a real wallet, a write that would revert now is refused before it is
 * sent. A sent write changes state once a caller waits for its receipt.
 */
export class FakeChain {
  readonly #contracts = new Map<Address, Contract>();
  readonly #balances = new Map<string, bigint>();
  readonly #allowances = new Map<string, bigint>();
  readonly #pending = new Map<Hex, () => void>();
  readonly #mined = new Map<Hex, "success" | "reverted">();
  #sent = 0;

  readonly provider: GenericProvider = {
    getChainId: async () => CHAIN_ID,
    getBlockTimestamp: async () => BigInt(Math.floor(Date.now() / 1000)),
    readContract: async (config) => this.#read(config) as never,
    waitForTransactionReceipt: async (hash) => {
      this.#mine();
      const status = this.#mined.get(hash);
      if (!status) {
        throw new Error(`fake chain: unknown transaction ${hash}`);
      }
      return { status, logs: [] };
    },
    prepareTransaction: async () => {
      throw new Error("fake chain: prepareTransaction is not supported");
    },
  };

  /** Deploys an ERC-20, with ERC-1363 support when asked, and its confidential wrapper. */
  deployPair(pair: { underlying: Address; wrapper: Address; erc1363?: boolean }): void {
    const underlying = getAddress(pair.underlying);
    this.#contracts.set(underlying, { kind: "erc20", erc1363: pair.erc1363 ?? false });
    this.#contracts.set(getAddress(pair.wrapper), { kind: "wrapper", underlying });
  }

  mint(token: Address, to: Address, amount: bigint): void {
    this.#credit(getAddress(token), getAddress(to), amount);
  }

  /** The public balance on an ERC-20, or the cleartext confidential balance on a wrapper. */
  balanceOf(token: Address, owner: Address): bigint {
    return this.#balances.get(`${getAddress(token)}:${getAddress(owner)}`) ?? 0n;
  }

  /** A wallet for `address` that sends its writes to this chain. */
  connect(address: Address): GenericSigner {
    return new FakeChainSigner(getAddress(address), (from, call) => this.#send(from, call));
  }

  #read(config: ContractCall): unknown {
    const address = getAddress(config.address);
    const contract = this.#contracts.get(address);
    const call = decodeCall(config);
    if (contract?.kind === "erc20") {
      switch (call.functionName) {
        case "balanceOf":
          return this.balanceOf(address, call.args[0]);
        case "allowance":
          return this.#allowance(address, ...call.args);
        case "supportsInterface":
          if (contract.erc1363) {
            return [ERC165_INTERFACE_ID, ERC1363_INTERFACE_ID].includes(call.args[0]);
          }
      }
    }
    if (contract?.kind === "wrapper" && call.functionName === "underlying") {
      return contract.underlying;
    }
    throw revert(`${address} has no ${call.functionName}`);
  }

  #send(from: Address, config: ContractCall): Hex {
    this.#execution(from, config);
    this.#sent++;
    const hash = numberToHex(this.#sent, { size: 32 });
    this.#pending.set(hash, () => this.#execution(from, config)());
    return hash;
  }

  #mine(): void {
    for (const [hash, execute] of this.#pending) {
      try {
        execute();
        this.#mined.set(hash, "success");
      } catch {
        this.#mined.set(hash, "reverted");
      }
    }
    this.#pending.clear();
  }

  /** Checks the call against the current state, and returns what applies it. Throws if it reverts. */
  #execution(from: Address, config: ContractCall): () => void {
    const address = getAddress(config.address);
    const contract = this.#contracts.get(address);
    const call = decodeCall(config);
    if (contract?.kind === "erc20" && call.functionName === "approve") {
      const [spender, value] = call.args;
      return () => this.#allowances.set(`${address}:${from}:${spender}`, value);
    }
    if (contract?.kind === "erc20" && contract.erc1363 && call.functionName === "transferAndCall") {
      const [to, value, data] = call.args;
      const receiver = this.#contracts.get(to);
      if (receiver?.kind !== "wrapper" || receiver.underlying !== address) {
        throw revert("ERC1363InvalidReceiver");
      }
      const recipient = size(data) < 20 ? from : getAddress(slice(data, 0, 20));
      return this.#wrapping(address, to, from, recipient, value);
    }
    if (contract?.kind === "wrapper" && call.functionName === "wrap") {
      const [to, amount] = call.args;
      const { underlying } = contract;
      const allowance = this.#allowance(underlying, from, address);
      if (allowance < amount) {
        throw revert("ERC20InsufficientAllowance");
      }
      const move = this.#wrapping(underlying, address, from, to, amount);
      return () => {
        if (allowance !== maxUint256) {
          this.#allowances.set(`${underlying}:${from}:${address}`, allowance - amount);
        }
        move();
      };
    }
    throw revert(`${address} has no ${call.functionName}`);
  }

  #wrapping(
    underlying: Address,
    wrapper: Address,
    from: Address,
    recipient: Address,
    amount: bigint,
  ): () => void {
    if (this.balanceOf(underlying, from) < amount) {
      throw revert("ERC20InsufficientBalance");
    }
    return () => {
      this.#credit(underlying, from, -amount);
      this.#credit(underlying, wrapper, amount);
      this.#credit(wrapper, recipient, amount);
    };
  }

  #allowance(token: Address, owner: Address, spender: Address): bigint {
    return this.#allowances.get(`${token}:${owner}:${spender}`) ?? 0n;
  }

  #credit(token: Address, owner: Address, amount: bigint): void {
    this.#balances.set(`${token}:${owner}`, this.balanceOf(token, owner) + amount);
  }
}

class FakeChainSigner extends BaseSigner {
  readonly #address: Address;
  readonly #send: (from: Address, call: ContractCall) => Hex;

  constructor(address: Address, send: (from: Address, call: ContractCall) => Hex) {
    super({ address, chainId: CHAIN_ID });
    this.#address = address;
    this.#send = send;
  }

  async signTypedData(): Promise<Hex> {
    throw new Error("fake chain: signTypedData is not supported");
  }

  async writeContract(call: ContractCall): Promise<Hex> {
    return this.#send(this.#address, call);
  }
}
