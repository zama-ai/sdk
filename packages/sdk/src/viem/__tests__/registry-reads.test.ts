import { describe, test, expect } from "../../test-fixtures";
import { type Address, type PublicClient, zeroAddress } from "viem";
import { ConfigurationError } from "../../errors";
import { readConfidentialTokenAddressContract } from "../contracts";

const REGISTRY = "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address;
const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const C_TOKEN = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;

/** A client whose registry answers decode to `answer` with the v2 ABI. */
const clientAnswering = (answer: Address) =>
  ({ readContract: async () => answer }) as unknown as PublicClient;

describe("readConfidentialTokenAddressContract", () => {
  test("returns an upgraded registry's answer", async () => {
    await expect(
      readConfidentialTokenAddressContract(clientAnswering(C_TOKEN), REGISTRY, TOKEN),
    ).resolves.toBe(C_TOKEN);
    await expect(
      readConfidentialTokenAddressContract(clientAnswering(zeroAddress), REGISTRY, TOKEN),
    ).resolves.toBe(zeroAddress);
  });

  test("throws instead of returning the valid flag of a registry that is not upgraded", async () => {
    const v1Answer = `0x${"0".repeat(39)}1` as Address;

    await expect(
      readConfidentialTokenAddressContract(clientAnswering(v1Answer), REGISTRY, TOKEN),
    ).rejects.toThrow(ConfigurationError);
  });
});
