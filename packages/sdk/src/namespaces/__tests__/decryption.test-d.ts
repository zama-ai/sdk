import { describe, expectTypeOf, test } from "vitest";
import type { Address } from "viem";
import type { ClearValue, EncryptedValue } from "../../relayer/types";
import type { Decryption } from "../decryption";

declare const decryption: Decryption;
const DELEGATOR = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as Address;
const inputs = [
  {
    encryptedValue: `0x${"ab".repeat(32)}` as EncryptedValue,
    contractAddress: "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address,
  },
];

describe("decryption result types", () => {
  test("a stated type narrows the clear values", () => {
    // Type-only: never called.
    const calls = () => ({
      uint64: decryption.decryptValues(inputs, { type: "euint64" }),
      uint8: decryption.decryptValues(inputs, { type: "euint8" }),
      bool: decryption.decryptPublicValues([], { type: "ebool" }),
      address: decryption.delegatedDecryptValues(inputs, DELEGATOR, { type: "eaddress" }),
      batch: decryption.delegatedBatchDecryptValues({
        encryptedInputs: inputs,
        delegatorAddress: DELEGATOR,
        type: "euint128",
      }),
      untyped: decryption.decryptValues(inputs),
    });
    type Results = ReturnType<typeof calls>;
    expectTypeOf<Awaited<Results["uint64"]>[EncryptedValue]>().toEqualTypeOf<bigint>();
    expectTypeOf<Awaited<Results["uint8"]>[EncryptedValue]>().toEqualTypeOf<number>();
    expectTypeOf<Awaited<Results["bool"]>[EncryptedValue]>().toEqualTypeOf<boolean>();
    expectTypeOf<Awaited<Results["address"]>[EncryptedValue]>().toEqualTypeOf<Address>();
    expectTypeOf<Awaited<Results["batch"]>["items"][number]["value"]>().toEqualTypeOf<
      bigint | undefined
    >();
    expectTypeOf<Awaited<Results["untyped"]>[EncryptedValue]>().toEqualTypeOf<ClearValue>();
    expectTypeOf(calls).toBeFunction();
  });
});
