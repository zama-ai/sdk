import { getAddress, type Address } from "viem";
import { describe, expect, test } from "../test-fixtures";
import type { ClearValue, EncryptedValue } from "../relayer/types";
import { CachingService } from "../services/caching-service";
import { LoggerService } from "../services/logger-service";

const REQUESTER_A = getAddress("0x1111111111111111111111111111111111111111") as Address;
const REQUESTER_B = getAddress("0x2222222222222222222222222222222222222222") as Address;
const CONTRACT_A = getAddress("0x3333333333333333333333333333333333333333") as Address;
const CONTRACT_B = getAddress("0x4444444444444444444444444444444444444444") as Address;
const HANDLE_A = `0x${"aa".repeat(32)}` as EncryptedValue;
const HANDLE_B = `0x${"bb".repeat(32)}` as EncryptedValue;
const HANDLE_C = `0x${"cc".repeat(32)}` as EncryptedValue;
const HANDLE_D = `0x${"dd".repeat(32)}` as EncryptedValue;

describe("CachingService", () => {
  test("returns null for cachingService misses", async ({ cachingService }) => {
    await expect(cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A)).resolves.toBeNull();
  });

  test("stores decrypt values by requester, contract, and handle", async ({ cachingService }) => {
    await cachingService.writer().set(REQUESTER_A, CONTRACT_A, HANDLE_A, 1n);
    await cachingService.writer().set(REQUESTER_B, CONTRACT_A, HANDLE_A, 2n);
    await cachingService.writer().set(REQUESTER_A, CONTRACT_B, HANDLE_A, true);
    await cachingService.writer().set(REQUESTER_A, CONTRACT_A, HANDLE_B, getAddress(REQUESTER_B));
    await cachingService.writer().set(REQUESTER_A, CONTRACT_B, HANDLE_C, 0n);
    await cachingService.writer().set(REQUESTER_A, CONTRACT_B, HANDLE_D, false);

    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A)).toBe(1n);
    expect(await cachingService.get(REQUESTER_B, CONTRACT_A, HANDLE_A)).toBe(2n);
    expect(await cachingService.get(REQUESTER_A, CONTRACT_B, HANDLE_A)).toBe(true);
    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_B)).toBe(
      getAddress(REQUESTER_B),
    );
    expect(await cachingService.get(REQUESTER_A, CONTRACT_B, HANDLE_C)).toBe(0n);
    expect(await cachingService.get(REQUESTER_A, CONTRACT_B, HANDLE_D)).toBe(false);
  });

  test("stores decrypted numbers", async ({ cachingService }) => {
    await cachingService.writer().set(REQUESTER_A, CONTRACT_A, HANDLE_A, 7 as ClearValue);
    await cachingService.writer().set(REQUESTER_A, CONTRACT_A, HANDLE_B, 0 as ClearValue);

    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A)).toBe(7);
    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_B)).toBe(0);
  });

  test("normalizes address and handle casing for lookups", async ({ cachingService }) => {
    await cachingService
      .writer()
      .set(
        REQUESTER_A.toLowerCase() as Address,
        CONTRACT_A.toLowerCase() as Address,
        HANDLE_A.toUpperCase() as EncryptedValue,
        7n,
      );

    await expect(
      cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A.toLowerCase() as EncryptedValue),
    ).resolves.toBe(7n);
  });

  test("keeps a requester's delegated entries apart from direct entries", async ({
    cachingService,
  }) => {
    await cachingService.writer().set(REQUESTER_A, CONTRACT_A, HANDLE_A, 1n);
    await cachingService.writer().set(REQUESTER_B, CONTRACT_A, HANDLE_A, 2n, REQUESTER_A);

    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A)).toBe(1n);
    expect(await cachingService.get(REQUESTER_B, CONTRACT_A, HANDLE_A, REQUESTER_A)).toBe(2n);
    expect(await cachingService.get(REQUESTER_B, CONTRACT_A, HANDLE_A)).toBeNull();
    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A, REQUESTER_B)).toBeNull();
  });

  test("clears only entries owned by a requester", async ({ cachingService }) => {
    await cachingService.writer().set(REQUESTER_A, CONTRACT_A, HANDLE_A, 1n);
    await cachingService.writer().set(REQUESTER_A, CONTRACT_B, HANDLE_B, 2n);
    await cachingService.writer().set(REQUESTER_A, CONTRACT_A, HANDLE_A, 4n, REQUESTER_B);
    await cachingService.writer().set(REQUESTER_B, CONTRACT_A, HANDLE_A, 3n);
    await cachingService.writer().set(REQUESTER_B, CONTRACT_A, HANDLE_A, 5n, REQUESTER_A);

    await cachingService.clearForRequester(REQUESTER_A);

    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A)).toBeNull();
    expect(await cachingService.get(REQUESTER_A, CONTRACT_B, HANDLE_B)).toBeNull();
    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A, REQUESTER_B)).toBeNull();
    expect(await cachingService.get(REQUESTER_B, CONTRACT_A, HANDLE_A)).toBe(3n);
    expect(await cachingService.get(REQUESTER_B, CONTRACT_A, HANDLE_A, REQUESTER_A)).toBe(5n);
  });

  test("keeps public entries out of the index and through a requester clear", async ({
    cachingService,
    storage,
  }) => {
    await cachingService.setPublic(HANDLE_A.toUpperCase() as EncryptedValue, 9n);
    await cachingService.clearForRequester(REQUESTER_A);

    expect(await cachingService.getPublic(HANDLE_A)).toBe(9n);
    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A)).toBeNull();
    expect(await storage.get("zama:decrypt:keys")).toEqual([]);
  });

  test("clearAll removes all indexed cachingService entries", async ({ cachingService }) => {
    await cachingService.writer().set(REQUESTER_A, CONTRACT_A, HANDLE_A, 1n);
    await cachingService.writer().set(REQUESTER_B, CONTRACT_B, HANDLE_B, 2n);

    await cachingService.clearAll();

    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A)).toBeNull();
    expect(await cachingService.get(REQUESTER_B, CONTRACT_B, HANDLE_B)).toBeNull();
  });

  test.for([{ value: 42n }, Number.NaN, 1.5, -1, 2 ** 32])(
    "invalid stored value %o behaves as a cachingService miss",
    async (value, { createMockStorage }) => {
      const storage = createMockStorage();
      const cachingService = new CachingService(storage, new LoggerService());
      storage.get = (async () => value) as typeof storage.get;

      await expect(cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A)).resolves.toBeNull();
    },
  );

  test("storage read failures degrade to cachingService misses", async ({ createMockStorage }) => {
    const storage = createMockStorage();
    const cachingService = new CachingService(storage, new LoggerService());

    storage.get = async () => {
      throw new Error("storage unavailable");
    };
    await expect(cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A)).resolves.toBeNull();
  });

  test("storage write failures degrade to no-ops", async ({ createMockStorage }) => {
    const storage = createMockStorage();
    const cachingService = new CachingService(storage, new LoggerService());

    storage.set = async () => {
      throw new Error("storage full");
    };
    await expect(
      cachingService.writer().set(REQUESTER_A, CONTRACT_A, HANDLE_A, 42n),
    ).resolves.toBeUndefined();
  });

  test("concurrent writes remain clearable", async ({ cachingService }) => {
    await Promise.all([
      cachingService.writer().set(REQUESTER_A, CONTRACT_A, HANDLE_A, 1n),
      cachingService.writer().set(REQUESTER_A, CONTRACT_A, HANDLE_B, 2n),
      cachingService.writer().set(REQUESTER_A, CONTRACT_B, HANDLE_A, 3n),
      cachingService.writer().set(REQUESTER_B, CONTRACT_A, HANDLE_A, 4n),
    ]);

    await cachingService.clearAll();

    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A)).toBeNull();
    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_B)).toBeNull();
    expect(await cachingService.get(REQUESTER_A, CONTRACT_B, HANDLE_A)).toBeNull();
    expect(await cachingService.get(REQUESTER_B, CONTRACT_A, HANDLE_A)).toBeNull();
  });

  test("a writer captured before a clear stores nothing", async ({ cachingService }) => {
    const writer = cachingService.writer();
    await cachingService.clearForRequester(REQUESTER_A);
    await writer.set(REQUESTER_A, CONTRACT_A, HANDLE_A, 42n);
    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A)).toBeNull();
  });

  test("a clear started while an entry is being written runs after the write and removes it", async ({
    createMockStorage,
  }) => {
    const storage = createMockStorage();
    const cachingService = new CachingService(storage, new LoggerService());
    const write = storage.set.bind(storage);
    let clearing: Promise<void> | undefined;
    storage.set = async (key: string, value: unknown) => {
      if (key.endsWith(HANDLE_A)) {
        clearing ??= cachingService.clearForRequester(REQUESTER_A);
      }
      await write(key, value);
    };

    await cachingService.writer().set(REQUESTER_A, CONTRACT_A, HANDLE_A, 42n);
    await clearing;

    expect(clearing).toBeDefined();
    expect(await cachingService.get(REQUESTER_A, CONTRACT_A, HANDLE_A)).toBeNull();
    expect(await storage.get("zama:decrypt:keys")).toEqual([]);
  });
});
