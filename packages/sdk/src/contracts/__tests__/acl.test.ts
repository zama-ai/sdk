import { describe, test, expect } from "../../test-fixtures";
import type { Address } from "viem";

import { invalidateDecryptionSignaturesBeforeContract, isHandleDelegatedContract } from "../acl";

const ACL = "0x8b8b8b8b8B8B8b8B8B8b8b8b8b8B8B8B8B8b8B8b" as Address;
const DELEGATE = "0x3C3C3C3C3c3C3c3C3C3C3C3C3c3c3c3c3c3c3c3C" as Address;

describe("ACL contract builders", () => {
  test("isHandleDelegatedContract", ({ tokenAddress, userAddress }) => {
    const handle =
      "0x0000000000000000000000000000000000000000000000000000000000000001" as `0x${string}`;
    const config = isHandleDelegatedContract(ACL, userAddress, DELEGATE, tokenAddress, handle);
    expect(config.address).toBe(ACL);
    expect(config.functionName).toBe("isHandleDelegatedForUserDecryption");
    expect(config.args).toEqual([userAddress, DELEGATE, tokenAddress, handle]);
  });

  test("invalidateDecryptionSignaturesBeforeContract with an explicit past timestamp", () => {
    const config = invalidateDecryptionSignaturesBeforeContract(ACL, 1000n);
    expect(config.address).toBe(ACL);
    expect(config.functionName).toBe("invalidateDecryptionSignaturesBefore");
    expect(config.args).toEqual([1000n]);
  });

  test("invalidateDecryptionSignaturesBeforeContract with 0 (resolves to now on-chain)", () => {
    const config = invalidateDecryptionSignaturesBeforeContract(ACL, 0n);
    expect(config.address).toBe(ACL);
    expect(config.functionName).toBe("invalidateDecryptionSignaturesBefore");
    expect(config.args).toEqual([0n]);
  });
});
