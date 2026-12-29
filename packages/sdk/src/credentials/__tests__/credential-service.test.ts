import { createMockRouter, describe, expect, test, vi } from "../../test-fixtures";
import type { Address, Hex } from "viem";
import type { SerializeTransportKeyPairReturnType } from "@fhevm/sdk/actions/chain";
import { createMockChain } from "../../test-fixtures/chain";
import { createMockRelayer } from "../../test-fixtures/relayer";
import { SigningRejectedError, SigningFailedError } from "../../errors/signing";
import { InvalidTransportKeyPairError, PermitCheckUnavailableError } from "../../errors/credential";
import { ConfigurationError } from "../../errors/relayer";
import { SignerNotConfiguredError, WalletAccountChangedError } from "../../errors/signer";
import { ZamaSDKEvents } from "../../events/sdk-events";
import { LoggerService } from "../../services/logger-service";
import { CredentialService } from "../credential-service";
import { DerivationSecretHolder } from "../keypair-wrapping";
import type { Permission, SerializedTransportKeyPairWithPermissions } from "../types";
import type { GenericSigner, GenericStorage } from "../../types";
import type { RelayerSDK } from "../../relayer/types";
import { anvil } from "../../chains";
import { checksum } from "../../schemas/primitives";
import { permissionScopeKey } from "../storage-keys";

const USER = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;
const DELEGATOR = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as Address;
const DELEGATOR_B = "0xDdDDddddDDDDdDDDDDDdDdDddDdDDDdDddddddDd" as Address;

const ADDRS = Array.from({ length: 23 }, (_, i) => {
  const hex = i.toString(16).padStart(40, "0");
  return `0x${hex}` as const;
});
const A = ADDRS[0]!;
const B = ADDRS[1]!;
const C = ADDRS[2]!;

/** The permit identity `recoverPermits` compares against the store. */
function signatures(credentials: SerializedTransportKeyPairWithPermissions): Hex[] {
  return credentials.permissions.map((p) => p.serializedPermit.signature);
}

const UNVERIFIED_SIGNATURE = "0xdead" as Hex;

const DIRECT_SCOPE_KEY = permissionScopeKey({
  signerAddress: checksum(USER),
  chainId: anvil.id,
  delegatorAddress: checksum(USER),
});

async function storedPermits(permitStorage: GenericStorage): Promise<Permission[]> {
  return ((await permitStorage.get(DIRECT_SCOPE_KEY)) as Permission[] | null) ?? [];
}

/**
 * Stores a copy of the first granted permit for `contracts`, with a signature the
 * relayer mock rejects. `replace` drops the granted permit.
 */
async function storeUnverifiedPermit(
  permitStorage: GenericStorage,
  relayer: RelayerSDK,
  contracts: readonly Address[],
  { replace = false } = {},
): Promise<void> {
  const stored = await storedPermits(permitStorage);
  const granted = stored[0]!;
  const { eip712 } = granted.serializedPermit;
  const unverified: Permission = {
    ...granted,
    contractAddresses: contracts.map(checksum),
    serializedPermit: {
      ...granted.serializedPermit,
      signature: UNVERIFIED_SIGNATURE,
      eip712: { ...eip712, message: { ...eip712.message, contractAddresses: contracts } },
    },
  };
  await permitStorage.set(DIRECT_SCOPE_KEY, replace ? [unverified] : [...stored, unverified]);
  const parse = vi.mocked(relayer.parseSignedDecryptionPermit);
  const verify = parse.getMockImplementation()!;
  parse.mockImplementation(async (parameters) => {
    if (parameters.serializedPermit.signature === UNVERIFIED_SIGNATURE) {
      throw new Error("invalid signature");
    }
    return verify(parameters);
  });
}

function switchAccount(signer: GenericSigner, address: Address): void {
  const account = { address, chainId: anvil.id };
  vi.mocked(signer.requireWalletAccount).mockReturnValue(account);
  vi.mocked(signer.walletAccount.getSnapshot).mockReturnValue(account);
}

/** Contracts named by each EIP-712 payload the signer was asked to sign. */
function signedContracts(signer: { signTypedData: unknown }): unknown[] {
  return vi
    .mocked(
      signer.signTypedData as (typedData: { message: { contractAddresses: unknown } }) => unknown,
    )
    .mock.calls.map(([typedData]) => typedData.message.contractAddresses);
}

