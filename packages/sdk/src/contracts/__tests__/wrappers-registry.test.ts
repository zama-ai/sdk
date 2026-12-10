import { describe, test, expect } from "../../test-fixtures";
import type { Address } from "viem";

import { getConfidentialTokenAddressContract, getTokenAddressContract } from "../wrappers-registry";

const REGISTRY = "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address;
const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const C_TOKEN = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;

describe("Registry contract builders", () => {
  test("getConfidentialTokenAddressContract", () => {
    const config = getConfidentialTokenAddressContract(REGISTRY, TOKEN);
    expect(config.address).toBe(REGISTRY);
    expect(config.functionName).toBe("getConfidentialTokenAddress");
    expect(config.args).toEqual([TOKEN]);
  });

  test("getTokenAddressContract", () => {
    const config = getTokenAddressContract(REGISTRY, C_TOKEN);
    expect(config.address).toBe(REGISTRY);
    expect(config.functionName).toBe("getTokenAddress");
    expect(config.args).toEqual([C_TOKEN]);
  });
});
