import { describe, test, expect } from "../../test-fixtures";

// ERC-20
import { symbolContract, decimalsContract } from "../erc20";

// ERC-165
import {
  ERC7984_INTERFACE_ID,
  ERC7984_WRAPPER_INTERFACE_ID,
  isConfidentialTokenContract,
  isConfidentialWrapperContract,
} from "../erc165";

// Confidential wrapper (ERC-7984 + wrap/unwrap lifecycle)
import { confidentialTotalSupplyContract, rateContract } from "../confidential-wrapper";
import { confidentialWrapperAbi } from "../../abi/confidential-wrapper.abi";

describe("ERC-20 contract builders", () => {
  test("symbolContract", ({ tokenAddress }) => {
    const config = symbolContract(tokenAddress);
    expect(config.functionName).toBe("symbol");
    expect(config.args).toEqual([]);
  });

  test("decimalsContract", ({ tokenAddress }) => {
    const config = decimalsContract(tokenAddress);
    expect(config.functionName).toBe("decimals");
    expect(config.args).toEqual([]);
  });
});

describe("ERC-165 contract builders", () => {
  test("isConfidentialTokenContract uses ERC7984_INTERFACE_ID", ({ tokenAddress }) => {
    const config = isConfidentialTokenContract(tokenAddress);
    expect(config.address).toBe(tokenAddress);
    expect(config.functionName).toBe("supportsInterface");
    expect(config.args).toEqual([ERC7984_INTERFACE_ID]);
  });

  test("isConfidentialWrapperContract uses ERC7984_WRAPPER_INTERFACE_ID", ({ tokenAddress }) => {
    const config = isConfidentialWrapperContract(tokenAddress);
    expect(config.address).toBe(tokenAddress);
    expect(config.functionName).toBe("supportsInterface");
    expect(config.args).toEqual([ERC7984_WRAPPER_INTERFACE_ID]);
  });
});

describe("Encryption contract builders", () => {
  test("confidentialTotalSupplyContract", ({ tokenAddress }) => {
    const config = confidentialTotalSupplyContract(tokenAddress);
    expect(config.functionName).toBe("confidentialTotalSupply");
    expect(config.args).toEqual([]);
  });

  test("rateContract", ({ tokenAddress }) => {
    const config = rateContract(tokenAddress);
    expect(config.functionName).toBe("rate");
  });
});

// Regression: verify confidentialWrapperAbi matches protocol-apps@71611c624ddc (post-mainnet upgrade).
// These assertions pin the wrapper interface shape: finalizeUnwrap takes a bytes32
// unwrapRequestId, unwrapAmount / unwrapRequester are exposed, and both UnwrapRequested
// and UnwrapFinalized events include the indexed unwrapRequestId topic.
describe("confidentialWrapperAbi version smoke test (protocol-apps@71611c624ddc)", () => {
  type AbiFunction = { type: string; name: string; inputs: { type: string; name: string }[] };
  type AbiEvent = { type: string; name: string; inputs: { type: string; name: string }[] };
  const fns = (confidentialWrapperAbi as unknown as AbiFunction[]).filter(
    (x) => x.type === "function",
  );
  const fn = (name: string) => fns.find((f) => f.name === name);
  const eventSignatures = (confidentialWrapperAbi as unknown as AbiEvent[])
    .filter((x) => x.type === "event")
    .map((event) => `${event.name}(${event.inputs.map((input) => input.type).join(",")})`);

  test("finalizeUnwrap first param is bytes32 unwrapRequestId (not euint64 amount)", () => {
    const f = fn("finalizeUnwrap");
    expect(f).toBeDefined();
    expect(f!.inputs[0]!.name).toBe("unwrapRequestId");
    expect(f!.inputs[0]!.type).toBe("bytes32");
  });

  test("unwrapAmount exists with bytes32 param", () => {
    const f = fn("unwrapAmount");
    expect(f).toBeDefined();
    expect(f!.inputs[0]!.type).toBe("bytes32");
  });

  test("unwrapRequester exists with bytes32 param", () => {
    const f = fn("unwrapRequester");
    expect(f).toBeDefined();
    expect(f!.inputs[0]!.type).toBe("bytes32");
  });

  test("includes upgraded unwrap event signatures in the exported wrapper ABI", () => {
    expect(eventSignatures).toContain("UnwrapRequested(address,bytes32,bytes32)");
    expect(eventSignatures).toContain("UnwrapFinalized(address,bytes32,bytes32,uint64)");
    // Guard against the legacy 2/3-arg signatures being re-introduced.
    expect(eventSignatures.filter((s) => s.startsWith("UnwrapRequested("))).toHaveLength(1);
    expect(eventSignatures.filter((s) => s.startsWith("UnwrapFinalized("))).toHaveLength(1);
  });
});
