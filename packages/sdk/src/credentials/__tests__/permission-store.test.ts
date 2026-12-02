import type { Hex } from "viem";
import { test as baseTest, describe, expect, vi } from "../../test-fixtures";
import { MemoryStorage } from "../../storage/memory-storage";
import { PermissionStore } from "../permission-store";
import type { ChecksummedAddress } from "../../schemas/primitives";
import { permissionScopeKey } from "../storage-keys";
import type { Permission } from "../types";
import { checksum } from "../utils";

const USER = checksum("0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B");
const DELEGATOR = checksum("0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC");
const TOKEN_A = checksum("0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a");
const TOKEN_B = checksum("0x3c3C3c3C3c3C3c3c3C3c3C3C3c3c3C3c3c3C3C3c");
const PUBLIC_KEY = `0x${"11".repeat(32)}` as const;
const SIGNATURE = `0x${"33".repeat(65)}` as const;
const OTHER_SIGNATURE = `0x${"44".repeat(65)}` as const;

const directScope = { signerAddress: USER, chainId: 31337, delegatorAddress: USER };

const delegatedScope = { signerAddress: USER, chainId: 31337, delegatorAddress: DELEGATOR };

function makePermission(overrides: {
  contractAddresses: Permission["contractAddresses"];
  signature?: Hex;
  keypairPublicKey?: Hex;
  signerAddress?: ChecksummedAddress;
  chainId?: number;
  delegatorAddress?: ChecksummedAddress;
}): Permission {
  const {
    signature = SIGNATURE,
    keypairPublicKey = PUBLIC_KEY,
    signerAddress = USER,
    chainId = 31337,
    delegatorAddress,
    contractAddresses,
  } = overrides;
  return {
    version: 1,
    keypairPublicKey,
    contractAddresses,
    startTimestamp: Math.floor(Date.now() / 1000),
    durationDays: 30,
    serializedPermit: {
      version: 1,
      eip712: {
        primaryType: "UserDecryptRequestVerification",
        domain: { chainId: String(chainId) },
        types: {},
        message: delegatorAddress ? { delegatorAddress } : {},
      },
      signature,
      signerAddress,
    },
  };
}

/** A V2 permit carries its delegator next to the signed message; `[]` contracts is a wildcard. */
function makeV2Permission(overrides: {
  contractAddresses: Permission["contractAddresses"];
  delegatorAddress?: ChecksummedAddress;
}): Permission {
  const { contractAddresses, delegatorAddress } = overrides;
  return {
    version: 2,
    keypairPublicKey: PUBLIC_KEY,
    contractAddresses,
    startTimestamp: Math.floor(Date.now() / 1000),
    durationSeconds: 30 * 86400,
    serializedPermit: {
      version: 2,
      eip712: {
        primaryType: "UserDecryptRequestVerification",
        domain: { chainId: "31337" },
        types: {},
        message: { userAddress: USER, allowedContracts: contractAddresses },
      },
      signature: SIGNATURE,
      signerAddress: USER,
      ...(delegatorAddress && { delegatorAddress }),
    },
  };
}

const test = baseTest.extend<{ store: PermissionStore }>({
  // eslint-disable-next-line no-empty-pattern
  store: async ({}, use) => {
    await use(
      new PermissionStore({
        storage: new MemoryStorage(),
        logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
      }),
    );
  },
});

