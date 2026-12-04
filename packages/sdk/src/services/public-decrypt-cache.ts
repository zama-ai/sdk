import type { DecryptPublicValuesResult, EncryptedValue } from "../relayer/types";

const MAX_ENTRIES = 256;
// A proof stops verifying on-chain once its KMS context is destroyed, so kept
// proofs expire instead of living until evicted.
const TTL_MS = 15 * 60_000;

/**
 * @privateRemarks
 * Kept in memory, not in `storage`, so only the SDK writes entries. A proof
 * only verifies for the ordered list it was issued for, so entries are never
 * split or merged.
 *
 * @internal
 */
export class PublicDecryptCache {
  readonly #entries = new Map<string, { result: DecryptPublicValuesResult; expiresAt: number }>();

  get(
    chainId: number,
    encryptedValues: readonly EncryptedValue[],
  ): DecryptPublicValuesResult | undefined {
    const key = cacheKey(chainId, encryptedValues);
    const entry = this.#entries.get(key);
    if (entry === undefined) {
      return undefined;
    }
    if (entry.expiresAt <= Date.now()) {
      this.#entries.delete(key);
      return undefined;
    }
    return copy(entry.result);
  }

  set(
    chainId: number,
    encryptedValues: readonly EncryptedValue[],
    result: DecryptPublicValuesResult,
  ): void {
    const key = cacheKey(chainId, encryptedValues);
    this.#entries.delete(key);
    if (this.#entries.size >= MAX_ENTRIES) {
      const oldest = this.#entries.keys().next();
      if (!oldest.done) {
        this.#entries.delete(oldest.value);
      }
    }
    this.#entries.set(key, { result: copy(result), expiresAt: Date.now() + TTL_MS });
  }

  clear(): void {
    this.#entries.clear();
  }
}

function cacheKey(chainId: number, encryptedValues: readonly EncryptedValue[]): string {
  return JSON.stringify([chainId, ...encryptedValues.map((value) => value.toLowerCase())]);
}

function copy(result: DecryptPublicValuesResult): DecryptPublicValuesResult {
  return { ...result, clearValues: { ...result.clearValues } };
}
