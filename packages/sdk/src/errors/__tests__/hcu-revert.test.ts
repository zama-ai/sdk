import { encodeErrorResult, keccak256, parseAbi, toBytes } from "viem";
import { describe, expect, test } from "../../test-fixtures";
import {
  GlobalHcuRateLimitExceededError,
  HcuBlockLimitExceededError,
  HcuTransactionLimitExceededError,
  isRetryable,
  retryAfterSeconds,
} from "..";
import { matchHcuRevert } from "../hcu-revert";

const BLOCK_LIMIT = "0xad251174";
const TX_LIMIT = "0x77e3c293";
const DEPTH_LIMIT = "0xfc344870";

const globalLimit = (seconds: bigint) =>
  encodeErrorResult({
    abi: parseAbi(["error GlobalHCURateLimitExceeded(uint256 retryAfterSeconds)"]),
    args: [seconds],
  });

describe("matchHcuRevert", () => {
  test("uses the contract's delay in seconds even when the outer error only has a selector", () => {
    const raw = globalLimit(13n);
    const error = {
      message: `execution reverted: ${raw.slice(0, 10)}`,
      info: { error: { data: raw } },
    };
    const mapped = matchHcuRevert(error, "wrap");
    expect(mapped).toBeInstanceOf(GlobalHcuRateLimitExceededError);
    expect(mapped?.cause).toBe(error);
    expect(mapped?.message).toContain("13 s");
    expect(isRetryable(mapped)).toBe(true);
    expect(retryAfterSeconds(mapped)).toBe(13);
  });

  test.each([
    { data: globalLimit(0n) },
    { data: globalLimit(2n ** 53n + 1n) },
    { data: globalLimit(13n).slice(0, -2) },
    { signature: globalLimit(13n).slice(0, 10) },
    { message: "GlobalHCURateLimitExceeded" },
  ])("keeps the error retryable without inventing a delay for %o", (error) => {
    const mapped = matchHcuRevert(error, "wrap");
    expect(isRetryable(mapped)).toBe(true);
    expect(retryAfterSeconds(mapped)).toBeUndefined();
  });

  test("a contract address starting with the global selector cannot make a transaction limit retryable", () => {
    const address = globalLimit(1n).slice(0, 42);
    const error = {
      message: `Execution reverted in wrap on ${address}: unrecognized error ${TX_LIMIT}`,
      cause: { raw: TX_LIMIT },
    };
    const mapped = matchHcuRevert(error, "wrap");
    expect(mapped).toBeInstanceOf(HcuTransactionLimitExceededError);
    expect(isRetryable(mapped)).toBe(false);
  });

  test("maps viem's undecodable revert (raw + signature on a nested cause)", () => {
    // No SDK ABI carries HCULimit's errors, so viem cannot decode an errorName.
    const error = Object.assign(new Error("execution reverted"), {
      name: "ContractFunctionExecutionError",
      cause: Object.assign(new Error("reverted"), {
        name: "ContractFunctionRevertedError",
        raw: BLOCK_LIMIT,
        signature: BLOCK_LIMIT,
      }),
    });
    const mapped = matchHcuRevert(error, "wrap");
    expect(mapped).toBeInstanceOf(HcuBlockLimitExceededError);
    expect(mapped?.cause).toBe(error);
    expect(mapped?.retryable).toBe(true);
  });

  test("maps ethers' CALL_EXCEPTION carrying the revert data", () => {
    const error = Object.assign(new Error("call revert exception"), {
      code: "CALL_EXCEPTION",
      data: TX_LIMIT,
    });
    const mapped = matchHcuRevert(error, "wrap");
    expect(mapped).toBeInstanceOf(HcuTransactionLimitExceededError);
    expect(mapped?.retryable).toBe(false);
  });

  test("maps both per-transaction limits to the same error, with distinct messages", () => {
    const total = matchHcuRevert(new Error(`execution reverted: ${TX_LIMIT}`), "wrap");
    const depth = matchHcuRevert(new Error(`execution reverted: ${DEPTH_LIMIT}`), "wrap");
    expect(total).toBeInstanceOf(HcuTransactionLimitExceededError);
    expect(depth).toBeInstanceOf(HcuTransactionLimitExceededError);
    expect(depth?.message).toContain("depth");
    expect(total?.message).not.toContain("depth");
  });

  test("names the failing operation in the message", () => {
    expect(matchHcuRevert(new Error(BLOCK_LIMIT), "approve")?.message).toContain(
      "Transaction failed during approve",
    );
  });

  test.each([
    {
      name: "HCUBlockLimitExceeded",
      selector: BLOCK_LIMIT,
      ErrorClass: HcuBlockLimitExceededError,
    },
    {
      name: "HCUTransactionLimitExceeded",
      selector: TX_LIMIT,
      ErrorClass: HcuTransactionLimitExceededError,
    },
    {
      name: "HCUTransactionDepthLimitExceeded",
      selector: DEPTH_LIMIT,
      ErrorClass: HcuTransactionLimitExceededError,
    },
  ])(
    "maps $name from its selector, uppercase selector, or name",
    ({ name, selector, ErrorClass }) => {
      const upper = `0x${selector.slice(2).toUpperCase()}`;
      expect(matchHcuRevert(new Error(`execution reverted: ${selector}`), "wrap")).toBeInstanceOf(
        ErrorClass,
      );
      expect(
        matchHcuRevert(Object.assign(new Error("reverted"), { data: upper }), "wrap"),
      ).toBeInstanceOf(ErrorClass);
      expect(matchHcuRevert(new Error(`reverted with ${name}()`), "wrap")).toBeInstanceOf(
        ErrorClass,
      );
    },
  );

  test("returns null for unrelated reverts and transport failures", () => {
    expect(matchHcuRevert(new Error("execution reverted"), "wrap")).toBeNull();
    expect(matchHcuRevert(new Error("network error"), "wrap")).toBeNull();
    expect(
      matchHcuRevert(
        Object.assign(new Error("reverted"), { code: "CALL_EXCEPTION", data: "0xdeadbeef" }),
        "wrap",
      ),
    ).toBeNull();
    expect(matchHcuRevert(undefined, "wrap")).toBeNull();
  });

  // Drift guard: the hardcoded selectors must stay the keccak of the Solidity
  // signatures HCULimit reverts with, or the typed errors silently stop firing.
  test("the selectors match the HCULimit error signatures", () => {
    const selector = (signature: string) => keccak256(toBytes(signature)).slice(0, 10);
    expect(selector("HCUBlockLimitExceeded()")).toBe(BLOCK_LIMIT);
    expect(selector("HCUTransactionLimitExceeded()")).toBe(TX_LIMIT);
    expect(selector("HCUTransactionDepthLimitExceeded()")).toBe(DEPTH_LIMIT);
  });
});
