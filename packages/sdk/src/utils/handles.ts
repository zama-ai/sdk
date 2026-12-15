import type { EncryptedValue } from "../relayer/types";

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

/** Encryption bit width per FHE type id: ebool, euint8 to euint128, eaddress, euint256 (id 1 is retired). */
const ENCRYPTION_BITS_BY_FHE_TYPE_ID: Readonly<Record<number, number>> = {
  0: 2,
  2: 8,
  3: 16,
  4: 32,
  5: 64,
  6: 128,
  7: 160,
  8: 256,
};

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
  let handleValue: bigint;
  try {
    handleValue = BigInt(encryptedValue);
  } catch {
    return MAX_KNOWN_ENCRYPTION_BITS;
  }
  const typeByte = Number((handleValue >> 8n) & 0xffn);
  return ENCRYPTION_BITS_BY_FHE_TYPE_ID[typeByte] ?? MAX_KNOWN_ENCRYPTION_BITS;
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
