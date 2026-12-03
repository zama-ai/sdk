import {
  type Account,
  type Address,
  type Chain,
  type Client,
  type Hash,
  type Hex,
  type JsonRpcAccount,
  type LocalAccount,
  type Transport,
  type TypedData,
  type TypedDataDefinition,
  encodeAbiParameters,
  encodeFunctionData,
  parseEventLogs,
  slice,
  zeroHash,
} from "viem";
import {
  type SmartAccount,
  type WebAuthnAccount,
  entryPoint08Abi,
  entryPoint08Address,
  getUserOperationHash,
  toPackedUserOperation,
  toSmartAccount,
} from "viem/account-abstraction";
import { readContract, waitForTransactionReceipt, writeContract } from "viem/actions";
import { hashMessage, hashTypedData, wrapTypedDataSignature } from "viem/experimental/erc7739";

const factoryAbi = [
  {
    type: "function",
    name: "createAccountECDSA",
    stateMutability: "nonpayable",
    inputs: [{ name: "signerAddr", type: "address" }],
    outputs: [{ name: "account", type: "address" }],
  },
  {
    type: "function",
    name: "createAccountWebAuthn",
    stateMutability: "nonpayable",
    inputs: [
      { name: "qx", type: "bytes32" },
      { name: "qy", type: "bytes32" },
    ],
    outputs: [{ name: "account", type: "address" }],
  },
  {
    type: "function",
    name: "getAccountECDSA",
    stateMutability: "view",
    inputs: [{ name: "signerAddr", type: "address" }],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "getAccountWebAuthn",
    stateMutability: "view",
    inputs: [
      { name: "qx", type: "bytes32" },
      { name: "qy", type: "bytes32" },
    ],
    outputs: [{ name: "", type: "address" }],
  },
] as const;

const erc7821Abi = [
  {
    type: "function",
    name: "execute",
    stateMutability: "payable",
    inputs: [
      { name: "mode", type: "bytes32" },
      { name: "executionData", type: "bytes" },
    ],
    outputs: [],
  },
] as const;

const ERC7821_BATCH_MODE = "0x0100000000000000000000000000000000000000000000000000000000000000";
const STUB_ECDSA_SIGNATURE =
  "0xfffffffffffffffffffffffffffffff0000000000000000000000000000000007aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1c";

export type TestSmartAccountOwner = LocalAccount | WebAuthnAccount;

export type TestSmartAccount = SmartAccount;

/**
 * Wraps a `TestAccountECDSA` or `TestAccountWebAuthn` contract as a viem EntryPoint v0.8 smart account.
 * Messages and typed data are signed as ERC-7739 nested signatures, which the account's ERC-1271
 * `isValidSignature` accepts.
 */
