import { BaseSigner, ZamaSDK, createConfig, type EIP712TypedData, type Hex } from "@zama-fhe/sdk";
import { cleartext } from "@zama-fhe/sdk/node";
import { ViemProvider } from "@zama-fhe/sdk/viem";
import {
  type TestSmartAccount,
  type TestSmartAccountOwner,
  sendTestUserOperation,
  toTestSmartAccount,
} from "@zama-fhe/test-components/smart-account";
import { type Address, encodeFunctionData, getAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import deployments from "../../../../contracts/deployments.json" with { type: "json" };
import { softwarePasskey } from "../../fixtures/software-passkey";
import { expect, nodeTest as test } from "../../fixtures/node-test";

const AMOUNT = 100n * 1_000_000n;

type Payer = Parameters<typeof sendTestUserOperation>[0]["payer"];

/** Signs permits as the smart account and sends its transactions as UserOperations paid by `payer`. */
class SmartAccountSigner extends BaseSigner {
  constructor(
    private readonly account: TestSmartAccount,
    private readonly payer: Payer,
    private readonly tamper = false,
  ) {
    super({ address: getAddress(account.address), chainId: payer.chain.id });
  }

  async signTypedData(typedData: EIP712TypedData): Promise<Hex> {
    const { EIP712Domain: _, ...types } = typedData.types as Record<string, unknown>;
    const signature = await this.account.signTypedData({ ...typedData, types } as never);
    return this.tamper ? `${signature.slice(0, -2)}00` : signature;
  }

  async writeContract(config: never): Promise<Hex> {
    const { address, value } = config as { address: Address; value?: bigint };
    return sendTestUserOperation({
      account: this.account,
      payer: this.payer,
      calls: [{ to: address, data: encodeFunctionData(config), value }],
    });
  }
}

const owners: [string, () => TestSmartAccountOwner][] = [
  ["ECDSA", () => privateKeyToAccount(generatePrivateKey())],
  ["passkey", () => softwarePasskey()],
];

for (const [label, makeOwner] of owners) {
  test(`smart account with a ${label} signer shields and decrypts its balance`, async ({
    viemClient,
    publicClient,
    chain,
    contracts,
  }) => {
    const account = await toTestSmartAccount({
      client: viemClient,
      factory: getAddress(deployments.smartAccountFactory),
      owner: makeOwner(),
    });
    await viemClient.writeContract({
      address: contracts.USDT,
      abi: [
        {
          type: "function",
          name: "mint",
          stateMutability: "nonpayable",
          inputs: [
            { name: "to", type: "address" },
            { name: "amount", type: "uint256" },
          ],
          outputs: [],
        },
      ],
      functionName: "mint",
      args: [account.address, AMOUNT],
    });

    const makeSdk = (tamper: boolean) =>
      new ZamaSDK(
        createConfig({
          chains: [chain],
          signer: new SmartAccountSigner(account, viemClient, tamper),
          provider: new ViemProvider({ publicClient }),
          relayers: { [chain.id]: cleartext() },
        }),
      );

    using sdk = makeSdk(false);
    const token = sdk.createWrappedToken(contracts.cUSDT);
    await token.shield(AMOUNT);
    expect(await token.balanceOf(account.address)).toBe(AMOUNT);

    using tamperedSdk = makeSdk(true);
    await expect(
      tamperedSdk.createToken(contracts.cUSDT).balanceOf(account.address),
    ).rejects.toThrow(/ERC-1271/);
  });
}
