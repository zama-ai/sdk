import { BaseSigner, ZamaSDK, createConfig, type EIP712TypedData, type Hex } from "@zama-fhe/sdk";
import { cleartext } from "@zama-fhe/sdk/node";
import { ViemProvider } from "@zama-fhe/sdk/viem";
import {
  type TestSmartAccount,
  type TestSmartAccountOwner,
  sendTestUserOperation,
  toTestSmartAccount,
} from "@zama-fhe/test-components/smart-account";
import {
  type Address,
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  getAddress,
  http,
  publicActions,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import deployments from "../../../../contracts/deployments.json" with { type: "json" };
import { DEPLOYED, testErc20Abi } from "../../fixtures/deployments";
import { softwarePasskey } from "../../fixtures/software-passkey";
import { expect, worldTest as test } from "../../fixtures/world";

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
    const signature = await this.account.signTypedData(
      typedData as Parameters<TestSmartAccount["signTypedData"]>[0],
    );
    // Corrupts r but keeps the ERC-7739 envelope decodable, so verification reaches the signature check.
    const flipped = (parseInt(signature.slice(2, 4), 16) ^ 0xff).toString(16).padStart(2, "0");
    return this.tamper ? `0x${flipped}${signature.slice(4)}` : signature;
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
  test(
    `smart account with a ${label} signer shields and decrypts its balance`,
    { tag: ["@story:S-NODE-1"] },
    async ({ world }) => {
      const { chain } = world;
      const transport = http(world.rpcUrl);
      const publicClient = createPublicClient({ chain: foundry, transport });
      const payer = createWalletClient({
        account: privateKeyToAccount(generatePrivateKey()),
        chain: foundry,
        transport,
      }).extend(publicActions);
      await world.admin.setBalance({ address: payer.account.address, value: 10n ** 20n });

      const account = await toTestSmartAccount({
        client: payer,
        factory: getAddress(deployments.smartAccountFactory),
        owner: makeOwner(),
      });
      await payer.writeContract({
        address: DEPLOYED.USDT,
        abi: testErc20Abi,
        functionName: "mint",
        args: [account.address, AMOUNT],
      });

      const makeSdk = (tamper: boolean) =>
        new ZamaSDK(
          createConfig({
            chains: [chain],
            signer: new SmartAccountSigner(account, payer, tamper),
            provider: new ViemProvider({ publicClient }),
            relayers: { [chain.id]: cleartext() },
          }),
        );

      using sdk = makeSdk(false);
      const token = sdk.createWrappedToken(DEPLOYED.cUSDT);
      await token.shield(AMOUNT);
      expect(await token.balanceOf(account.address)).toBe(AMOUNT);

      using tamperedSdk = makeSdk(true);
      await expect(
        tamperedSdk.createToken(DEPLOYED.cUSDT).balanceOf(account.address),
      ).rejects.toThrow(/ERC-1271/);
    },
  );
}
