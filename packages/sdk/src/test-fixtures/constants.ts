import type { Address, Hex } from "viem";
import type { EncryptedValue, FheTypeName } from "../relayer/types";

const FHE_TYPE_IDS: Record<FheTypeName, number> = {
  ebool: 0,
  euint8: 2,
  euint16: 3,
  euint32: 4,
  euint64: 5,
  euint128: 6,
  eaddress: 7,
  euint256: 8,
};

/** A 32-byte handle with `type`'s id at byte 30, as on-chain handles carry. */
export function encryptedValueOfType(type: FheTypeName, filler = "ab"): EncryptedValue {
  return `0x${filler.repeat(30)}${FHE_TYPE_IDS[type].toString(16).padStart(2, "0")}${filler}` as EncryptedValue;
}

export const USER = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;
export const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
export const WRAPPER = "0x4D4d4D4d4d4D4D4d4D4D4D4d4d4d4d4D4D4d4d4D" as Address;
export const ACL = "0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa" as Address;
export const DELEGATOR = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as Address;
export const DELEGATE = "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB" as Address;
export const VALID_ENCRYPTED_VALUE = encryptedValueOfType("euint64");
export const VALID_INPUT_PROOF = ("0x" + "cd".repeat(64)) as Hex;

export const TEST_PUBLIC_KEY = `0x${"11".repeat(32)}` as Hex;
export const TEST_PRIVATE_KEY = `0x${"22".repeat(32)}` as Hex;
export const TEST_SIGNATURE = `0x${"33".repeat(65)}` as Hex;
/**
 * A variable-length, non-65-byte signature blob that simulates a smart-contract
 * wallet's `isValidSignature`-verified signature (e.g. a concatenated Safe
 * multisig blob), as opposed to a fixed-length EOA `ecrecover` signature.
 * Deliberately not 65 bytes, so nothing that assumes a fixed EOA length
 * accidentally passes.
 */
export const TEST_ERC1271_SIGNATURE = `0x${"44".repeat(97)}` as Hex;
export const TEST_SIGNED_TX = "0xfeedface" as Hex;
export const TEST_TX_HASH = `0x${"ab".repeat(32)}` as Hex;
export const TEST_TKMS_VERSION = "13.20.0";

export const TEST_ADDR_A = ACL;
export const TEST_ADDR_B = DELEGATE;