describe("CredentialService stored permit verification", () => {
  test("a stored permit that fails the check covers nothing and is removed", async ({
    createCredentialService,
    createMockStorage,
    relayer,
    signer,
  }) => {
    const permitStorage = createMockStorage();
    const service = createCredentialService({ permitStorage });
    await service.grantPermit([A], { signer: USER });
    await storeUnverifiedPermit(permitStorage, relayer, [B, C]);
    vi.mocked(signer.signTypedData).mockClear();

    expect(await service.hasPermit([A])).toBe(true);
    expect(await service.hasPermit([B])).toBe(false);

    const granted = await service.grantPermit([B], { signer: USER });

    expect(signedContracts(signer)).toEqual([[A, B]]);
    expect(signatures(granted)).not.toContain(UNVERIFIED_SIGNATURE);
    const stored = await storedPermits(permitStorage);
    expect(stored.map((p) => p.serializedPermit.signature)).toEqual(signatures(granted));
  });

  test("removes stored permits when every one fails the check", async ({
    createCredentialService,
    createMockStorage,
    relayer,
  }) => {
    const permitStorage = createMockStorage();
    const service = createCredentialService({ permitStorage });
    await service.grantPermit([A], { signer: USER });
    await storeUnverifiedPermit(permitStorage, relayer, [A], { replace: true });

    expect(await service.hasPermit([A])).toBe(false);
    expect(await storedPermits(permitStorage)).toEqual([]);
  });

  test("coverage comes from the signed message, not the stored copy", async ({
    createCredentialService,
    createMockStorage,
  }) => {
    const permitStorage = createMockStorage();
    const service = createCredentialService({ permitStorage });
    await service.grantPermit([A], { signer: USER });
    const [granted] = await storedPermits(permitStorage);
    await permitStorage.set(DIRECT_SCOPE_KEY, [{ ...granted!, contractAddresses: [A, B] }]);

    expect(await service.hasPermit([A])).toBe(true);
    expect(await service.hasPermit([B])).toBe(false);
  });

  test.for([
    ["the key pair fails to parse", "parseTransportKeyPair"],
    ["the FHE backend fails to initialize", "initPermitVerification"],
  ] as const)(
    "keeps stored permits it could not check because %s",
    async ([, method], { createCredentialService, createMockStorage, relayer }) => {
      const permitStorage = createMockStorage();
      const service = createCredentialService({ permitStorage });
      await service.grantPermit([A], { signer: USER });
      const stored = await storedPermits(permitStorage);
      const offline = new Error("backend offline");
      vi.mocked(relayer[method]).mockRejectedValueOnce(offline);

      const error = await service.hasPermit([A]).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PermitCheckUnavailableError);
      expect((error as PermitCheckUnavailableError).cause).toBe(offline);
      expect(await storedPermits(permitStorage)).toEqual(stored);
      expect(await service.hasPermit([A])).toBe(true);
    },
  );

  test("hasPermit rejects for a delegation permit it could not check", async ({
    credentialService,
    relayer,
  }) => {
    await credentialService.grantPermit([A], { signer: USER, delegator: DELEGATOR });
    vi.mocked(relayer.initPermitVerification).mockRejectedValueOnce(new Error("backend offline"));

    await expect(credentialService.hasPermit([A], DELEGATOR)).rejects.toBeInstanceOf(
      PermitCheckUnavailableError,
    );
    expect(await credentialService.hasPermit([A], DELEGATOR)).toBe(true);
  });

  test("rejects and removes nothing when the backend serves another chain", async ({
    createCredentialService,
    createMockStorage,
    relayer,
    signer,
  }) => {
    const permitStorage = createMockStorage();
    const service = createCredentialService({ permitStorage });
    await service.grantPermit([A], { signer: USER });
    const stored = await storedPermits(permitStorage);
    vi.mocked(signer.signTypedData).mockClear();
    Object.assign(relayer, { chain: createMockChain({ id: 1 }) });

    await expect(service.hasPermit([A])).rejects.toBeInstanceOf(PermitCheckUnavailableError);
    await expect(service.grantPermit([A], { signer: USER })).rejects.toBeInstanceOf(
      PermitCheckUnavailableError,
    );
    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(await storedPermits(permitStorage)).toEqual(stored);
  });

  test.for([
    ["delegator", { encryptedDataOwnerAddress: DELEGATOR }],
    ["signer", { signerAddress: DELEGATOR_B }],
  ] as const)(
    "drops a valid permit whose signed message names another %s",
    async ([, signed], { createCredentialService, createMockStorage, relayer }) => {
      const permitStorage = createMockStorage();
      const service = createCredentialService({ permitStorage });
      await service.grantPermit([A], { signer: USER });
      const parse = vi.mocked(relayer.parseSignedDecryptionPermit);
      const verify = parse.getMockImplementation()!;
      parse.mockImplementation(async (parameters) =>
        Object.assign(await verify(parameters), signed),
      );

      expect(await service.hasPermit([A])).toBe(false);
      expect(await storedPermits(permitStorage)).toEqual([]);
    },
  );

  test.for([
    ["the key pair fails to parse", "parseTransportKeyPair"],
    ["the FHE backend fails to initialize", "initPermitVerification"],
  ] as const)(
    "grantPermit never signs when %s",
    async ([, method], { credentialService, relayer, signer }) => {
      const granted = await credentialService.grantPermit([A], { signer: USER });
      vi.mocked(signer.signTypedData).mockClear();
      vi.mocked(relayer[method]).mockRejectedValueOnce(new Error("backend offline"));

      await expect(credentialService.grantPermit([A], { signer: USER })).rejects.toBeInstanceOf(
        PermitCheckUnavailableError,
      );
      expect(signer.signTypedData).not.toHaveBeenCalled();

      expect(signatures(await credentialService.grantPermit([A], { signer: USER }))).toEqual(
        signatures(granted),
      );
      expect(signer.signTypedData).not.toHaveBeenCalled();
    },
  );

  test("grantDelegationPermit never signs when the stored permits cannot be checked", async ({
    createCredentialService,
    relayer,
    signer,
  }) => {
    const emitEvent = vi.fn();
    const service = createCredentialService({ emitEvent });
    await service.grantPermit([A], { signer: USER, delegator: DELEGATOR });
    vi.mocked(signer.signTypedData).mockClear();
    vi.mocked(relayer.initPermitVerification).mockRejectedValueOnce(new Error("backend offline"));

    await expect(
      service.grantPermit([A], { signer: USER, delegator: DELEGATOR }),
    ).rejects.toBeInstanceOf(PermitCheckUnavailableError);
    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ZamaSDKEvents.PermitError,
        operation: "grantDelegationPermit",
        error: expect.any(PermitCheckUnavailableError),
      }),
    );
  });

  test("grantPermit evicts a key pair the stored permits cannot be checked with", async ({
    credentialService,
    relayer,
  }) => {
    await credentialService.grantPermit([A], { signer: USER });
    vi.mocked(relayer.parseTransportKeyPair).mockRejectedValueOnce(
      new Error("invalid TransportKeyPairKeyPair"),
    );

    await expect(credentialService.grantPermit([A], { signer: USER })).rejects.toBeInstanceOf(
      InvalidTransportKeyPairError,
    );

    await credentialService.grantPermit([A], { signer: USER });
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledTimes(2);
  });

  test("recoverPermits keeps stored permits it could not check and signs nothing", async ({
    credentialService,
    relayer,
    signer,
  }) => {
    const granted = await credentialService.grantPermit([A, B], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();
    vi.mocked(relayer.initPermitVerification).mockRejectedValueOnce(new Error("backend offline"));

    await credentialService.recoverPermits([A], {
      signer: USER,
      staleSignatures: signatures(granted),
    });

    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(await credentialService.hasPermit([A, B])).toBe(true);
  });

  test("recoverPermits re-signs only the coverage of verified permits", async ({
    createCredentialService,
    createMockStorage,
    relayer,
    signer,
  }) => {
    const permitStorage = createMockStorage();
    const service = createCredentialService({ permitStorage });
    const granted = await service.grantPermit([A], { signer: USER });
    await storeUnverifiedPermit(permitStorage, relayer, [B, C]);
    vi.mocked(signer.signTypedData).mockClear();

    await service.recoverPermits([A], { signer: USER, staleSignatures: signatures(granted) });

    expect(signedContracts(signer)).toEqual([[A]]);
  });
});

