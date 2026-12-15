import { describe, test, expect } from "../../test-fixtures";
import type { Address } from "viem";

import { getConfidentialTokenAddressContract } from "../wrappers-registry";

const REGISTRY = "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address;
const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;

describe("Registry contract builders", () => {
  test("getConfidentialTokenAddressContract", () => {
    const config = getConfidentialTokenAddressContract(REGISTRY, TOKEN);
    expect(config.address).toBe(REGISTRY);
    expect(config.functionName).toBe("getConfidentialTokenAddress");
    expect(config.args).toEqual([TOKEN]);
  });
});
