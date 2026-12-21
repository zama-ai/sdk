import { zeroAddress } from "viem";
import { EncryptedValueTypeMismatchError } from "../errors/encryption";
import type { ClearValue, ClearValueOf, EncryptedValue, FheTypeName } from "../relayer/types";

/** All-zero encrypted-value sentinel — a 32-byte zero handle representing the cleartext value `0`. */
export const ZERO_ENCRYPTED_VALUE =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

/**
 * Check whether an encrypted value represents the zero value.
 */
export function isEncryptedValueZero(encryptedValue: string): boolean {
  return encryptedValue === ZERO_ENCRYPTED_VALUE || encryptedValue === "0x";
}

/**
 * Per-request cleartext-bit budget enforced by the KMS gateway, mirrored from
 * `@fhevm/sdk`'s `MAX_KMS_DECRYPT_DECRYPTION_BIT_LIMIT` (protocol-level constant,
 * not imported — see {@link MAX_CONTRACTS_PER_PERMIT} for why). Internal: decrypt
 * requests are chunked to respect it automatically, so callers never need this value.
 */
export const MAX_DECRYPTION_REQUEST_BITS = 2048;

/** Max encryption bit width among all currently-known FHE types (euint256). */
const MAX_KNOWN_ENCRYPTION_BITS = 256;

/** FHE type and encryption bit width per handle type id (id 1 is retired). */
const FHE_TYPES_BY_ID: Readonly<Record<number, { name: FheTypeName; bits: number }>> = {
  0: { name: "ebool", bits: 2 },
  2: { name: "euint8", bits: 8 },
  3: { name: "euint16", bits: 16 },
  4: { name: "euint32", bits: 32 },
  5: { name: "euint64", bits: 64 },
  6: { name: "euint128", bits: 128 },
  7: { name: "eaddress", bits: 160 },
  8: { name: "euint256", bits: 256 },
};

/** The handle's FHE type id (byte 30), or `undefined` when the value is not parseable hex. */
function fheTypeIdOfHandle(encryptedValue: EncryptedValue): number | undefined {
  let handleValue: bigint;
  try {
    handleValue = BigInt(encryptedValue);
  } catch {
    return undefined;
  }
  return Number((handleValue >> 8n) & 0xffn);
}

const HANDLE_PATTERN = /^0x[0-9a-fA-F]{64}$/;

/** The FHE type encoded in a handle, or `undefined` for an unknown type byte or a value that is not a 32-byte handle. */
function fheTypeOfHandle(encryptedValue: EncryptedValue): FheTypeName | undefined {
  if (!HANDLE_PATTERN.test(encryptedValue)) {
    return undefined;
  }
  const id = fheTypeIdOfHandle(encryptedValue);
  return id === undefined ? undefined : FHE_TYPES_BY_ID[id]?.name;
}

/**
 * The mismatch error for a non-zero handle whose FHE type is not `expected`, or `undefined`
 * when it matches or no type is expected. A zero handle carries no type byte, so it always matches.
 */
export function encryptedValueTypeMismatch(
  encryptedValue: EncryptedValue,
  expected: FheTypeName | undefined,
): EncryptedValueTypeMismatchError | undefined {
  if (expected === undefined || isEncryptedValueZero(encryptedValue)) {
    return undefined;
  }
  const actual = fheTypeOfHandle(encryptedValue);
  if (actual === expected) {
    return undefined;
  }
  return new EncryptedValueTypeMismatchError({ encryptedValue, expected, actual });
}

/** Whether `value` has the JavaScript type the handle decrypts to; `true` when the handle's FHE type is unknown. */
export function isClearValueForHandle(encryptedValue: EncryptedValue, value: ClearValue): boolean {
  const type = fheTypeOfHandle(encryptedValue);
  return type === undefined || typeof value === typeof zeroClearValueOf<FheTypeName>(type);
}

/** Throw the first {@link encryptedValueTypeMismatch} among `encryptedValues`. */
export function assertEncryptedValueTypes(
  encryptedValues: readonly EncryptedValue[],
  expected: FheTypeName | undefined,
): void {
  for (const encryptedValue of encryptedValues) {
    const mismatch = encryptedValueTypeMismatch(encryptedValue, expected);
    if (mismatch) {
      throw mismatch;
    }
  }
}

/** The clear value a zero handle decrypts to: the zero of `type`, or `0n` without one. */
export function zeroClearValueOf<T extends FheTypeName | undefined>(type: T): ClearValueOf<T> {
  switch (type) {
    case "ebool":
      return false as ClearValueOf<T>;
    case "eaddress":
      return zeroAddress as ClearValueOf<T>;
    case "euint8":
    case "euint16":
    case "euint32":
      return 0 as ClearValueOf<T>;
    default:
      return 0n as ClearValueOf<T>;
  }
}

/**
 * Cleartext bit cost of decrypting a single handle, derived from its FHE
 * type (encoded at bits 8-15 of the handle — the same layout `@fhevm/sdk`'s
 * `FhevmHandle` decodes, byte 30 of the 32-byte handle).
 *
 * Falls back to {@link MAX_KNOWN_ENCRYPTION_BITS} for an unrecognized type
 * byte, or for a value that isn't parseable hex at all, instead of throwing.
 * A real on-chain handle is always well-formed with a valid type byte, so
 * this fallback only ever fires for synthetic test/placeholder handles —
 * deliberately more permissive than the relayer's own strict validation so
 * chunking stays safe without requiring every test fixture to encode a real
 * FHE handle. Do not tighten this to match relayer semantics.
 */
export function encryptionBitsForHandle(encryptedValue: EncryptedValue): number {
  const id = fheTypeIdOfHandle(encryptedValue);
  return (id === undefined ? undefined : FHE_TYPES_BY_ID[id]?.bits) ?? MAX_KNOWN_ENCRYPTION_BITS;
}

/**
 * Split `handles` into groups whose cumulative cleartext-bit cost never
 * exceeds `maxBits`, preserving input order. Unlike {@link chunkContracts}
 * (fixed-size slices), a greedy accumulate-until-exceeded walk is required
 * since per-handle cost varies by FHE type. A handle whose own cost exceeds
 * `maxBits` still gets a solo chunk — always makes forward progress.
 */
export function chunkHandlesByBitBudget(
  handles: readonly EncryptedValue[],
  maxBits: number = MAX_DECRYPTION_REQUEST_BITS,
): EncryptedValue[][] {
  const chunks: EncryptedValue[][] = [];
  let current: EncryptedValue[] = [];
  let currentBits = 0;

  for (const handle of handles) {
    const bits = encryptionBitsForHandle(handle);
    if (current.length > 0 && currentBits + bits > maxBits) {
      chunks.push(current);
      current = [];
      currentBits = 0;
    }
    current.push(handle);
    currentBits += bits;
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}