describe("CredentialService signer check", () => {
  test("grantPermit refuses a wallet on another account before any work and emits a PermitError", async ({
    createCredentialService,
    relayer,
    signer,
  }) => {
    const emitEvent = vi.fn();
    const service = createCredentialService({ emitEvent });

    const error = await service.grantPermit([A], { signer: DELEGATOR }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(WalletAccountChangedError);
    expect(error).toMatchObject({
      operation: "grantPermit",
      expectedAddress: DELEGATOR,
      actualAddress: USER,
    });
    expect(relayer.generateTransportKeyPair).not.toHaveBeenCalled();
    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: ZamaSDKEvents.PermitError, operation: "grantPermit", error }),
    );
  });

  test("grantPermit accepts the signer in any letter case", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit([A], { signer: USER.toLowerCase() as Address });

    expect(signer.signTypedData).toHaveBeenCalledOnce();
  });

  test("recoverPermits refuses a wallet on another account before any work and emits a PermitError", async ({
    createCredentialService,
    relayer,
    signer,
    storage,
  }) => {
    const emitEvent = vi.fn();
    const service = createCredentialService({ emitEvent });
    await service.grantPermit([A], { signer: USER, delegator: DELEGATOR_B });
    const stored = await storedPermits(storage);
    vi.mocked(signer.signTypedData).mockClear();
    vi.mocked(relayer.generateTransportKeyPair).mockClear();

    const error = await service
      .recoverPermits([A], { signer: DELEGATOR, delegator: DELEGATOR_B })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(WalletAccountChangedError);
    expect(error).toMatchObject({ operation: "grantDelegationPermit" });
    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(relayer.generateTransportKeyPair).not.toHaveBeenCalled();
    expect(await storedPermits(storage)).toEqual(stored);
    expect(emitEvent).toHaveBeenCalledOnce();
    expect(emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ZamaSDKEvents.PermitError,
        operation: "grantDelegationPermit",
        error,
      }),
    );
  });

  test("grantPermit returns the signer's stored permit when the wallet switches during the permit check", async ({
    credentialService,
    relayer,
    signer,
  }) => {
    const granted = await credentialService.grantPermit([A], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();
    vi.mocked(relayer.initPermitVerification).mockImplementationOnce(async () => {
      switchAccount(signer, DELEGATOR);
    });

    const resolved = await credentialService.grantPermit([A], { signer: USER });

    expect(signatures(resolved)).toEqual(signatures(granted));
    expect(signer.signTypedData).not.toHaveBeenCalled();
  });

  test("grantPermit refuses to sign when the wallet switches account while the key pair loads", async ({
    credentialService,
    relayer,
    signer,
  }) => {
    const generate = vi.mocked(relayer.generateTransportKeyPair);
    const keypair = generate.getMockImplementation()!;
    generate.mockImplementationOnce(async (...args) => {
      switchAccount(signer, DELEGATOR);
      return keypair(...args);
    });

    const error = await credentialService
      .grantPermit([A], { signer: USER })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(WalletAccountChangedError);
    expect(error).toMatchObject({ expectedAddress: USER, actualAddress: DELEGATOR });
    expect(signer.signTypedData).not.toHaveBeenCalled();
  });

  test("recoverPermits keeps its signer when the wallet switches during the scope clear", async ({
    credentialService,
    signer,
    storage,
  }) => {
    // 12 contracts chunk into two permits: mark one stale, the other survives.
    const granted = await credentialService.grantPermit(ADDRS.slice(0, 12), { signer: USER });
    const [stalePermit, survivor] = granted.permissions;
    vi.mocked(signer.signTypedData).mockClear();
    const remove = storage.delete.bind(storage);
    vi.spyOn(storage, "delete").mockImplementationOnce(async (key) => {
      switchAccount(signer, DELEGATOR);
      return remove(key);
    });

    await expect(
      credentialService.recoverPermits([A], {
        signer: USER,
        staleSignatures: [stalePermit!.serializedPermit.signature],
      }),
    ).rejects.toBeInstanceOf(WalletAccountChangedError);

    expect(signer.signTypedData).not.toHaveBeenCalled();
    switchAccount(signer, USER);
    expect(await credentialService.hasPermit(survivor!.contractAddresses)).toBe(true);
    expect(await credentialService.hasPermit(stalePermit!.contractAddresses)).toBe(false);
  });
});

describe("CredentialService.allow", () => {
  test("creates a permit and stores it on the first call", async ({
    credentialService,
    signer,
  }) => {
    expect(await credentialService.hasPermit([A])).toBe(false);
    await credentialService.grantPermit([A], { signer: USER });
    expect(await credentialService.hasPermit([A])).toBe(true);
    expect(signer.signTypedData).toHaveBeenCalled();
  });

  test("does not re-prompt when an existing permit covers the requested set", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit([A], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();
    const second = await credentialService.grantPermit([A], { signer: USER });
    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(second.permissions).toHaveLength(1);
  });

  test("only prompts for uncovered contracts on partial coverage", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit([A], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();
    await credentialService.grantPermit([A, B], { signer: USER });
    // Only B uncovered → exactly one signing prompt
    expect(signer.signTypedData).toHaveBeenCalledOnce();
    expect(await credentialService.hasPermit([A, B])).toBe(true);
  });

  test("chunks 23 addresses into 3 wallet prompts", async ({ credentialService, signer }) => {
    await credentialService.grantPermit(ADDRS, { signer: USER });
    // Boundary mock: chunk size 10 means ceil(23/10) = 3 user-visible signing prompts.
    expect(signer.signTypedData).toHaveBeenCalledTimes(3);
    expect(await credentialService.hasPermit(ADDRS)).toBe(true);
  });

  test("delegated allow does not satisfy direct-decrypt isAllowed", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit([A], { signer: USER, delegator: DELEGATOR });
    expect(signer.signTypedData).toHaveBeenCalledOnce();
    // Direct scope still not covered.
    expect(await credentialService.hasPermit([A])).toBe(false);
    // Delegated scope is covered.
    expect(await credentialService.hasPermit([A], DELEGATOR)).toBe(true);
  });

  test("warms a keypair without prompting for permits when contracts is empty", async ({
    credentialService,
    signer,
  }) => {
    const result = await credentialService.grantPermit([], { signer: USER });
    expect(result.keypair.publicKey).toBeDefined();
    expect(result.permissions).toEqual([]);
    expect(signer.signTypedData).not.toHaveBeenCalled();
  });
});

describe("CredentialService transport-key-pair self-heal", () => {
  test("evicts the stale key pair and throws a typed error when the relayer rejects it", async ({
    credentialService,
    relayer,
  }) => {
    // warm: generate + store one key pair
    await credentialService.grantPermit([], { signer: USER });
    // The relayer can't re-derive the stored key pair (e.g. post KMS/TKMS rotation).
    vi.mocked(relayer.parseTransportKeyPair).mockRejectedValueOnce(
      new Error("invalid TransportKeyPairKeyPair"),
    );

    await expect(credentialService.grantPermit([A], { signer: USER })).rejects.toBeInstanceOf(
      InvalidTransportKeyPairError,
    );
    // Eviction cleared the cache but did not itself regenerate.
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();

    // Self-heal: the next resolution regenerates a fresh key pair and succeeds.
    await credentialService.grantPermit([B], { signer: USER });
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledTimes(2);
  });

  test("does not evict on an unrelated signing failure", async ({ credentialService, relayer }) => {
    await credentialService.grantPermit([], { signer: USER });
    vi.mocked(relayer.parseTransportKeyPair).mockRejectedValueOnce(new Error("network glitch"));

    await expect(credentialService.grantPermit([A], { signer: USER })).rejects.toBeInstanceOf(
      SigningFailedError,
    );
    // Key pair left intact → the next grant reuses it, no regeneration.
    await credentialService.grantPermit([B], { signer: USER });
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();
  });

  test("does not evict the key pair when the wallet signing call fails", async ({
    credentialService,
    relayer,
    signer,
  }) => {
    await credentialService.grantPermit([], { signer: USER });
    vi.mocked(signer.signTypedData).mockRejectedValueOnce(
      new Error("invalid TransportKeyPairKeyPair"),
    );

    await expect(credentialService.grantPermit([A], { signer: USER })).rejects.toBeInstanceOf(
      SigningFailedError,
    );
    await credentialService.grantPermit([B], { signer: USER });
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();
  });
});

