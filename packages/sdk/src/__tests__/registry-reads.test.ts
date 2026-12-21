import {
  type Address,
  type Hex,
  createPublicClient,
  custom,
  encodeAbiParameters,
  zeroAddress,
} from "viem";
import { ConfigurationError } from "../errors";
import { readConfidentialTokenAddressContract as readWithEthers } from "../ethers/contracts";
import { describe, expect, test } from "../test-fixtures";
import { readConfidentialTokenAddressContract as readWithViem } from "../viem/contracts";

const REGISTRY = "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address;
const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const C_TOKEN = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;

const v1Answer = (isValid: boolean, address: Address) =>
  encodeAbiParameters([{ type: "bool" }, { type: "address" }], [isValid, address]);
const v2Answer = (address: Address) => encodeAbiParameters([{ type: "address" }], [address]);

/** Reads the registry through each adapter, with `answer` as the raw `eth_call` result. */
const adapters = {
  viem: (answer: Hex) =>
    readWithViem(
      createPublicClient({
        transport: custom({
          request: async ({ method }) => {
            if (method !== "eth_call") {
              throw new Error(`unexpected ${method}`);
            }
            return answer;
          },
        }),
      }),
      REGISTRY,
      TOKEN,
    ),
  ethers: (answer: Hex) => readWithEthers({ call: async () => answer }, REGISTRY, TOKEN),
};

describe.each(Object.entries(adapters))("%s readConfidentialTokenAddressContract", (_, read) => {
  test("returns an upgraded registry's answer, the zero address when none is registered", async () => {
    await expect(read(v2Answer(C_TOKEN))).resolves.toBe(C_TOKEN);
    await expect(read(v2Answer(zeroAddress))).resolves.toBe(zeroAddress);
  });

  test("throws instead of returning the valid flag of a registry that is not upgraded", async () => {
    await expect(read(v1Answer(true, C_TOKEN))).rejects.toThrow(ConfigurationError);
  });
});
