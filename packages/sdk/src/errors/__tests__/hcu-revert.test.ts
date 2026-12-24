import { encodeErrorResult, keccak256, parseAbi, toBytes } from "viem";
import { describe, expect, test } from "../../test-fixtures";
import {
  GlobalHcuRateLimitExceededError,
  HcuBlockLimitExceededError,
  HcuCallerNotAllowlistedError,
  HcuCarriedDepthExceededError,
  HcuTransactionLimitExceededError,
  isRetryable,
  retryAfterSeconds,
} from "..";
import { matchHcuRevert } from "../hcu-revert";

const BLOCK_LIMIT = "0xad251174";
const TX_LIMIT = "0x77e3c293";
const DEPTH_LIMIT = "0xfc344870";
const NOT_ALLOWLISTED = "0x1a59b854";

const globalLimit = (seconds: bigint) =>
  encodeErrorResult({
    abi: parseAbi(["error GlobalHCURateLimitExceeded(uint256 retryAfterSeconds)"]),
    args: [seconds],
  });

const carriedDepth = (seconds: bigint) =>
  encodeErrorResult({
    abi: parseAbi(["error HCUCarriedDepthExceeded(address account, uint256 retryAfterSeconds)"]),
    args: ["0xffffffffffffffffffffffffffffffffffffffff", seconds],
  });

describe("matchHcuRevert", () => {
  test.each([
    { raw: globalLimit(13n), ErrorClass: GlobalHcuRateLimitExceededError },
    { raw: carriedDepth(13n), ErrorClass: HcuCarriedDepthExceededError },
  ])("uses the delay of $ErrorClass.name even when the outer error only has a selector", (c) => {
    const { raw, ErrorClass } = c;
    const error = {
      message: `execution reverted: ${raw.slice(0, 10)}`,
      info: { error: { data: raw } },
    };
    const mapped = matchHcuRevert(error, "wrap");
    expect(mapped).toBeInstanceOf(ErrorClass);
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
    { message: `execution reverted: ${globalLimit(13n).slice(0, 18)}...` },
    { data: carriedDepth(0n) },
    { data: carriedDepth(13n).slice(0, 74) },
    { message: "HCUCarriedDepthExceeded" },
  ])("keeps the error retryable without inventing a delay for %o", (error) => {
    const mapped = matchHcuRevert(error, "wrap");
    expect(isRetryable(mapped)).toBe(true);
    expect(retryAfterSeconds(mapped)).toBeUndefined();
  });

  test.each([
    ["address", 42],
    ["hash", 66],
  ])(
    "a %s starting with the global selector cannot make a transaction limit retryable",
    (_, length) => {
      const value = globalLimit(1n).slice(0, length);
      const error = {
        message: `Execution reverted in wrap on ${value}: unrecognized error ${TX_LIMIT}`,
        cause: { raw: TX_LIMIT },
      };
      const mapped = matchHcuRevert(error, "wrap");
      expect(mapped).toBeInstanceOf(HcuTransactionLimitExceededError);
      expect(isRetryable(mapped)).toBe(false);
    },
  );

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

  test("a contract outside the allowlist is terminal", () => {
    const data = encodeErrorResult({
      abi: parseAbi(["error CallerNotAllowlisted(address caller)"]),
      args: ["0xffffffffffffffffffffffffffffffffffffffff"],
    });
    const mapped = matchHcuRevert({ data }, "wrap");
    expect(mapped).toBeInstanceOf(HcuCallerNotAllowlistedError);
    expect(isRetryable(mapped)).toBe(false);
  });

  test("names the failing operation in the message", () => {
    expect(matchHcuRevert(new Error(BLOCK_LIMIT), "approve")?.message).toContain(
      "Transaction failed during approve",
    );
  });

  test.each([
    {
      name: "GlobalHCURateLimitExceeded",
      selector: "0x571a520e",
      ErrorClass: GlobalHcuRateLimitExceededError,
    },
    {
      name: "HCUCarriedDepthExceeded",
      selector: "0x8e17ecdc",
      ErrorClass: HcuCarriedDepthExceededError,
    },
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
    {
      name: "CallerNotAllowlisted",
      selector: NOT_ALLOWLISTED,
      ErrorClass: HcuCallerNotAllowlistedError,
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
