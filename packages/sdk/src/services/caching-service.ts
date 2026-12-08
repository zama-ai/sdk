import { getAddress, toBytes, toHex, type Address } from "viem";
import { z } from "zod/mini";
import { deriveCacheTagKey, type DerivationSecretHolder } from "../credentials/keypair-wrapping";
import type { ClearValue, EncryptedValue } from "../relayer/types";
import { checksummedAddress, hex } from "../schemas/primitives";
import type { GenericLogger, GenericStorage } from "../types";

// @fhevm/sdk decrypts uint8/16/32 to a number, not a bigint.
const smallUint = z.custom<Extract<ClearValue, number>>(
  (v) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 0xffffffff,
);
const CacheValueSchema = z.union([z.bigint(), smallUint, z.boolean(), checksummedAddress]);
const TaggedCacheEntrySchema = z.object({ value: CacheValueSchema, tag: hex });
const CacheIndexSchema = z.array(z.string());

type CacheValue = z.infer<typeof CacheValueSchema>;
type CacheEntry = CacheValue | z.infer<typeof TaggedCacheEntrySchema>;

/** Converts a value to and from its stored entry; `decode` returns `null` for an entry to discard. */
interface CacheEntryCodec {
  encode(key: string, value: CacheValue): Promise<CacheEntry>;
  decode(key: string, stored: unknown): Promise<CacheValue | null>;
}

const plainCodec: CacheEntryCodec = {
  encode: async (_key, value) => value,
  decode: async (_key, stored) => CacheValueSchema.safeParse(stored).data ?? null,
};

/** Binds the tag to the storage key, so a tagged value can't be moved to another handle. */
function tagInput(key: string, value: CacheValue): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify([key, typeof value, String(value)]));
}

function taggedCodec(derivationSecret: DerivationSecretHolder): CacheEntryCodec {
  let tagKey: Promise<CryptoKey> | undefined;
  const getTagKey = () => (tagKey ??= deriveCacheTagKey(derivationSecret));
  return {
    async encode(key, value) {
      const tag = await crypto.subtle.sign("HMAC", await getTagKey(), tagInput(key, value));
      return { value, tag: toHex(new Uint8Array(tag)) };
    },
    async decode(key, stored) {
      const parsed = TaggedCacheEntrySchema.safeParse(stored);
      if (!parsed.success) {
        return null;
      }
      const { value, tag } = parsed.data;
      const verified = await crypto.subtle.verify(
        "HMAC",
        await getTagKey(),
        new Uint8Array(toBytes(tag)),
        tagInput(key, value),
      );
      return verified ? value : null;
    },
  };
}

/**
 * Storage-backed cache for decrypted FHE plaintext values.
 *
 * User decryptions are scoped to the connected signer and, on delegated decrypts,
 * to the delegator, so different signers cannot read each other's cached
 * decryptions. Public decryptions are keyed by encrypted value alone.
 *
 * With a derivation secret, each entry is stored with a tag derived from that
 * secret, and an entry whose tag does not verify is a miss.
 *
 * @internal
 */
export class CachingService {
  readonly #storage: GenericStorage;
  readonly #logger: GenericLogger;
  readonly #decryptNamespace = "zama:decrypt";
  readonly #decryptKeysNamespace = `${this.#decryptNamespace}:keys`;
  readonly #codec: CacheEntryCodec;
  #indexWriteQueue: Promise<void> = Promise.resolve();
  #clearCount = 0;

  constructor(
    storage: GenericStorage,
    logger: GenericLogger,
    derivationSecret?: DerivationSecretHolder,
  ) {
    this.#storage = storage;
    this.#logger = logger;
    this.#codec = derivationSecret ? taggedCodec(derivationSecret) : plainCodec;
  }

  async get(
    requester: Address,
    contractAddress: Address,
    encryptedValue: EncryptedValue,
    delegator?: Address,
  ): Promise<ClearValue | null> {
    return this.#get(this.#buildStorageKey(requester, contractAddress, encryptedValue, delegator));
  }

  get clearCount(): number {
    return this.#clearCount;
  }

