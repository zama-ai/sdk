import type { SerializeTransportKeyPairReturnType } from "@fhevm/sdk/actions/chain";
import { test as baseTest, describe, expect, vi } from "../../test-fixtures";
import { TransportKeyPairChangedError } from "../../errors/credential";
import { MemoryStorage } from "../../storage/memory-storage";
import type { TransportKeyPairVault } from "../keypair-vault";
import { transportKeyPairScopeStorageKey, transportKeyPairStorageKey } from "../storage-keys";
import {
  makeGatedGenerator,
  makeGenerator,
  makeLogger,
  makePerCallGatedGenerator,
  makeVault,
  OTHER,
  PRIVATE_KEY,
  PUBLIC_KEY,
  TTL_SECONDS,
  USER,
} from "./keypair-vault-fixtures";

const test = baseTest.extend<{ vault: TransportKeyPairVault }>({
  // eslint-disable-next-line no-empty-pattern
  vault: async ({}, use) => {
    await use(makeVault());
  },
});

describe("TransportKeyPairVault", () => {
  test("caches per address, dedupes concurrent calls, and isolates distinct addresses", async ({
    vault,
  }) => {
    const [a1, a2] = await Promise.all([vault.getOrCreate(USER), vault.getOrCreate(USER)]);
    expect(a2).toEqual(a1); // dedup → same keypair
    expect(await vault.getOrCreate(USER)).toEqual(a1); // cached
    expect(await vault.readStored(USER)).toEqual(a1);

    const other = await vault.getOrCreate(OTHER);
    expect(other).not.toEqual(a1); // distinct address → distinct keypair
  });

  test("clear() forces regeneration on the next getOrCreate", async ({ vault }) => {
    const before = await vault.getOrCreate(USER);
    await vault.clear(USER);
    expect(await vault.readStored(USER)).toBeNull();

    const after = await vault.getOrCreate(USER);
    expect(after).not.toEqual(before);
  });

  test("clear() routes a storage-delete failure to the logger", async () => {
    const storage = new MemoryStorage();
    vi.spyOn(storage, "delete").mockRejectedValueOnce(new Error("delete boom"));
    const logger = makeLogger();
    const vault = makeVault({ storage, logger });

    // clear() is best-effort: it must not reject, but the swallowed delete
    // failure should leave a breadcrumb when a logger is configured.
    await expect(vault.clear(USER)).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      "delete transport key pair entry failed",
      expect.objectContaining({ error: expect.any(Error) }),
    );
  });

  test("persists and round-trips the generator's tkmsVersion", async () => {
    const vault = makeVault({
      generator: async () => ({
        publicKey: PUBLIC_KEY as unknown as SerializeTransportKeyPairReturnType["publicKey"],
        privateKey: PRIVATE_KEY as unknown as SerializeTransportKeyPairReturnType["privateKey"],
        tkmsVersion: "v1",
      }),
    });

    const created = await vault.getOrCreate(USER);
    expect(created.tkmsVersion).toBe("v1");
    // Survives the schema round-trip on read (the field must not be stripped).
    expect((await vault.readStored(USER))?.tkmsVersion).toBe("v1");
  });

  test("stores no tkmsVersion when the generator omits it", async ({ vault }) => {
    const created = await vault.getOrCreate(USER);
    expect(created.tkmsVersion).toBeUndefined();
    expect(await vault.readStored(USER)).not.toHaveProperty("tkmsVersion");
  });

  test("evict() forces regeneration on the next getOrCreate", async ({ vault }) => {
    const before = await vault.getOrCreate(USER);
    await vault.evict(USER);
    expect(await vault.readStored(USER)).toBeNull();

    const after = await vault.getOrCreate(USER);
    expect(after).not.toEqual(before);
  });

  test("evict() is scope-aware and drops the shared key regardless of address", async () => {
    const vault = makeVault({ scope: "tenant-a" });
    const before = await vault.getOrCreate(USER);

    // Unlike clear() (per-signer), evict() targets the scope identity — so a
    // different signer address still removes the shared key the whole scope reads.
    await vault.evict(OTHER);
    expect(await vault.readStored(USER)).toBeNull();

    const after = await vault.getOrCreate(USER);
    expect(after).not.toEqual(before);
  });

  test("treats malformed stored data as a cache miss and regenerates", async () => {
    const storage = new MemoryStorage();
    const vault = makeVault({ storage });

    // Seed storage with a real keypair, then corrupt the value out-of-band.
    // We use a wrapper-driven approach (stub `get` to return junk for the next
    // call) rather than poking the private storage-key naming.
    const stored = await vault.getOrCreate(USER);
    const realGet = storage.get.bind(storage);
    vi.spyOn(storage, "get").mockImplementationOnce(async () => ({ totally: "wrong shape" }));
    expect(await vault.readStored(USER)).toBeNull();

    // Restore real storage and confirm the next getOrCreate regenerates a
    // *different* keypair rather than handing back the corrupted one.
    vi.mocked(storage.get).mockImplementation(realGet);
    const regenerated = await vault.getOrCreate(USER);
    expect(regenerated).not.toEqual(stored);
  });

  test("regenerates after the TTL elapses", async ({ vault }) => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
      const before = await vault.getOrCreate(USER);

      vi.advanceTimersByTime((TTL_SECONDS + 1) * 1000);
      expect(await vault.readStored(USER)).toBeNull();

      const after = await vault.getOrCreate(USER);
      expect(after).not.toEqual(before);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("TransportKeyPairVault scope (opt-in shared-tenant)", () => {
  test("two signers configured with the same scope share one key pair", async () => {
    const storage = new MemoryStorage();
    // One shared generator across both vaults: each vault getting its own generator
    // would make `fromA`/`fromB` trivially equal (both are each generator's
    // deterministic first call) regardless of whether the implementation under test
    // actually shares anything.
    const generator = makeGenerator();
    const scoped = () => makeVault({ storage, generator, scope: "tenant-1" });

    const vaultA = scoped();
    const vaultB = scoped();

    const fromA = await vaultA.getOrCreate(USER);
    const fromB = await vaultB.getOrCreate(OTHER);
    expect(fromB).toEqual(fromA); // different signers, same scope → same key pair
    expect(await vaultA.readStored(OTHER)).toEqual(fromA); // signerAddress arg is ignored for storage keying
  });

  test("different scopes (and unscoped) never share a key pair", async () => {
    const storage = new MemoryStorage();
    // One shared generator (not one per vault) so each first-time call is guaranteed
    // a distinct key — three independent counters would each start at 1 and collide.
    const generator = makeGenerator();
    const vaultTenant1 = makeVault({ storage, generator, scope: "tenant-1" });
    const vaultTenant2 = makeVault({ storage, generator, scope: "tenant-2" });
    const vaultUnscoped = makeVault({ storage, generator });

    const tenant1Key = await vaultTenant1.getOrCreate(USER);
    const tenant2Key = await vaultTenant2.getOrCreate(USER);
    const unscopedKey = await vaultUnscoped.getOrCreate(USER);

    expect(tenant2Key).not.toEqual(tenant1Key);
    expect(unscopedKey).not.toEqual(tenant1Key);
    expect(unscopedKey).not.toEqual(tenant2Key);
  });

  test("clear() never deletes a scope's shared key pair — only clearScope() does", async () => {
    const storage = new MemoryStorage();
    const vaultA = makeVault({ storage, scope: "tenant-1" });
    const vaultB = makeVault({ storage, scope: "tenant-1" });

    const shared = await vaultA.getOrCreate(USER);

    // Signer-level teardown for USER must not touch the shared key pair: OTHER
    // (another signer in the same scope) still reads the same key afterwards.
    await vaultA.clear(USER);
    expect(await vaultB.readStored(OTHER)).toEqual(shared);

    // Only the scope-level operation can invalidate it.
    await vaultA.clearScope();
    expect(await vaultB.readStored(OTHER)).toBeNull();
  });

  test("clearScope() is a no-op when no scope is configured", async () => {
    const vault = makeVault();
    const before = await vault.getOrCreate(USER);
    await vault.clearScope();
    expect(await vault.readStored(USER)).toEqual(before);
  });

  test("clearScope() propagates a storage-delete failure instead of swallowing it", async () => {
    // Unlike clear() (best-effort, low-stakes), clearScope() is the primitive an
    // operator relies on for suspected-compromise rotation: a caller that gets a
    // resolved promise must be able to trust the key pair is actually gone. A
    // transient storage failure must surface, not be logged-and-dropped.
    const storage = new MemoryStorage();
    vi.spyOn(storage, "delete").mockRejectedValueOnce(new Error("delete boom"));
    const logger = makeLogger();
    const vault = makeVault({ storage, logger, scope: "tenant-1" });
    await vault.getOrCreate(USER);

    await expect(vault.clearScope()).rejects.toThrow("delete boom");
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("warmScope() generates and persists the shared key pair, needing no signer address", async () => {
    const storage = new MemoryStorage();
    const generator = makeGenerator();
    const vaultA = makeVault({ storage, generator, scope: "tenant-1" });
    const vaultB = makeVault({ storage, generator, scope: "tenant-1" });

    await vaultA.warmScope();
    // A signer that never calls warmScope itself still finds the pre-warmed key.
    const found = await vaultB.readStored(USER);
    expect(found).not.toBeNull();

    // Calling it again doesn't regenerate — it's idempotent, same as getOrCreate.
    await vaultA.warmScope();
    expect(await vaultB.readStored(USER)).toEqual(found);
    expect(generator).toHaveBeenCalledOnce();
  });

  test("warmScope() is a no-op when no scope is configured", async () => {
    const vault = makeVault();
    await vault.warmScope();
    expect(await vault.readStored(USER)).toBeNull();
  });

  test("warmScope() propagates a storage-set failure instead of swallowing it", async () => {
    // Unlike getOrCreate()'s ordinary best-effort persist, warmScope() is the primitive
    // an operator relies on to pre-warm before opening concurrent traffic — a resolved
    // promise must mean the key is actually in shared storage, not silently still absent
    // because a transient write failure was logged and dropped.
    const storage = new MemoryStorage();
    vi.spyOn(storage, "set").mockRejectedValueOnce(new Error("set boom"));
    const logger = makeLogger();
    const vault = makeVault({ storage, logger, scope: "tenant-1" });

    await expect(vault.warmScope()).rejects.toThrow("set boom");
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("warmScope() keeps its not-best-effort guarantee even when a concurrent getOrCreate() on the same scope registers first", async () => {
    // Reproduces the #pending dedup bug: a strict caller (warmScope) and a non-strict
    // caller (getOrCreate) targeting the same shared scope identity must never adopt
    // each other's persistence guarantee — whichever registers its pending promise
    // first must not silently impose its strictness on the other.
    const storage = new MemoryStorage();
    vi.spyOn(storage, "set").mockRejectedValue(new Error("set boom"));
    const logger = makeLogger();
    const vault = makeVault({ storage, logger, scope: "tenant-1" });

    // Fire both back-to-back, before either resolves, so a naive identity-only
    // dedup key would have the non-strict call's promise win for both.
    const nonStrict = vault.getOrCreate(USER);
    const strict = vault.warmScope();

    // getOrCreate() is best-effort: the storage.set failure is logged and swallowed,
    // and it still resolves with the freshly generated (unpersisted) key pair.
    await expect(nonStrict).resolves.toBeDefined();
    expect(logger.warn).toHaveBeenCalled();

    // warmScope() must still honor its own not-best-effort contract regardless.
    await expect(strict).rejects.toThrow("set boom");
  });

  test("clearScope() racing an in-flight getOrCreate() does not resurrect the rotated key", async () => {
    // Reproduces the TOCTOU window: a generation already in flight when clearScope()
    // is called must not persist behind the delete once its round trip completes —
    // otherwise the operator's resolved revokeTransportKeyPair() promise would be a lie.
    const { generator, release } = makeGatedGenerator();
    const vault = makeVault({ generator, scope: "tenant-1" });

    // Kick off a generation and let it block inside the generator (simulating a slow
    // relayer round trip) before clearScope() runs.
    const inFlight = vault.getOrCreate(USER);

    await vault.clearScope();

    // Only now does the stale generation's round trip complete and attempt to persist.
    release();
    await inFlight;

    // The rotation must win: no key pair resurrected in storage after clearScope()
    // resolved, even though a generation that predates it finished afterward.
    expect(await vault.readStored(USER)).toBeNull();
  });
});

describe("TransportKeyPairVault clear()/evict() racing an in-flight getOrCreate()", () => {
  const SCOPE = "tenant-1";
  const userKey = transportKeyPairStorageKey(USER);
  const scopeKey = transportKeyPairScopeStorageKey(SCOPE);

  test("clear() drops the in-flight key pair instead of storing it", async () => {
    const storage = new MemoryStorage();
    const { generator, release, called } = makeGatedGenerator();
    const vault = makeVault({ storage, generator });

    const inFlight = vault.getOrCreate(USER);
    await called;
    await vault.clear(USER);
    release();

    await expect(inFlight).resolves.toBeDefined();
    expect(await vault.readStored(USER)).toBeNull();
    expect(await storage.get(userKey)).toBeNull();
  });

  test("clear() drops the in-flight wrapped entry under a derivation secret", async () => {
    const storage = new MemoryStorage();
    const { generator, release, called } = makeGatedGenerator();
    const vault = makeVault({ storage, generator, secret: "correct-horse-battery-staple" });

    const inFlight = vault.getOrCreate(USER);
    await called;
    await vault.clear(USER);
    release();

    await expect(inFlight).resolves.toBeDefined();
    expect(await vault.readStored(USER)).toBeNull();
    expect(await storage.get(userKey)).toBeNull();
  });

  test.each([
    { label: "unscoped", scope: undefined, key: userKey },
    { label: "scoped", scope: SCOPE, key: scopeKey },
  ])(
    "evict() drops the in-flight key pair instead of storing it ($label)",
    async ({ scope, key }) => {
      const storage = new MemoryStorage();
      const { generator, release, called } = makeGatedGenerator();
      const vault = makeVault({ storage, generator, scope });

      const inFlight = vault.getOrCreate(USER);
      await called;
      await vault.evict(USER);
      release();

      await expect(inFlight).resolves.toBeDefined();
      expect(await vault.readStored(USER)).toBeNull();
      expect(await storage.get(key)).toBeNull();
    },
  );

  test.each([
    { label: "clear()", drop: (vault: TransportKeyPairVault) => vault.clear(USER) },
    { label: "evict()", drop: (vault: TransportKeyPairVault) => vault.evict(USER) },
  ])(
    "getOrCreate() after $label starts a new generation and stores its key pair",
    async ({ drop }) => {
      const { generator, release, called, publicKeyOf } = makePerCallGatedGenerator();
      const vault = makeVault({ generator });

      const before = vault.getOrCreate(USER);
      await called(0);
      await drop(vault);
      const after = vault.getOrCreate(USER);

      release(1);
      release(0);
      const [beforeResult, afterResult] = await Promise.all([before, after]);

      expect(generator).toHaveBeenCalledTimes(2);
      expect(beforeResult.publicKey).toBe(publicKeyOf(0));
      expect(afterResult.publicKey).toBe(publicKeyOf(1));
      expect((await vault.readStored(USER))?.publicKey).toBe(publicKeyOf(1));
    },
  );

  test("a strict getOrCreate() rejects when clear() runs during its generation", async () => {
    const { generator, release, called } = makeGatedGenerator();
    const vault = makeVault({ generator });

    const inFlight = vault.getOrCreate(USER, { strict: true });
    await called;
    await vault.clear(USER);
    release();

    await expect(inFlight).rejects.toBeInstanceOf(TransportKeyPairChangedError);
    expect(await vault.readStored(USER)).toBeNull();
  });

  test("clear() drops the in-flight key pair even when the write lands before its delete settles", async () => {
    const storage = new MemoryStorage();
    let settleDelete!: () => void;
    const deleteHeld = new Promise<void>((resolve) => {
      settleDelete = resolve;
    });
    const realDelete = storage.delete.bind(storage);
    vi.spyOn(storage, "delete").mockImplementationOnce(async (key) => {
      await realDelete(key);
      await deleteHeld;
    });
    const { generator, release, called } = makeGatedGenerator();
    const vault = makeVault({ storage, generator });

    const inFlight = vault.getOrCreate(USER);
    await called;
    const clearing = vault.clear(USER);
    release();
    await inFlight;
    settleDelete();
    await clearing;

    expect(await vault.readStored(USER)).toBeNull();
  });

  test("clear() drops the in-flight key pair even when its storage delete fails", async () => {
    const storage = new MemoryStorage();
    vi.spyOn(storage, "delete").mockRejectedValueOnce(new Error("delete boom"));
    const { generator, release, called } = makeGatedGenerator();
    const vault = makeVault({ storage, generator });

    const inFlight = vault.getOrCreate(USER);
    await called;
    await expect(vault.clear(USER)).resolves.toBeUndefined();
    release();
    await inFlight;

    expect(await storage.get(userKey)).toBeNull();
  });

  test("clear() on a scoped vault leaves the in-flight shared key pair to be stored", async () => {
    const storage = new MemoryStorage();
    const { generator, release, called } = makeGatedGenerator();
    const vault = makeVault({ storage, generator, scope: SCOPE });

    const inFlight = vault.getOrCreate(USER);
    await called;
    await vault.clear(USER);
    release();

    const result = await inFlight;
    expect(await vault.readStored(USER)).toEqual(result);
    expect(await storage.get(scopeKey)).not.toBeNull();
  });

  test("without a clear, concurrent calls share one generation and store its key pair", async () => {
    const { generator, release, called } = makeGatedGenerator();
    const vault = makeVault({ generator });

    const first = vault.getOrCreate(USER);
    await called;
    const second = vault.getOrCreate(USER);
    release();

    const [a, b] = await Promise.all([first, second]);
    expect(b).toEqual(a);
    expect(generator).toHaveBeenCalledTimes(1);
    expect(await vault.readStored(USER)).toEqual(a);
  });
});
