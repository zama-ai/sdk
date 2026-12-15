import { zeroAddress } from "viem";
import { describe, expect, test } from "vitest";
import { chains } from "../configs";
import { assertKeyVerification, keyVerificationChain } from "../key-verification";
import { toFhevmChain } from "../to-fhevm-chain";

describe("chain presets", () => {
  test.each(Object.values(chains).map((chain) => [chain.id, chain] as const))(
    "preset %i is frozen",
    (_id, chain) => {
      expect(Object.isFrozen(chain)).toBe(true);
    },
  );

  test.each(Object.values(chains).map((chain) => [chain.id, chain] as const))(
    "preset %i has a ProtocolConfig address",
    (_id, chain) => {
      expect(chain.protocolConfigContractAddress).not.toBe(zeroAddress);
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

  // Token listing reads only the token list, so a preset with wrappers but no list
  // cannot list them. Cleartext presets (no relayer) publish no list.
  test.each(
    Object.values(chains)
      .filter((chain) => chain.registryAddress !== undefined && chain.relayerUrl !== "")
      .map((chain) => [chain.id, chain] as const),
  )("preset %i with a wrappers registry has a token list", (_id, chain) => {
    expect(chain.tokenListUrl).toMatch(/^https:\/\//);
  });
});
