import { ZERO_ENCRYPTED_VALUE } from "@zama-fhe/sdk";
import { hexToBytes, maxUint64, zeroAddress } from "viem";
import { expect, test } from "vitest";
import { encryptedValueOfType, USER } from "../../sdk/src/test-fixtures/constants.js";
import {
  address,
  clearValue,
  encryptedValue,
  unsignedInteger,
  safeInteger,
} from "../src/encoding.js";
import { ClearValue } from "../src/generated/zama/sdk/v1beta1/daemon.js";

const roundTrip = (value: ClearValue) => ClearValue.decode(ClearValue.encode(value).finish());

test.each([-1, 0.5, NaN, Infinity, 4294967296])(
  "rejects an unrepresentable integer instead of truncating %s",
  (value) => {
    expect(() => unsignedInteger(value, "Timeout")).toThrow("unsigned 32-bit integer");
    expect(() => clearValue(encryptedValueOfType("euint32"), value)).toThrow("type euint32");
  },
);
test.each([
  ["ebool", true, { $case: "boolValue", boolValue: true }],
  ["euint8", 255, { $case: "uint8Value", uint8Value: 255 }],
  ["euint16", 65535, { $case: "uint16Value", uint16Value: 65535 }],
  ["euint32", 4294967295, { $case: "uint32Value", uint32Value: 4294967295 }],
  ["euint64", maxUint64, { $case: "uint64Value", uint64Value: maxUint64 }],
  ["euint128", 1n, { $case: "uint128Value", uint128Value: Buffer.from([...Array(15).fill(0), 1]) }],
  ["euint256", 1n, { $case: "uint256Value", uint256Value: Buffer.from([...Array(31).fill(0), 1]) }],
  ["eaddress", USER, { $case: "addressValue", addressValue: Buffer.from(hexToBytes(USER)) }],
] as const)("a %s clear value uses its own wire variant", (type, value, expected) => {
  expect(roundTrip(clearValue(encryptedValueOfType(type), value))).toEqual({ value: expected });
});
test.each([
  ["ebool", 1n],
  ["euint8", 256],
  ["euint8", 1n],
  ["euint16", 65536],
  ["euint64", 1],
  ["euint64", undefined],
  ["euint64", 2n ** 64n],
  ["euint128", 2n ** 128n],
  ["euint256", -1n],
  ["eaddress", 1n],
  ["eaddress", "0x1234"],
] as const)("a %s handle rejects the clear value %s", (type, value) => {
  expect(() => clearValue(encryptedValueOfType(type), value)).toThrow(type);
});
test.each([0n, 0, false, zeroAddress])("the zero handle is untyped whatever %s is", (value) => {
  expect(roundTrip(clearValue(ZERO_ENCRYPTED_VALUE, value))).toEqual({
    value: { $case: "untypedZero", untypedZero: {} },
  });
});
test.each([1n, 1, true, USER, undefined])("the zero handle rejects the clear value %s", (value) => {
  expect(() => clearValue(ZERO_ENCRYPTED_VALUE, value)).toThrow("non-zero clear value");
});
test("a handle with an unknown FHE type is rejected", () => {
  expect(() => clearValue(`0x${"ab".repeat(32)}`, 1n)).toThrow("unknown FHE type");
});
test("wire identities and handles reject malformed lengths and unsafe chain IDs", () => {
  expect(() => address(new Uint8Array(19))).toThrow("20 bytes");
  expect(() => encryptedValue(new Uint8Array(31))).toThrow("32 bytes");
  expect(() => safeInteger(9007199254740992n, "Chain ID")).toThrow("safe integer range");
  expect(safeInteger(9007199254740991n, "Chain ID")).toBe(9007199254740991);
});