describe("CredentialService.recoverPermits", () => {
  test("drops every permit in the scope and restores the prior coverage in one prompt", async ({
    credentialService,
    relayer,
    signer,
  }) => {
    const granted = await credentialService.grantPermit([A, B], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();

    const recovered = await credentialService.recoverPermits([A], {
      signer: USER,
      staleSignatures: signatures(granted),
    });

    // One signature re-signed the scope's full prior coverage, not just A,
    // and the returned credentials cover the requested contract.
    expect(signer.signTypedData).toHaveBeenCalledOnce();
    expect(recovered.permissions.flatMap((p) => p.contractAddresses)).toContain(A);
    expect(await credentialService.hasPermit([A, B])).toBe(true);
    // The key pair is untouched: only the permits embed the dead context.
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();
  });

  test("a second recovery for the already-replaced permits re-signs nothing", async ({
    credentialService,
    signer,
  }) => {
    const granted = await credentialService.grantPermit([A, B], { signer: USER });
    const stale = signatures(granted);
    vi.mocked(signer.signTypedData).mockClear();

    // Two sequential decrypt failures carrying the same dead permits: the first
    // recovery settles and clears the map entry, so only permit identity can
    // tell the second one that the scope is already healed.
    await credentialService.recoverPermits([A], { signer: USER, staleSignatures: stale });
    await credentialService.recoverPermits([A], { signer: USER, staleSignatures: stale });

    expect(signer.signTypedData).toHaveBeenCalledOnce();
    expect(await credentialService.hasPermit([A, B])).toBe(true);
  });

  test("recovers when only one of the failing permits is still stored", async ({
    credentialService,
    signer,
  }) => {
    const granted = await credentialService.grantPermit([A, B], { signer: USER });
    const replaced = signatures(granted);
    const recovered = await credentialService.recoverPermits([A], {
      signer: USER,
      staleSignatures: replaced,
    });
    vi.mocked(signer.signTypedData).mockClear();

    // One of the two named permits is still stored, so the failure is a genuine
    // revocation and eviction proceeds.
    await credentialService.recoverPermits([A], {
      signer: USER,
      staleSignatures: [...replaced, ...signatures(recovered)],
    });

    expect(signer.signTypedData).toHaveBeenCalledOnce();
  });

  test("skips eviction when none of the failing permits is still stored", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit([A, B], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();

    await credentialService.recoverPermits([A], {
      signer: USER,
      staleSignatures: [`0x${"de".repeat(65)}`],
    });

    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(await credentialService.hasPermit([A, B])).toBe(true);
  });

  test("recovers unconditionally when the failing signatures are not given", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit([A, B], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();

    await credentialService.recoverPermits([A], { signer: USER });
    await credentialService.recoverPermits([A], { signer: USER });

    expect(signer.signTypedData).toHaveBeenCalledTimes(2);
  });

  test("concurrent recoveries in the same scope share one evict-and-regrant", async ({
    credentialService,
    signer,
  }) => {
    const granted = await credentialService.grantPermit([A, B], { signer: USER });
    const stale = signatures(granted);
    vi.mocked(signer.signTypedData).mockClear();

    await Promise.all([
      credentialService.recoverPermits([A], { signer: USER, staleSignatures: stale }),
      credentialService.recoverPermits([B], { signer: USER, staleSignatures: stale }),
    ]);

    // The joiner awaited the leader's re-grant and found its contract already
    // covered: one wallet prompt total, not one per decrypt call.
    expect(signer.signTypedData).toHaveBeenCalledOnce();
  });

  test("scopes recovery to the delegator: direct permits survive a delegated recover", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit([A], { signer: USER });
    await credentialService.grantPermit([A], { signer: USER, delegator: DELEGATOR });
    vi.mocked(signer.signTypedData).mockClear();

    await credentialService.recoverPermits([A], { signer: USER, delegator: DELEGATOR });
    expect(signer.signTypedData).toHaveBeenCalledOnce();

    // The direct-scope permit was untouched, so no re-prompt.
    vi.mocked(signer.signTypedData).mockClear();
    await credentialService.grantPermit([A], { signer: USER });
    expect(signer.signTypedData).not.toHaveBeenCalled();
  });

  test("a failed permit read skips eviction and keeps the prior coverage", async ({
    createCredentialService,
    createMockStorage,
    signer,
  }) => {
    const permitStorage = createMockStorage();
    const service = createCredentialService({ permitStorage });
    await service.grantPermit([A, B], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();

    const realGet = permitStorage.get;
    let failNext = true;
    permitStorage.get = async (key) => {
      if (failNext) {
        failNext = false;
        throw new Error("storage unavailable");
      }
      return realGet(key);
    };

    await expect(service.recoverPermits([A], { signer: USER })).resolves.toMatchObject({
      keypair: expect.objectContaining({ publicKey: expect.any(String) }),
    });

    // Nothing was cleared and nothing was re-signed: the retry decrypts with
    // the dead permit and the coverage survives for the next attempt.
    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(await service.hasPermit([A, B])).toBe(true);
  });

  test("recovers normally on the next call once the permit read succeeds again", async ({
    createCredentialService,
    createMockStorage,
    signer,
  }) => {
    const permitStorage = createMockStorage();
    const service = createCredentialService({ permitStorage });
    await service.grantPermit([A, B], { signer: USER });

    const realGet = permitStorage.get;
    let failNext = true;
    permitStorage.get = async (key) => {
      if (failNext) {
        failNext = false;
        throw new Error("storage unavailable");
      }
      return realGet(key);
    };
    await service.recoverPermits([A], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();

    await service.recoverPermits([A], { signer: USER });

    expect(signer.signTypedData).toHaveBeenCalledOnce();
    expect(await service.hasPermit([A, B])).toBe(true);
  });

  test("re-signs the requested contracts when the stored permit list is unparseable", async ({
    createCredentialService,
    createMockStorage,
    signer,
  }) => {
    const permitStorage = createMockStorage();
    const service = createCredentialService({ permitStorage });
    const granted = await service.grantPermit([A], { signer: USER });
    const scopeKey = vi
      .mocked(permitStorage.set)
      .mock.calls.map(([key]) => key)
      .find((key) => key.startsWith("permits:"))!;
    await permitStorage.set(scopeKey, { not: "a permit list" });
    vi.mocked(signer.signTypedData).mockClear();

    await service.recoverPermits([A], { signer: USER, staleSignatures: signatures(granted) });

    // `list` self-clears the corrupt scope and reports it empty, so the prior
    // coverage is unrecoverable by definition and only `contracts` is re-signed.
    expect(signer.signTypedData).toHaveBeenCalledOnce();
    expect(await service.hasPermit([A])).toBe(true);
  });

  test("a failed eviction does not mask the re-grant", async ({
    createCredentialService,
    createMockStorage,
    signer,
  }) => {
    const permitStorage = createMockStorage();
    const service = createCredentialService({ permitStorage });
    await service.grantPermit([A, B], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();
    permitStorage.delete = async () => {
      throw new Error("storage unavailable");
    };

    // C is outside the prior coverage, so the re-grant is observable even
    // though the failed eviction left the dead permits in place.
    await expect(service.recoverPermits([C], { signer: USER })).resolves.toMatchObject({
      keypair: expect.objectContaining({ publicKey: expect.any(String) }),
    });
    expect(signer.signTypedData).toHaveBeenCalledOnce();
  });

  test("a failed re-grant restores the non-stale permits and evicts the stale ones", async ({
    credentialService,
    signer,
  }) => {
    // 12 contracts chunk into two permits: mark one stale, the other survives.
    const granted = await credentialService.grantPermit(ADDRS.slice(0, 12), { signer: USER });
    const [stalePermit, survivor] = granted.permissions;
    vi.mocked(signer.signTypedData).mockRejectedValueOnce(new Error("signer offline"));

    await expect(
      credentialService.recoverPermits(stalePermit!.contractAddresses, {
        signer: USER,
        staleSignatures: [stalePermit!.serializedPermit.signature],
      }),
    ).rejects.toBeInstanceOf(SigningFailedError);

    expect(await credentialService.hasPermit(survivor!.contractAddresses)).toBe(true);
    expect(await credentialService.hasPermit(stalePermit!.contractAddresses)).toBe(false);
  });

  test("a rejected re-grant prompt also restores the non-stale permits", async ({
    credentialService,
    signer,
  }) => {
    const granted = await credentialService.grantPermit(ADDRS.slice(0, 12), { signer: USER });
    const [stalePermit, survivor] = granted.permissions;
    vi.mocked(signer.signTypedData).mockRejectedValueOnce(new Error("User rejected the request."));

    await expect(
      credentialService.recoverPermits([A], {
        signer: USER,
        staleSignatures: [stalePermit!.serializedPermit.signature],
      }),
    ).rejects.toBeInstanceOf(SigningRejectedError);

    expect(await credentialService.hasPermit(survivor!.contractAddresses)).toBe(true);
  });

  test("a failed re-grant with no stale signatures restores everything", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit([A, B], { signer: USER });
    vi.mocked(signer.signTypedData).mockRejectedValueOnce(new Error("signer offline"));

    await expect(credentialService.recoverPermits([A], { signer: USER })).rejects.toBeInstanceOf(
      SigningFailedError,
    );

    expect(await credentialService.hasPermit([A, B])).toBe(true);
    // The restored coverage serves the next grant without a new prompt.
    vi.mocked(signer.signTypedData).mockClear();
    await credentialService.grantPermit([A, B], { signer: USER });
    expect(signer.signTypedData).not.toHaveBeenCalled();
  });
});

describe("CredentialService chain switching", () => {
  test("signs permits against the active chain's relayer after switchChain", async ({
    createCredentialService,
  }) => {
    // A `CredentialService` outlives chain-only switches (LifecycleService keeps
    // credentials across them). Permits are EIP-712-signed against the *active*
    // chain's decryption domain, so post-switch grants must route through the new
    // chain's backend: not the one active at construction (SDK-458 regression).
    const relayerA = createMockRelayer();
    const relayerB = createMockRelayer();
    const router = createMockRouter({
      chains: [createMockChain({ id: 1 }), createMockChain({ id: 2 })],
      relayers: { 1: relayerA, 2: relayerB },
      activeChainId: 1,
    });
    const credentialService = createCredentialService({ router });

    await credentialService.grantPermit([A], { signer: USER });
    expect(relayerA.signDecryptionPermit).toHaveBeenCalledOnce();
    expect(relayerB.signDecryptionPermit).not.toHaveBeenCalled();

    router.switchChain(2);
    await credentialService.grantPermit([B], { signer: USER });
    expect(relayerB.signDecryptionPermit).toHaveBeenCalledOnce();
  });

  test("permits are keyed by the router chain, not the wallet account", async ({
    createCredentialService,
  }) => {
    // The permit storage key follows the router's active chain: the same chain
    // its EIP-712 domain is signed against, so a permit granted on one chain is
    // invisible on another and reappears on switch-back. The mock signer's fixed
    // account.chainId (31337) is deliberately unrelated to the router chains
    // here, proving the key no longer derives from the wallet account.
    const router = createMockRouter({
      chains: [createMockChain({ id: 1 }), createMockChain({ id: 2 })],
      activeChainId: 1,
    });
    const credentialService = createCredentialService({ router });

    await credentialService.grantPermit([A], { signer: USER });
    expect(await credentialService.hasPermit([A])).toBe(true);

    router.switchChain(2);
    expect(await credentialService.hasPermit([A])).toBe(false);

    router.switchChain(1);
    expect(await credentialService.hasPermit([A])).toBe(true);
  });
});

describe("CredentialService.isAllowed", () => {
  test("returns false when no keypair exists, true vacuously for empty contracts", async ({
    credentialService,
    signer,
  }) => {
    expect(await credentialService.hasPermit([A])).toBe(false);
    expect(await credentialService.hasPermit([])).toBe(true);
    expect(signer.signTypedData).not.toHaveBeenCalled();
  });
});

describe("CredentialService.batchHasPermit", () => {
  test("reports coverage per contract from one check, without prompting", async ({
    credentialService,
    relayer,
    signer,
  }) => {
    await credentialService.grantPermit([A, B], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();
    vi.mocked(relayer.parseSignedDecryptionPermit).mockClear();

    const coverage = await credentialService.batchHasPermit([A, B, C]);

    expect(coverage).toEqual(
      new Map([
        [checksum(A), true],
        [checksum(B), true],
        [checksum(C), false],
      ]),
    );
    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(relayer.parseSignedDecryptionPermit).toHaveBeenCalledTimes(1);
  });

  test("reports every contract uncovered when no keypair exists", async ({ credentialService }) => {
    expect(await credentialService.batchHasPermit([A, B])).toEqual(
      new Map([
        [checksum(A), false],
        [checksum(B), false],
      ]),
    );
  });

  test("returns an empty map for an empty list without reading storage", async ({
    credentialService,
    storage,
  }) => {
    await credentialService.grantPermit([A], { signer: USER });
    const get = vi.spyOn(storage, "get");

    expect(await credentialService.batchHasPermit([])).toEqual(new Map());
    expect(get).not.toHaveBeenCalled();
  });

  test("rejects when it could not check the stored permits", async ({
    credentialService,
    relayer,
  }) => {
    await credentialService.grantPermit([A], { signer: USER });
    vi.mocked(relayer.initPermitVerification).mockRejectedValueOnce(new Error("backend offline"));

    await expect(credentialService.batchHasPermit([A])).rejects.toBeInstanceOf(
      PermitCheckUnavailableError,
    );
    expect(await credentialService.batchHasPermit([A])).toEqual(new Map([[checksum(A), true]]));
  });
});

describe("CredentialService.revokePermits", () => {
  test("clears all direct-scope permits when called with no args", async ({
    credentialService,
  }) => {
    await credentialService.grantPermit([A, B], { signer: USER });
    await credentialService.revokePermits();
    expect(await credentialService.hasPermit([A])).toBe(false);
  });

  test("removes permits that touch the specified contracts", async ({ credentialService }) => {
    await credentialService.grantPermit([A, B], { signer: USER });
    await credentialService.revokePermits([A]);
    expect(await credentialService.hasPermit([A])).toBe(false);
    expect(await credentialService.hasPermit([B])).toBe(false);
  });
});

describe("CredentialService.clearCredentials", () => {
  test("wipes both keypair and permits", async ({ credentialService }) => {
    await credentialService.grantPermit([A], { signer: USER });
    await credentialService.clearCredentials();
    expect(await credentialService.hasPermit([A])).toBe(false);
  });
});

describe("CredentialService.handleWalletAccountChange", () => {
  test("address change cascade-clears previous signer credentials", async ({
    credentialService,
  }) => {
    await credentialService.grantPermit([A], { signer: USER });
    expect(await credentialService.hasPermit([A])).toBe(true);

    await credentialService.handleWalletAccountChange({ address: USER }, { address: DELEGATOR });

    expect(await credentialService.hasPermit([A])).toBe(false);
  });

  test("does not warm keypairs during wallet lifecycle cleanup", async ({
    createCredentialService,
    relayer,
  }) => {
    const credentialService = createCredentialService();
    vi.mocked(relayer.generateTransportKeyPair).mockClear();

    await credentialService.handleWalletAccountChange(undefined, { address: USER });

    expect(relayer.generateTransportKeyPair).not.toHaveBeenCalled();
  });
});

describe("CredentialService.allow signing-error wrapping", () => {
  // `test.for` forwards the fixture context as the second arg; `test.each` only splats the row.
  test.for([
    {
      label: "EIP-1193 code 4001",
      reject: () => Object.assign(new Error("rejected"), { code: 4001 }),
      expected: SigningRejectedError,
    },
    {
      label: "message contains 'user rejected'",
      reject: () => new Error("MetaMask Tx Signature: User rejected the transaction."),
      expected: SigningRejectedError,
    },
    {
      label: "message contains 'user denied'",
      reject: () => new Error("user denied message signature"),
      expected: SigningRejectedError,
    },
    {
      label: "generic Error",
      reject: () => new Error("network unreachable"),
      expected: SigningFailedError,
    },
    { label: "non-Error throw", reject: () => "boom", expected: SigningFailedError },
  ])(
    "$label is wrapped via SigningError taxonomy",
    async ({ reject, expected }, { credentialService, signer }) => {
      vi.mocked(signer.signTypedData).mockRejectedValueOnce(reject());
      await expect(credentialService.grantPermit([A], { signer: USER })).rejects.toThrow(expected);
    },
  );
});

describe("CredentialService.allow signing-error event emission", () => {
  test("emits a PermitError event with operation=grantPermit on signing failure", async ({
    createCredentialService,
    signer,
  }) => {
    const emitEvent = vi.fn();
    const service = createCredentialService({ emitEvent });
    vi.mocked(signer.signTypedData).mockRejectedValueOnce(new Error("network unreachable"));

    await expect(service.grantPermit([A], { signer: USER })).rejects.toThrow(SigningFailedError);

    expect(emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ZamaSDKEvents.PermitError,
        operation: "grantPermit",
        error: expect.any(SigningFailedError),
      }),
    );
  });

  test("reports operation=grantDelegationPermit for a delegated grant", async ({
    createCredentialService,
    signer,
  }) => {
    const emitEvent = vi.fn();
    const service = createCredentialService({ emitEvent });
    vi.mocked(signer.signTypedData).mockRejectedValueOnce(new Error("network unreachable"));

    await expect(service.grantPermit([A], { signer: USER, delegator: DELEGATOR })).rejects.toThrow(
      SigningFailedError,
    );

    expect(emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ZamaSDKEvents.PermitError,
        operation: "grantDelegationPermit",
      }),
    );
  });

  test("does not emit a PermitError event on success", async ({ createCredentialService }) => {
    const emitEvent = vi.fn();
    const service = createCredentialService({ emitEvent });

    await service.grantPermit([A], { signer: USER });

    expect(emitEvent).not.toHaveBeenCalled();
  });

  // No signer configured is a failure mode that pre-dates any signing attempt:
  // #requireSigner throws directly, before #vault.getOrCreate is ever reached.
  // Constructs CredentialService directly (not via createCredentialService,
  // whose factory always falls back to a configured signer) to reach it.
  test("emits a PermitError event for a failure before any signing (no signer configured)", async ({
    relayer,
    storage,
  }) => {
    const emitEvent = vi.fn();
    const service = new CredentialService({
      router: createMockRouter({ relayer }),
      signer: undefined,
      transportKeyPairTTL: 86400,
      permitTTL: 1,
      storage,
      logger: new LoggerService(),
      emitEvent,
    });

    await expect(service.grantPermit([A], { signer: USER })).rejects.toBeInstanceOf(
      SignerNotConfiguredError,
    );

    expect(emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ZamaSDKEvents.PermitError,
        operation: "grantPermit",
        error: expect.any(SignerNotConfiguredError),
      }),
    );
  });
});