export async function toTestSmartAccount(parameters: {
  client: Client<Transport, Chain, JsonRpcAccount | LocalAccount | undefined>;
  /** Address of the deployed `TestAccountFactory`. */
  factory: Address;
  owner: TestSmartAccountOwner;
}): Promise<TestSmartAccount> {
  const { client, factory, owner } = parameters;

  const factoryCall =
    owner.type === "webAuthn"
      ? ({
          functionName: "WebAuthn",
          args: [slice(owner.publicKey, -64, -32), slice(owner.publicKey, -32)],
        } as const)
      : ({ functionName: "ECDSA", args: [owner.address] } as const);

  const address = await readContract(client, {
    address: factory,
    abi: factoryAbi,
    functionName: `getAccount${factoryCall.functionName}`,
    args: factoryCall.args,
  } as const);

  const verifierDomain = {
    name: owner.type === "webAuthn" ? "TestAccountWebAuthn" : "TestAccountECDSA",
    version: "1",
    chainId: client.chain.id,
    verifyingContract: address,
    salt: zeroHash,
  } as const;

  async function signHash(hash: Hash): Promise<Hex> {
    if (owner.type !== "webAuthn") return owner.sign!({ hash });
    const { signature, webauthn } = await owner.sign({ hash });
    // Layout read by OpenZeppelin `WebAuthn.tryDecodeAuth`.
    return encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "uint256" },
        { type: "uint256" },
        { type: "bytes" },
        { type: "string" },
      ],
      [
        slice(signature, 0, 32),
        slice(signature, 32, 64),
        BigInt(webauthn.challengeIndex ?? 0),
        BigInt(webauthn.typeIndex ?? 0),
        webauthn.authenticatorData,
        webauthn.clientDataJSON,
      ],
    );
  }

  return toSmartAccount({
    client,
    entryPoint: { abi: entryPoint08Abi, address: entryPoint08Address, version: "0.8" },

    async getAddress() {
      return address;
    },

    async getFactoryArgs() {
      return {
        factory,
        factoryData: encodeFunctionData({
          abi: factoryAbi,
          functionName: `createAccount${factoryCall.functionName}`,
          args: factoryCall.args,
        } as const),
      };
    },

    async encodeCalls(calls) {
      const executionData = encodeAbiParameters(
        [
          {
            type: "tuple[]",
            components: [
              { name: "target", type: "address" },
              { name: "value", type: "uint256" },
              { name: "callData", type: "bytes" },
            ],
          },
        ],
        [
          calls.map((call) => ({
            target: call.to,
            value: call.value ?? 0n,
            callData: call.data ?? "0x",
          })),
        ],
      );
      return encodeFunctionData({
        abi: erc7821Abi,
        functionName: "execute",
        args: [ERC7821_BATCH_MODE, executionData],
      });
    },

    async getStubSignature() {
      return STUB_ECDSA_SIGNATURE;
    },

    async signMessage({ message }) {
      return signHash(hashMessage({ message, verifierDomain }));
    },

    async signTypedData(typedData) {
      const definition = typedData as TypedDataDefinition<TypedData, string>;
      const signature = await signHash(hashTypedData({ ...definition, verifierDomain }));
      return wrapTypedDataSignature({ ...definition, signature });
    },

    async signUserOperation({ chainId = client.chain.id, ...userOperation }) {
      return signHash(
        getUserOperationHash({
          chainId,
          entryPointAddress: entryPoint08Address,
          entryPointVersion: "0.8",
          userOperation: { ...userOperation, sender: address },
        }),
      );
    },
  });
}

/**
 * Sends a UserOperation without a bundler: `payer` submits `EntryPoint.handleOps` and pays the gas.
 * Deploys the account through its factory on first use.
 *
 * @returns The `handleOps` transaction hash.
 * @throws if the account's call reverts (the EntryPoint reports it in `UserOperationEvent` instead of reverting).
 */
export async function sendTestUserOperation(parameters: {
  account: TestSmartAccount;
  payer: Client<Transport, Chain, Account>;
  calls: readonly { to: Address; data?: Hex; value?: bigint }[];
}): Promise<Hash> {
  const { account, payer, calls } = parameters;
  const userOperation = {
    sender: account.address,
    nonce: await account.getNonce(),
    ...(await account.getFactoryArgs()),
    callData: await account.encodeCalls(calls),
    callGasLimit: 2_000_000n,
    // Deploying the WebAuthn account costs about 2.3M gas.
    verificationGasLimit: 5_000_000n,
    preVerificationGas: 100_000n,
    // Zero fees make the EntryPoint ask the account for no prefund, so it needs no ETH or deposit.
    maxFeePerGas: 0n,
    maxPriorityFeePerGas: 0n,
    signature: "0x",
  } as const;
  const signature = await account.signUserOperation(userOperation);

  const hash = await writeContract(payer, {
    address: entryPoint08Address,
    abi: entryPoint08Abi,
    functionName: "handleOps",
    args: [[toPackedUserOperation({ ...userOperation, signature })], payer.account.address],
    chain: payer.chain,
    account: payer.account,
  });
  const receipt = await waitForTransactionReceipt(payer, { hash });
  const [event] = parseEventLogs({
    abi: entryPoint08Abi,
    eventName: "UserOperationEvent",
    logs: receipt.logs,
  });
  if (!event?.args.success) {
    throw new Error(`UserOperation failed in transaction ${hash}`);
  }
  return hash;
}