describe("PermissionStore", () => {
  test("append + list round-trips", async ({ store }) => {
    await store.append(directScope, [
      makePermission({ contractAddresses: [TOKEN_A], signature: SIGNATURE }),
    ]);

    const list = await store.list(directScope);
    expect(list).toHaveLength(1);
    expect(list[0]!.serializedPermit.signature).toBe(SIGNATURE);
    expect(list[0]!.contractAddresses).toEqual([TOKEN_A]);
  });

  test("deletePermitsTouching drops every permit containing a listed address", async ({
    store,
  }) => {
    await store.append(directScope, [makePermission({ contractAddresses: [TOKEN_A, TOKEN_B] })]);
    await store.deletePermitsTouching(directScope, [TOKEN_A]);
    expect(await store.list(directScope)).toEqual([]);
  });

  test("direct and delegated scopes are isolated; clearAllForSigner cascades", async ({
    store,
  }) => {
    await store.append(directScope, [makePermission({ contractAddresses: [TOKEN_A] })]);
    await store.append(delegatedScope, [
      makePermission({ contractAddresses: [TOKEN_B], delegatorAddress: DELEGATOR }),
    ]);

    expect(await store.list(directScope)).toHaveLength(1);
    expect(await store.list(delegatedScope)).toHaveLength(1);

    await store.clearAllForSigner(USER);
    expect(await store.list(directScope)).toEqual([]);
    expect(await store.list(delegatedScope)).toEqual([]);
  });

  test("clearAllForSignerOnChain drops every scope on that chain and leaves other chains", async ({
    store,
  }) => {
    const otherChainDirect = { ...directScope, chainId: 11155111 };
    await store.append(directScope, [makePermission({ contractAddresses: [TOKEN_A] })]);
    await store.append(delegatedScope, [
      makePermission({ contractAddresses: [TOKEN_B], delegatorAddress: DELEGATOR }),
    ]);
    await store.append(otherChainDirect, [
      makePermission({ contractAddresses: [TOKEN_A], chainId: 11155111 }),
    ]);

    await store.clearAllForSignerOnChain(USER, 31337);

    expect(await store.list(directScope)).toEqual([]);
    expect(await store.list(delegatedScope)).toEqual([]);
    expect(await store.list(otherChainDirect)).toHaveLength(1);
  });

  test("deletePermitsTouching drops a wildcard permit for any listed address", async ({
    store,
  }) => {
    await store.append(directScope, [makeV2Permission({ contractAddresses: [] })]);
    await store.deletePermitsTouching(directScope, [TOKEN_B]);
    expect(await store.list(directScope)).toEqual([]);
  });

  test("list reads a V2 permit's delegator from next to the signed message", async ({ store }) => {
    await store.append(delegatedScope, [
      makeV2Permission({ contractAddresses: [TOKEN_A], delegatorAddress: DELEGATOR }),
    ]);
    await store.append(directScope, [
      makeV2Permission({ contractAddresses: [TOKEN_B], delegatorAddress: DELEGATOR }),
    ]);

    expect((await store.list(delegatedScope)).map((p) => p.contractAddresses)).toEqual([[TOKEN_A]]);
    expect(await store.list(directScope)).toEqual([]);
  });

  test("deleteBySignature removes only the listed permits", async ({ store }) => {
    await store.append(directScope, [
      makePermission({ contractAddresses: [TOKEN_A], signature: SIGNATURE }),
      makePermission({ contractAddresses: [TOKEN_B], signature: OTHER_SIGNATURE }),
    ]);

    await store.deleteBySignature(directScope, [SIGNATURE]);

    const left = await store.list(directScope);
    expect(left.map((p) => p.serializedPermit.signature)).toEqual([OTHER_SIGNATURE]);
  });

  test("deleteBySignature keeps permits stored after the caller read the scope", async ({
    store,
  }) => {
    await store.append(directScope, [makePermission({ contractAddresses: [TOKEN_A] })]);
    const read = await store.list(directScope);
    await store.append(directScope, [
      makePermission({ contractAddresses: [TOKEN_B], signature: OTHER_SIGNATURE }),
    ]);

    await store.deleteBySignature(
      directScope,
      read.map((p) => p.serializedPermit.signature),
    );

    const left = await store.list(directScope);
    expect(left.map((p) => p.serializedPermit.signature)).toEqual([OTHER_SIGNATURE]);
  });

  test.for([
    ["signer", { signerAddress: DELEGATOR }],
    ["chain", { chainId: 1 }],
    ["delegator", { delegatorAddress: DELEGATOR }],
  ] as const)("list leaves out a permit signed for another %s", async ([, other], { store }) => {
    await store.append(directScope, [
      makePermission({ contractAddresses: [TOKEN_A], ...other }),
      makePermission({ contractAddresses: [TOKEN_B] }),
    ]);

    const list = await store.list(directScope);
    expect(list.map((p) => p.contractAddresses)).toEqual([[TOKEN_B]]);
  });

  test("list leaves out a direct permit stored under a delegated scope", async ({ store }) => {
    await store.append(delegatedScope, [makePermission({ contractAddresses: [TOKEN_A] })]);

    expect(await store.list(delegatedScope)).toEqual([]);
  });

  test("replace swaps the entry identified by signature", async ({ store }) => {
    const SIG_OLD = `0x${"aa".repeat(65)}` as const;
    const SIG_NEW = `0x${"bb".repeat(65)}` as const;
    const SIG_OTHER = `0x${"cc".repeat(65)}` as const;

    await store.append(directScope, [
      makePermission({ contractAddresses: [TOKEN_A], signature: SIG_OLD }),
      makePermission({ contractAddresses: [TOKEN_B], signature: SIG_OTHER }),
    ]);

    await store.replace(
      directScope,
      SIG_OLD,
      makePermission({ contractAddresses: [TOKEN_A, TOKEN_B], signature: SIG_NEW }),
    );

    const list = await store.list(directScope);
    const signatures = list.map((p) => p.serializedPermit.signature).sort();
    expect(signatures).toEqual([SIG_OTHER, SIG_NEW].sort());
    expect(list.find((p) => p.serializedPermit.signature === SIG_NEW)?.contractAddresses).toEqual([
      TOKEN_A,
      TOKEN_B,
    ]);
    expect(list.find((p) => p.serializedPermit.signature === SIG_OLD)).toBeUndefined();
  });

  test("replace with an unknown signature behaves like append", async ({ store }) => {
    const SIG_EXISTING = `0x${"dd".repeat(65)}` as const;
    const SIG_NEW = `0x${"ee".repeat(65)}` as const;
    const SIG_MISSING = `0x${"ff".repeat(65)}` as const;

    await store.append(directScope, [
      makePermission({ contractAddresses: [TOKEN_A], signature: SIG_EXISTING }),
    ]);

    await store.replace(
      directScope,
      SIG_MISSING,
      makePermission({ contractAddresses: [TOKEN_B], signature: SIG_NEW }),
    );

    const list = await store.list(directScope);
    expect(list).toHaveLength(2);
    expect(list.map((p) => p.serializedPermit.signature).sort()).toEqual(
      [SIG_EXISTING, SIG_NEW].sort(),
    );
  });

  test("a permit stored by a pre-V2 SDK (no top-level `version` field) still loads as V1, not wiped", async () => {
    // Exactly the on-disk shape every permit had before the V1/V2 discriminant
    // existed: no top-level `version`, only the nested `serializedPermit.version`.
    const legacyStoredPermit = {
      keypairPublicKey: PUBLIC_KEY,
      contractAddresses: [TOKEN_A],
      startTimestamp: Math.floor(Date.now() / 1000),
      durationDays: 30,
      serializedPermit: {
        version: 1,
        eip712: {
          primaryType: "UserDecryptRequestVerification",
          domain: { chainId: "31337" },
          types: {},
          message: {},
        },
        signature: SIGNATURE,
        signerAddress: USER,
      },
    };
    const storage = new MemoryStorage();
    await storage.set(permissionScopeKey(directScope), [legacyStoredPermit]);
    const store = new PermissionStore({
      storage,
      logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    });

    const list = await store.list(directScope);

    expect(list).toHaveLength(1);
    expect(list[0]?.version).toBe(1);
    expect(list[0]?.contractAddresses).toEqual([TOKEN_A]);
    // Confirm it wasn't treated as corrupt and wiped from storage.
    expect(await storage.get(permissionScopeKey(directScope))).not.toBeNull();
  });
});
