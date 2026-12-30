import { describe, expect, test } from "vitest";
import { bsc, bscTestnet, chains, mainnet, sepolia } from "../configs";
import { assertKeyVerification, keyVerificationChain } from "../key-verification";
import { toFhevmChain } from "../to-fhevm-chain";

describe("chain presets", () => {
  test.each(Object.values(chains).map((chain) => [chain.id, chain] as const))(
    "preset %i is frozen",
    (_id, chain) => {
      expect(Object.isFrozen(chain)).toBe(true);
    },
  );

  test("the chains map is frozen", () => {
    expect(Object.isFrozen(chains)).toBe(true);
  });

  test.each(
    Object.values(chains)
      .filter((chain) => chain.relayerUrl !== "")
      .map((chain) => [chain.id, chain] as const),
  )("FHE preset %i names a KMSGeneration contract to verify keys against", (_id, chain) => {
    expect(() => assertKeyVerification(chain)).not.toThrow();
    const verifier = keyVerificationChain(chain) ?? chain;
    expect(toFhevmChain(verifier).fhevm.contracts.kmsGeneration?.address).toMatch(/^0x/);
  });
});

describe("bsc preset", () => {
  test("chain 56 resolves to the BNB Smart Chain mainnet protocol deployment", () => {
    expect(chains[56]).toBe(bsc);
    expect(bsc).toStrictEqual({
      id: 56,
      gatewayChainId: 261131,
      relayerUrl: "https://relayer.mainnet.zama.org",
      network: "https://bsc-rpc.publicnode.com",
      aclContractAddress: "0xf54F39596A0CADd7b6f3611053e710CC334f5bc9",
      kmsContractAddress: "0x38956e8Cf7Fd93C1EC70740b14Ba81CB75cFa06F",
      inputVerifierContractAddress: "0x0F2F81FCE830d920B83fF67BA0b3CB2F1eD05104",
      verifyingContractAddressDecryption: "0x0f6024a97684f7d90ddb0fAAD79cB15F2C888D24",
      verifyingContractAddressInputVerification: "0xcB1bB072f38bdAF0F328CdEf1Fc6eDa1DF029287",
      registryAddress: undefined,
      keyVerification: { chain: mainnet },
    });
  });

  test("maps host and gateway contracts to the fhevm chain", () => {
    expect(toFhevmChain(bsc)).toStrictEqual({
      id: 56,
      fhevm: {
        contracts: {
          acl: { address: "0xf54F39596A0CADd7b6f3611053e710CC334f5bc9" },
          inputVerifier: { address: "0x0F2F81FCE830d920B83fF67BA0b3CB2F1eD05104" },
          kmsVerifier: { address: "0x38956e8Cf7Fd93C1EC70740b14Ba81CB75cFa06F" },
          protocolConfig: undefined,
          kmsGeneration: undefined,
        },
        relayerUrl: "https://relayer.mainnet.zama.org",
        gateway: {
          id: 261131,
          contracts: {
            decryption: { address: "0x0f6024a97684f7d90ddb0fAAD79cB15F2C888D24" },
            inputVerification: { address: "0xcB1bB072f38bdAF0F328CdEf1Fc6eDa1DF029287" },
          },
        },
      },
    });
  });

  test("verifies FHE keys against the Ethereum mainnet KMSGeneration contract", () => {
    expect(keyVerificationChain(bsc)).toBe(mainnet);
    expect(toFhevmChain(mainnet).fhevm.contracts.kmsGeneration).toStrictEqual({
      address: "0xf102cC9A9D2174630c394f5b7B7D63104E348daa",
    });
  });

  test("chain 97 still resolves to the BNB Smart Chain testnet", () => {
    expect(chains[97]).toBe(bscTestnet);
    expect(bscTestnet).toStrictEqual({
      id: 97,
      gatewayChainId: 10901,
      relayerUrl: "https://relayer.testnet.zama.org",
      network: "https://bsc-testnet.bnbchain.org",
      aclContractAddress: "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36",
      kmsContractAddress: "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB",
      inputVerifierContractAddress: "0xDd378841F0125656b97818d9d371e1027Df4c424",
      verifyingContractAddressDecryption: "0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478",
      verifyingContractAddressInputVerification: "0x483b9dE06E4E4C7D35CCf5837A1668487406D955",
      registryAddress: "0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43",
      tokenListUrl: "https://registry.zama.org/tokenlist/bsc_testnet.tokenlist.json",
      keyVerification: { chain: sepolia },
    });
  });
});