  /**
   * @param clearCount - {@link CachingService.clearCount} when the value was requested. The
   *   value is not stored if a clear ran since then.
   */
  async set(
    requester: Address,
    contractAddress: Address,
    encryptedValue: EncryptedValue,
    value: ClearValue,
    delegator?: Address,
    clearCount = this.#clearCount,
  ): Promise<void> {
    try {
      const key = this.#buildStorageKey(requester, contractAddress, encryptedValue, delegator);
      const entry = await this.#codec.encode(key, CacheValueSchema.parse(value));
      this.#indexWriteQueue = this.#indexWriteQueue.then(() =>
        clearCount === this.#clearCount
          ? this.#doSet(key, entry).catch((error) => {
              this.#logger.warn("CachingService.set failed", { error });
            })
          : undefined,
      );
      await this.#indexWriteQueue;
    } catch (error) {
      this.#logger.warn("CachingService.set failed", { error });
    }
  }

  async delete(
    requester: Address,
    contractAddress: Address,
    encryptedValue: EncryptedValue,
    delegator?: Address,
  ): Promise<void> {
    await this.#delete(
      this.#buildStorageKey(requester, contractAddress, encryptedValue, delegator),
    );
  }

  async getPublic(encryptedValue: EncryptedValue): Promise<ClearValue | null> {
    return this.#get(this.#buildPublicStorageKey(encryptedValue));
  }

  /** Unindexed, so index-driven clears never remove it and the index does not grow with every public value. */
  async setPublic(encryptedValue: EncryptedValue, value: ClearValue): Promise<void> {
    await this.#write(this.#buildPublicStorageKey(encryptedValue), value);
  }

  async #get(key: string): Promise<ClearValue | null> {
    try {
      const stored = await this.#storage.get(key);
      if (stored === null) {
        return null;
      }
      const value = await this.#codec.decode(key, stored);
      if (value === null) {
        await this.#delete(key);
      }
      return value;
    } catch (error) {
      this.#logger.warn("CachingService.get failed", { error });
      return null;
    }
  }

  /** Returns whether the entry was stored; failures are logged, never thrown. */
  async #write(key: string, value: ClearValue): Promise<boolean> {
    try {
      await this.#storage.set(key, await this.#codec.encode(key, CacheValueSchema.parse(value)));
      return true;
    } catch (error) {
      this.#logger.warn("CachingService.set failed", { error });
      return false;
    }
  }

  async #delete(key: string): Promise<void> {
    this.#indexWriteQueue = this.#indexWriteQueue.then(() =>
      this.#doDelete(key).catch((error) => {
        this.#logger.warn("CachingService.delete failed", { error });
      }),
    );
    await this.#indexWriteQueue;
  }

  async clearForRequester(requester: Address): Promise<void> {
    this.#clearCount++;
    this.#indexWriteQueue = this.#indexWriteQueue.then(() =>
      this.#doClearForRequester(requester).catch((error) => {
        this.#logger.warn("CachingService.clearForRequester failed", { error });
      }),
    );
    await this.#indexWriteQueue;
  }

  async clearAll(): Promise<void> {
    this.#clearCount++;
    this.#indexWriteQueue = this.#indexWriteQueue.then(() =>
      this.#doClearAll().catch((error) => {
        this.#logger.warn("CachingService.clearAll failed", { error });
      }),
    );
    await this.#indexWriteQueue;
  }

  async #doSet(key: string, entry: CacheEntry): Promise<void> {
    await this.#storage.set(key, entry);
    await this.#addToIndex(key);
  }

  async #doDelete(key: string): Promise<void> {
    await this.#storage.delete(key).catch(() => {});
    const keys = await this.#readIndex();
    const remaining = keys.filter((k) => k !== key);
    if (remaining.length !== keys.length) {
      await this.#storage.set(this.#decryptKeysNamespace, remaining);
    }
  }

  async #doClearForRequester(requester: Address): Promise<void> {
    const checksumRequester = getAddress(requester);
    const prefix = `${this.#decryptNamespace}:${checksumRequester}:`;
    const keys = await this.#readIndex();
    const toRemove: string[] = [];
    const remaining: string[] = [];
    for (const k of keys) {
      if (k.startsWith(prefix)) {
        toRemove.push(k);
      } else {
        remaining.push(k);
      }
    }
    await Promise.all(toRemove.map((k) => this.#storage.delete(k).catch(() => {})));
    await this.#storage.set(this.#decryptKeysNamespace, remaining);
  }

  async #doClearAll(): Promise<void> {
    const keys = await this.#readIndex();
    await Promise.all(keys.map((k) => this.#storage.delete(k).catch(() => {})));
    await this.#storage.delete(this.#decryptKeysNamespace);
  }

  #buildStorageKey(
    requester: Address,
    contractAddress: Address,
    encryptedValue: EncryptedValue,
    delegator?: Address,
  ): string {
    const owner = delegator
      ? `${getAddress(requester)}:${getAddress(delegator)}`
      : getAddress(requester);
    return `${this.#decryptNamespace}:${owner}:${getAddress(contractAddress)}:${encryptedValue.toLowerCase()}`;
  }

  #buildPublicStorageKey(encryptedValue: EncryptedValue): string {
    return `${this.#decryptNamespace}:public:${encryptedValue.toLowerCase()}`;
  }

  async #readIndex(): Promise<string[]> {
    const value = await this.#storage.get(this.#decryptKeysNamespace);
    if (value === null) {
      return [];
    }
    const parsed = CacheIndexSchema.safeParse(value);
    if (parsed.success) {
      return parsed.data;
    }
    await this.#storage.delete(this.#decryptKeysNamespace).catch(() => {});
    return [];
  }

  async #addToIndex(key: string): Promise<void> {
    const keys = await this.#readIndex();
    if (!keys.includes(key)) {
      keys.push(key);
      await this.#storage.set(this.#decryptKeysNamespace, keys);
    }
  }
}