describe("CredentialService delegator-scope isolation", () => {
  test("revokePermits() with no args wipes both direct and delegated scopes", async ({
    credentialService,
  }) => {
    await credentialService.grantPermit([A], { signer: USER });
    await credentialService.grantPermit([A], { signer: USER, delegator: DELEGATOR_B });

    await credentialService.revokePermits();

    expect(await credentialService.hasPermit([A])).toBe(false);
    expect(await credentialService.hasPermit([A], DELEGATOR_B)).toBe(false);
  });

  test("revokePermits([contracts]) only touches the direct-decrypt scope", async ({
    credentialService,
  }) => {
    await credentialService.grantPermit([A], { signer: USER });
    await credentialService.grantPermit([A], { signer: USER, delegator: DELEGATOR_B });

    await credentialService.revokePermits([A]);

    expect(await credentialService.hasPermit([A])).toBe(false);
    expect(await credentialService.hasPermit([A], DELEGATOR_B)).toBe(true);
  });
});

describe("CredentialService.grantPermit widening", () => {
  test("one signing prompt covers the new contract when the union fits the cap", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit([A, B], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();

    await credentialService.grantPermit([A, B, C], { signer: USER });

    expect(signer.signTypedData).toHaveBeenCalledOnce();
    expect(await credentialService.hasPermit([A, B, C])).toBe(true);

    // Widening replaced the original permit with a unified [A,B,C] payload, so
    // revoking by A cascades to B and C. Chunking would have kept C in a separate
    // permit untouched by the A-revoke.
    await credentialService.revokePermits([A]);
    expect(await credentialService.hasPermit([B])).toBe(false);
    expect(await credentialService.hasPermit([C])).toBe(false);
  });

  test("falls back to chunking when the union exceeds the cap", async ({
    credentialService,
    signer,
  }) => {
    const ten = ADDRS.slice(0, 10);
    const K = ADDRS[10]!;

    await credentialService.grantPermit(ten, { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();

    await credentialService.grantPermit([...ten, K], { signer: USER });

    expect(signer.signTypedData).toHaveBeenCalledOnce();
    expect(await credentialService.hasPermit([...ten, K])).toBe(true);

    // Two independent permits: revoking by an address in the first chunk leaves
    // K's permit intact.
    await credentialService.revokePermits([A]);
    expect(await credentialService.hasPermit([A])).toBe(false);
    expect(await credentialService.hasPermit([K])).toBe(true);
  });

  test("wallet rejection during widening leaves the original permit untouched", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit([A, B], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();
    vi.mocked(signer.signTypedData).mockRejectedValueOnce(
      Object.assign(new Error("rejected"), { code: 4001 }),
    );

    await expect(credentialService.grantPermit([A, B, C], { signer: USER })).rejects.toThrow(
      SigningRejectedError,
    );

    expect(await credentialService.hasPermit([A, B])).toBe(true);
    expect(await credentialService.hasPermit([C])).toBe(false);
  });

  test("widened permit's TTL is anchored to the re-sign, not the original prompt", async ({
    createCredentialService,
    signer,
  }) => {
    // permitTTL=1 day, transportKeyPairTTL=30 days so the transport key pair outlives the
    // test window. Re-sign at t≈23h; if the widened permit still carried the original
    // startTimestamp it would expire at t=24h. Anchoring to the re-sign keeps it usable
    // until t≈47h.
    const credentialService = createCredentialService({
      permitTTL: 1,
      transportKeyPairTTL: 30 * 86400,
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
      await credentialService.grantPermit([A, B], { signer: USER });

      vi.setSystemTime(new Date("2026-01-01T23:00:00Z"));
      vi.mocked(signer.signTypedData).mockClear();
      await credentialService.grantPermit([A, B, C], { signer: USER });

      vi.setSystemTime(new Date("2026-01-02T01:00:00Z"));
      expect(await credentialService.hasPermit([A, B, C])).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("CredentialService scope (opt-in shared-tenant)", () => {
  test("two signers in the same scope share one key pair; permits stay per-signer", async ({
    createCredentialService,
    createMockSigner,
    storage,
    relayer,
  }) => {
    const signerB = createMockSigner(DELEGATOR);
    const serviceA = createCredentialService({ scope: "tenant-1", storage });
    const serviceB = createCredentialService({ scope: "tenant-1", storage, signer: signerB });

    const resultA = await serviceA.grantPermit([A], { signer: USER });
    const resultB = await serviceB.grantPermit([A], { signer: DELEGATOR });

    // Same shared key pair, one generation call...
    expect(resultB.keypair.publicKey).toBe(resultA.keypair.publicKey);
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();
    // ...but independently addressable permits, each signed by its own signer.
    expect(await serviceA.hasPermit([A])).toBe(true);
    expect(await serviceB.hasPermit([A])).toBe(true);
    await serviceA.revokePermits([A]);
    expect(await serviceA.hasPermit([A])).toBe(false);
    expect(await serviceB.hasPermit([A])).toBe(true);
  });

  test("clearCredentials() (signer-level) never deletes the shared key pair", async ({
    createCredentialService,
    createMockSigner,
    storage,
    relayer,
  }) => {
    const signerB = createMockSigner(DELEGATOR);
    const serviceA = createCredentialService({ scope: "tenant-1", storage });
    const serviceB = createCredentialService({ scope: "tenant-1", storage, signer: signerB });

    const before = await serviceA.grantPermit([A], { signer: USER });
    await serviceB.grantPermit([A], { signer: DELEGATOR });
    await serviceA.clearCredentials();

    // serviceA's own permit is gone, but serviceB (same scope) is untouched and the
    // shared key pair itself survives: no second generation call.
    expect(await serviceA.hasPermit([A])).toBe(false);
    expect(await serviceB.hasPermit([A])).toBe(true);
    const after = await serviceA.grantPermit([], { signer: USER });
    expect(after.keypair.publicKey).toBe(before.keypair.publicKey);
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();
  });

  test("revokeTransportKeyPair() invalidates every permit in the scope via the embedded public key, without touching them directly", async ({
    createCredentialService,
    createMockSigner,
    storage,
    relayer,
  }) => {
    const signerB = createMockSigner(DELEGATOR);
    const serviceA = createCredentialService({ scope: "tenant-1", storage });
    const serviceB = createCredentialService({ scope: "tenant-1", storage, signer: signerB });

    await serviceA.grantPermit([A], { signer: USER });
    await serviceB.grantPermit([A], { signer: DELEGATOR });
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();

    await serviceA.revokeTransportKeyPair("tenant-1");

    // No keypair exists yet post-rotation → both report false immediately.
    expect(await serviceA.hasPermit([A])).toBe(false);
    expect(await serviceB.hasPermit([A])).toBe(false);

    // Force regeneration with a *distinct* public key (the fixture's default mock
    // always returns the same static key pair, which would mask the mechanism under
    // test) and confirm the old permit is filtered out as stale by its embedded
    // (now-mismatched) public key: not because the permit itself was deleted.
    // `generateTransportKeyPair` returns an opaque, unconstructable key-pair handle
    // post-#458, so the distinct value is injected at `serializeTransportKeyPair`,
    // the step that actually produces the hex the vault stores, instead.
    vi.mocked(relayer.serializeTransportKeyPair).mockResolvedValueOnce({
      publicKey:
        `0x${"33".repeat(32)}` as unknown as SerializeTransportKeyPairReturnType["publicKey"],
      privateKey:
        `0x${"44".repeat(32)}` as unknown as SerializeTransportKeyPairReturnType["privateKey"],
    });
    const regenerated = await serviceB.grantPermit([], { signer: DELEGATOR });
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledTimes(2);
    expect(regenerated.keypair.publicKey).toBe(`0x${"33".repeat(32)}`);
    expect(await serviceB.hasPermit([A])).toBe(false);
  });

  test("revokeTransportKeyPair() throws when no scope is configured", async ({
    credentialService,
  }) => {
    await expect(credentialService.revokeTransportKeyPair("tenant-1")).rejects.toThrow(
      ConfigurationError,
    );
  });

  test("revokeTransportKeyPair() throws when scopeId doesn't match the configured scope", async ({
    createCredentialService,
  }) => {
    const service = createCredentialService({ scope: "tenant-1" });
    await expect(service.revokeTransportKeyPair("tenant-2")).rejects.toThrow(ConfigurationError);
  });

  test("revokeTransportKeyPair() propagates a storage-delete failure end-to-end, doesn't swallow it", async ({
    createCredentialService,
    storage,
  }) => {
    const service = createCredentialService({ scope: "tenant-1", storage });
    // warm the shared key pair so there's something to delete
    await service.grantPermit([], { signer: USER });
    vi.spyOn(storage, "delete").mockRejectedValueOnce(new Error("delete boom"));

    await expect(service.revokeTransportKeyPair("tenant-1")).rejects.toThrow("delete boom");
  });

  test("warmTransportKeyPairScope() generates the shared key pair without needing a connected wallet", async ({
    createCredentialService,
    createMockSigner,
    storage,
    relayer,
  }) => {
    const signerB = createMockSigner(DELEGATOR);
    const serviceA = createCredentialService({ scope: "tenant-1", storage });
    const serviceB = createCredentialService({ scope: "tenant-1", storage, signer: signerB });

    await serviceA.warmTransportKeyPairScope("tenant-1");
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();

    // serviceB never warmed itself: it finds the same pre-warmed key pair.
    const result = await serviceB.grantPermit([], { signer: DELEGATOR });
    expect(result.keypair.publicKey).toBeDefined();
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();
  });

  test("warmTransportKeyPairScope() throws when no scope is configured", async ({
    credentialService,
  }) => {
    await expect(credentialService.warmTransportKeyPairScope("tenant-1")).rejects.toThrow(
      ConfigurationError,
    );
  });

  test("warmTransportKeyPairScope() throws when scopeId doesn't match the configured scope", async ({
    createCredentialService,
  }) => {
    const service = createCredentialService({ scope: "tenant-1" });
    await expect(service.warmTransportKeyPairScope("tenant-2")).rejects.toThrow(ConfigurationError);
  });
});

const holder = (secret: string | Uint8Array) => new DerivationSecretHolder(secret);

describe("CredentialService derivationSecret (opt-in at-rest wrapping)", () => {
  const SECRET = "correct-horse-battery-staple-and-then-some";

  test("grantPermit and hasPermit work transparently end-to-end when configured", async ({
    createCredentialService,
  }) => {
    const service = createCredentialService({ derivationSecret: holder(SECRET) });
    await service.grantPermit([A], { signer: USER });
    expect(await service.hasPermit([A])).toBe(true);
  });

  test("permits are never wrapped: only the private key is", async ({
    createCredentialService,
    storage,
  }) => {
    const setSpy = vi.spyOn(storage, "set");
    const service = createCredentialService({ derivationSecret: holder(SECRET), storage });

    await service.grantPermit([A], { signer: USER });

    // The permit-list write (PermissionStore) is a plain array of Permission objects,
    // completely untouched by the wrapping logic in TransportKeyPairVault.
    const permitWrite = setSpy.mock.calls.find(([, value]) => Array.isArray(value));
    expect(permitWrite).toBeDefined();
    const permits = permitWrite![1] as Array<Record<string, unknown>>;
    expect(
      (permits[0]?.serializedPermit as Record<string, unknown> | undefined)?.signature,
    ).toBeDefined();
    expect(permits[0]?.contractAddresses).toBeDefined();
    expect(permits[0]?.wrappedPrivateKey).toBeUndefined();

    // The keypair write, in contrast, is wrapped.
    const keypairWrite = setSpy.mock.calls.find(([, value]) => !Array.isArray(value));
    expect(keypairWrite).toBeDefined();
    const keypair = keypairWrite![1] as Record<string, unknown>;
    expect(keypair.wrappedPrivateKey).toBeDefined();
    expect(keypair.privateKey).toBeUndefined();
  });

  test("composes with scope end-to-end: two signers share the wrapped key pair, keep independent permits", async ({
    createCredentialService,
    createMockSigner,
    storage,
    relayer,
  }) => {
    const signerB = createMockSigner(DELEGATOR);
    const serviceA = createCredentialService({
      scope: "tenant-1",
      derivationSecret: holder(SECRET),
      storage,
    });
    const serviceB = createCredentialService({
      scope: "tenant-1",
      derivationSecret: holder(SECRET),
      storage,
      signer: signerB,
    });

    const resultA = await serviceA.grantPermit([A], { signer: USER });
    const resultB = await serviceB.grantPermit([A], { signer: DELEGATOR });

    // The mock relayer returns the same constant key pair on every call, so asserting
    // publicKey equality alone would pass even if serviceB silently regenerated its own
    // key instead of genuinely reading serviceA's wrapped entry. Assert the generator
    // was only invoked once to prove the second call is a real, successfully-decrypted
    // shared read: the same pattern the unwrapped scope-sharing tests above use.
    expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();
    expect(resultB.keypair.publicKey).toBe(resultA.keypair.publicKey);
    expect(await serviceA.hasPermit([A])).toBe(true);
    expect(await serviceB.hasPermit([A])).toBe(true);
  });

  test("hasPermit() never throws, even when the scoped keypair fails to unwrap under a mismatched secret", async ({
    createCredentialService,
    createMockSigner,
    storage,
  }) => {
    // hasPermit() is documented as a safe, no-throw status check: grantPermit()'s
    // fail-loudly-on-scoped-mismatch behavior is right for a mutating operation, but
    // must not leak into this read-only lookup, which every caller (including the
    // React useHasPermit() hook) relies on never rejecting.
    const correctlyConfigured = createCredentialService({
      scope: "tenant-1",
      derivationSecret: holder("correct-horse-battery-staple-and-then-some"),
      storage,
    });
    await correctlyConfigured.grantPermit([A], { signer: USER });

    const signerB = createMockSigner(DELEGATOR);
    const misconfigured = createCredentialService({
      scope: "tenant-1",
      derivationSecret: holder("a-different-secret-and-then-some-more"),
      storage,
      signer: signerB,
    });

    await expect(misconfigured.hasPermit([A])).resolves.toBe(false);
  });

  test("batchHasPermit() never throws when the scoped keypair fails to unwrap under a mismatched secret", async ({
    createCredentialService,
    createMockSigner,
    storage,
  }) => {
    const correctlyConfigured = createCredentialService({
      scope: "tenant-1",
      derivationSecret: holder("correct-horse-battery-staple-and-then-some"),
      storage,
    });
    await correctlyConfigured.grantPermit([A, B], { signer: USER });

    const misconfigured = createCredentialService({
      scope: "tenant-1",
      derivationSecret: holder("a-different-secret-and-then-some-more"),
      storage,
      signer: createMockSigner(DELEGATOR),
    });

    await expect(misconfigured.batchHasPermit([A, B])).resolves.toEqual(
      new Map([
        [checksum(A), false],
        [checksum(B), false],
      ]),
    );
  });

  test("hasPermit() propagates a storage-layer failure unrelated to derivationSecret, instead of swallowing it as 'no permit'", async ({
    createCredentialService,
    storage,
  }) => {
    // hasPermit()'s no-throw contract only covers KeyWrappingError (a documented,
    // expected failure mode of this feature): a genuine backing-storage exception
    // (a broken GenericStorage adapter, IndexedDB quota, etc.) is unrelated to
    // derivationSecret entirely and must not be silently downgraded to "no permit".
    const service = createCredentialService({
      derivationSecret: holder("correct-horse-battery-staple-and-then-some"),
    });
    await service.grantPermit([A], { signer: USER });

    const storageError = new Error("storage backend is unavailable");
    vi.spyOn(storage, "get").mockRejectedValueOnce(storageError);

    await expect(service.hasPermit([A])).rejects.toThrow(storageError);
  });
});
