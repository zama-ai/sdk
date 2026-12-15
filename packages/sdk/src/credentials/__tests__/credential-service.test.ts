import { createMockRouter, describe, expect, test, vi } from "../../test-fixtures";
import type { Address, Hex } from "viem";
import type { SerializeTransportKeyPairReturnType } from "@fhevm/sdk/actions/chain";
import { chainWithoutProtocolConfig, createMockChain } from "../../test-fixtures/chain";
import { createMockRelayer } from "../../test-fixtures/relayer";
import { TEST_ERC1271_SIGNATURE } from "../../test-fixtures/constants";
import { SigningRejectedError, SigningFailedError } from "../../errors/signing";
import {
  InvalidTransportKeyPairError,
  PermitCheckUnavailableError,
  UnifiedPermitNotSupportedError,
} from "../../errors/credential";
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
import { isWildcardPermission } from "../permissions";
import { permissionScopeKey } from "../storage-keys";
import { WILDCARD_PERMIT } from "../utils";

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
  const coverageField =
    "allowedContracts" in eip712.message ? "allowedContracts" : "contractAddresses";
  const unverified: Permission = {
    ...granted,
    contractAddresses: contracts.map(checksum),
    serializedPermit: {
      ...granted.serializedPermit,
      signature: UNVERIFIED_SIGNATURE,
      eip712: { ...eip712, message: { ...eip712.message, [coverageField]: contracts } },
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

/** Contracts named by each EIP-712 payload the signer was asked to sign, V1 or V2. */
function signedContracts(signer: { signTypedData: unknown }): unknown[] {
  return vi
    .mocked(
      signer.signTypedData as (typedData: {
        message: { contractAddresses?: unknown; allowedContracts?: unknown };
      }) => unknown,
    )
    .mock.calls.map(
      ([typedData]) => typedData.message.allowedContracts ?? typedData.message.contractAddresses,
    );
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

  test("hasPermit returns false without a key pair while the active chain is unconfigured", async ({
    createCredentialService,
  }) => {
    const router = createMockRouter();
    const unconfigured = (): never => {
      throw new ConfigurationError("Chain 999 is not configured.");
    };
    vi.spyOn(router, "chain", "get").mockImplementation(unconfigured);
    vi.spyOn(router, "relayer", "get").mockImplementation(unconfigured);

    expect(await createCredentialService({ router }).hasPermit([A])).toBe(false);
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

describe("CredentialService.grantPermit wildcard", () => {
  test("signs a V2 permit with an empty contract list", async ({ credentialService, relayer }) => {
    const result = await credentialService.grantPermit(WILDCARD_PERMIT, { signer: USER });
    expect(result.permissions).toHaveLength(1);
    const [permission] = result.permissions;
    expect(permission?.version).toBe(2);
    expect(permission?.contractAddresses).toEqual([]);
    expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledOnce();
    expect(relayer.signDecryptionPermit).not.toHaveBeenCalled();
  });

  test("reuses an existing wildcard permit without re-prompting", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit(WILDCARD_PERMIT, { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();
    const second = await credentialService.grantPermit(WILDCARD_PERMIT, { signer: USER });
    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(second.permissions).toHaveLength(1);
  });

  test("hasPermit covers an arbitrary contract once a wildcard permit is granted", async ({
    credentialService,
  }) => {
    await credentialService.grantPermit(WILDCARD_PERMIT, { signer: USER });
    expect(await credentialService.hasPermit([A])).toBe(true);
    expect(await credentialService.hasPermit([B, C])).toBe(true);
  });

  test("a plain contracts request does not re-prompt once a wildcard permit covers the scope", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit(WILDCARD_PERMIT, { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();
    const granted = await credentialService.grantPermit([A], { signer: USER });
    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(granted.permissions).toHaveLength(1);
    expect(granted.permissions[0]?.contractAddresses).toEqual([]);
  });

  test("a delegated wildcard grant does not satisfy direct-decrypt coverage", async ({
    credentialService,
  }) => {
    await credentialService.grantPermit(WILDCARD_PERMIT, { signer: USER, delegator: DELEGATOR });
    expect(await credentialService.hasPermit([A])).toBe(false);
    expect(await credentialService.hasPermit([A], DELEGATOR)).toBe(true);
  });

  test("revoking a specific contract also drops a wildcard permit covering it", async ({
    credentialService,
  }) => {
    await credentialService.grantPermit(WILDCARD_PERMIT, { signer: USER });
    expect(await credentialService.hasPermit([A])).toBe(true);
    await credentialService.revokePermits([A]);
    expect(await credentialService.hasPermit([A])).toBe(false);
  });

  test("throws UnifiedPermitNotSupportedError, without prompting the wallet, on a pre-v0.14 chain", async ({
    credentialService,
    relayer,
    signer,
  }) => {
    // Mirrors @fhevm/sdk's real behavior: the chain-version check inside the V2
    // unsigned-payload builder rejects before ever calling the signer.
    vi.mocked(relayer.signUnifiedDecryptionPermit).mockRejectedValueOnce(
      new Error(
        "createUnsignedDecryptionPermitEip712V2 error: Invalid extraData version extraData=0x01",
      ),
    );

    const error = await credentialService
      .grantPermit(WILDCARD_PERMIT, { signer: USER })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnifiedPermitNotSupportedError);
    expect((error as Error).message).toContain("protocol v0.14");
    expect((error as Error).message).not.toContain("contract list");
    expect(signer.signTypedData).not.toHaveBeenCalled();
  });

  describe("on a chain without a ProtocolConfig", () => {
    test.override({ chain: chainWithoutProtocolConfig });

    test("throws UnifiedPermitNotSupportedError, without prompting the wallet", async ({
      credentialService,
      relayer,
    }) => {
      const error = await credentialService
        .grantPermit(WILDCARD_PERMIT, { signer: USER })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(UnifiedPermitNotSupportedError);
      expect((error as Error).message).toMatch(/explicit contract list/);
      expect(relayer.signUnifiedDecryptionPermit).not.toHaveBeenCalled();
    });
  });
});

describe("CredentialService.grantPermit version selection", () => {
  describe("on a chain without a ProtocolConfig", () => {
    test.override({ chain: chainWithoutProtocolConfig });

    test("signs V1", async ({ credentialService, relayer }) => {
      const result = await credentialService.grantPermit([A], { signer: USER });

      expect(relayer.signDecryptionPermit).toHaveBeenCalledOnce();
      expect(relayer.signUnifiedDecryptionPermit).not.toHaveBeenCalled();
      expect(result.permissions[0]?.version).toBe(1);
    });

    test("a delegated grant signs V1", async ({ credentialService, relayer }) => {
      const result = await credentialService.grantPermit([A], {
        signer: USER,
        delegator: DELEGATOR,
      });

      expect(relayer.signDecryptionPermit).toHaveBeenCalledOnce();
      expect(relayer.signUnifiedDecryptionPermit).not.toHaveBeenCalled();
      expect(result.permissions[0]?.version).toBe(1);
    });
  });

  test("signs V2 for a plain contract list when the chain has a ProtocolConfig", async ({
    credentialService,
    relayer,
  }) => {
    const result = await credentialService.grantPermit([A], { signer: USER });

    expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledOnce();
    expect(relayer.signDecryptionPermit).not.toHaveBeenCalled();
    expect(result.permissions).toHaveLength(1);
    const [permission] = result.permissions;
    expect(permission?.version).toBe(2);
    // An explicit contract list must never widen into a wildcard permit.
    expect(permission?.contractAddresses).toEqual([A]);
  });

  test("selects the version from the active chain after switchChain", async ({
    createCredentialService,
  }) => {
    const chainA = createMockChain({ id: 1 });
    const chainB = createMockChain({ id: 2, protocolConfigContractAddress: undefined });
    const relayerA = createMockRelayer({ chain: chainA });
    const relayerB = createMockRelayer({ chain: chainB });
    const router = createMockRouter({
      chains: [chainA, chainB],
      relayers: { 1: relayerA, 2: relayerB },
      activeChainId: 1,
    });
    const credentialService = createCredentialService({ router });

    expect(
      (await credentialService.grantPermit([A], { signer: USER })).permissions[0]?.version,
    ).toBe(2);
    expect(relayerA.signUnifiedDecryptionPermit).toHaveBeenCalledOnce();

    router.switchChain(2);
    expect(
      (await credentialService.grantPermit([B], { signer: USER })).permissions[0]?.version,
    ).toBe(1);
    expect(relayerB.signDecryptionPermit).toHaveBeenCalledOnce();
    expect(relayerB.signUnifiedDecryptionPermit).not.toHaveBeenCalled();
  });

  test("keeps the chain active when the call started, despite a switch mid-flight", async ({
    createCredentialService,
    storage,
  }) => {
    const chainA = createMockChain({ id: 1 });
    const chainB = createMockChain({ id: 2, protocolConfigContractAddress: undefined });
    const relayerA = createMockRelayer({ chain: chainA });
    const relayerB = createMockRelayer({ chain: chainB });
    const router = createMockRouter({
      chains: [chainA, chainB],
      relayers: { 1: relayerA, 2: relayerB },
      activeChainId: 1,
    });
    const credentialService = createCredentialService({ router });
    await credentialService.grantPermit([B], { signer: USER });

    // Switch to a V1-only chain while the transport key pair is read, so before
    // the stored permits are checked and before the widened permit is signed.
    const get = storage.get.bind(storage);
    vi.spyOn(storage, "get").mockImplementationOnce(async (key) => {
      router.switchChain(2);
      return get(key);
    });

    await credentialService.grantPermit([A], { signer: USER });

    expect(relayerA.signUnifiedDecryptionPermit).toHaveBeenCalledTimes(2);
    for (const method of [
      "initPermitVerification",
      "parseSignedDecryptionPermit",
      "parseTransportKeyPair",
      "signDecryptionPermit",
      "signUnifiedDecryptionPermit",
    ] as const) {
      expect(relayerB[method]).not.toHaveBeenCalled();
    }
    expect(await credentialService.hasPermit([A])).toBe(false);
    router.switchChain(1);
    expect(await credentialService.hasPermit([A, B])).toBe(true);
  });

  test("widening an existing V1 permit upgrades to V2 once the chain has a ProtocolConfig", async ({
    createCredentialService,
    storage,
    relayer,
  }) => {
    const v1Relayer = createMockRelayer({ chain: chainWithoutProtocolConfig });
    const v1Router = createMockRouter({ chains: [chainWithoutProtocolConfig], relayer: v1Relayer });
    await createCredentialService({ storage, router: v1Router }).grantPermit([A, B], {
      signer: USER,
    });
    expect(v1Relayer.signDecryptionPermit).toHaveBeenCalledOnce();

    const result = await createCredentialService({ storage }).grantPermit([A, B, C], {
      signer: USER,
    });

    expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledOnce();
    expect(relayer.signDecryptionPermit).not.toHaveBeenCalled();
    expect(result.permissions).toHaveLength(1);
    expect(result.permissions[0]?.version).toBe(2);
    expect(result.permissions[0]?.contractAddresses).toEqual([A, B, C]);
  });

  test("a delegated grant signs V2 when the chain has a ProtocolConfig", async ({
    credentialService,
    relayer,
  }) => {
    const result = await credentialService.grantPermit([A], { signer: USER, delegator: DELEGATOR });

    expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledOnce();
    expect(relayer.signDecryptionPermit).not.toHaveBeenCalled();
    expect(result.permissions[0]?.version).toBe(2);
    expect(result.permissions[0]?.contractAddresses).toEqual([A]);
  });

  test("a stored delegated V2 permit passes the permit check and is reused without a prompt", async ({
    credentialService,
    signer,
  }) => {
    await credentialService.grantPermit([A], { signer: USER, delegator: DELEGATOR });
    vi.mocked(signer.signTypedData).mockClear();
    const second = await credentialService.grantPermit([A], { signer: USER, delegator: DELEGATOR });

    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(second.permissions.map((p) => p.version)).toEqual([2]);
  });

  test("widening a delegated V1 permit upgrades to V2 once the chain has a ProtocolConfig", async ({
    createCredentialService,
    storage,
    relayer,
  }) => {
    const v1Relayer = createMockRelayer({ chain: chainWithoutProtocolConfig });
    const v1Router = createMockRouter({ chains: [chainWithoutProtocolConfig], relayer: v1Relayer });
    await createCredentialService({ storage, router: v1Router }).grantPermit([A, B], {
      signer: USER,
      delegator: DELEGATOR,
    });
    expect(v1Relayer.signDecryptionPermit).toHaveBeenCalledOnce();

    const result = await createCredentialService({ storage }).grantPermit([A, B, C], {
      signer: USER,
      delegator: DELEGATOR,
    });

    expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledOnce();
    expect(relayer.signDecryptionPermit).not.toHaveBeenCalled();
    expect(result.permissions[0]?.version).toBe(2);
    expect(result.permissions[0]?.contractAddresses).toEqual([A, B, C]);
  });

  test("widening an existing V2 permit stays V2, never silently downgrades to V1", async ({
    credentialService,
    relayer,
    signer,
  }) => {
    await credentialService.grantPermit([A, B], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();
    vi.mocked(relayer.signUnifiedDecryptionPermit).mockClear();

    const result = await credentialService.grantPermit([A, B, C], { signer: USER });

    expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledOnce();
    expect(relayer.signDecryptionPermit).not.toHaveBeenCalled();
    expect(result.permissions).toHaveLength(1);
    expect(result.permissions[0]?.version).toBe(2);
    expect(result.permissions[0]?.contractAddresses).toEqual([A, B, C]);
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

  test("recovering a scope holding a wildcard permit re-grants wildcard coverage, not a downgraded address list", async ({
    credentialService,
    signer,
  }) => {
    const granted = await credentialService.grantPermit(WILDCARD_PERMIT, { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();

    const recovered = await credentialService.recoverPermits([A], {
      signer: USER,
      staleSignatures: signatures(granted),
    });

    // One signature restored the scope, and it's still a wildcard permit —
    // not silently downgraded to a finite address list covering only A.
    expect(signer.signTypedData).toHaveBeenCalledOnce();
    expect(recovered.permissions.some(isWildcardPermission)).toBe(true);
    // Proves broad coverage, not just the originally-requested contract A.
    await expect(credentialService.hasPermit([A, B, C])).resolves.toBe(true);
  });

  test("recovering a V2 (non-wildcard) scope re-signs the union as V2", async ({
    credentialService,
    signer,
  }) => {
    const granted = await credentialService.grantPermit([A, B], { signer: USER });
    vi.mocked(signer.signTypedData).mockClear();

    const recovered = await credentialService.recoverPermits([A], {
      signer: USER,
      staleSignatures: signatures(granted),
    });

    expect(signer.signTypedData).toHaveBeenCalledOnce();
    expect(recovered.permissions.every((p) => p.version === 2)).toBe(true);
    expect(recovered.permissions.some(isWildcardPermission)).toBe(false);
    await expect(credentialService.hasPermit([A, B])).resolves.toBe(true);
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
    const chainA = createMockChain({ id: 1 });
    const chainB = createMockChain({ id: 2 });
    const relayerA = createMockRelayer({ chain: chainA });
    const relayerB = createMockRelayer({ chain: chainB });
    const router = createMockRouter({
      chains: [chainA, chainB],
      relayers: { 1: relayerA, 2: relayerB },
      activeChainId: 1,
    });
    const credentialService = createCredentialService({ router });

    await credentialService.grantPermit([A], { signer: USER });
    expect(relayerA.signUnifiedDecryptionPermit).toHaveBeenCalledOnce();
    expect(relayerB.signUnifiedDecryptionPermit).not.toHaveBeenCalled();

    router.switchChain(2);
    await credentialService.grantPermit([B], { signer: USER });
    expect(relayerB.signUnifiedDecryptionPermit).toHaveBeenCalledOnce();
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

describe("CredentialService.clearPermitsAfterInvalidation", () => {
  test("clears stored permits for the active chain", async ({ credentialService }) => {
    await credentialService.grantPermit([A], { signer: USER });
    await expect(credentialService.hasPermit([A])).resolves.toBe(true);

    await credentialService.clearPermitsAfterInvalidation(checksum(USER));

    await expect(credentialService.hasPermit([A])).resolves.toBe(false);
  });

  test("clears same-chain delegated scopes along with the direct scope", async ({
    credentialService,
  }) => {
    await credentialService.grantPermit([A], { signer: USER });
    await credentialService.grantPermit([A], { signer: USER, delegator: DELEGATOR });

    await credentialService.clearPermitsAfterInvalidation(checksum(USER));

    await expect(credentialService.hasPermit([A])).resolves.toBe(false);
    await expect(credentialService.hasPermit([A], DELEGATOR)).resolves.toBe(false);
  });

  test("leaves permits on other chains intact", async ({
    createCredentialService,
    createMockRouter,
    createMockChain,
    relayer,
    signer,
  }) => {
    const chainA = createMockChain({ id: 31337 });
    const chainB = createMockChain({ id: 11155111 });
    const router = createMockRouter({ chains: [chainA, chainB], relayer, activeChainId: 31337 });
    const service = createCredentialService({ router, signer });

    await service.grantPermit([A], { signer: USER });
    await service.grantPermit([A], { signer: USER, delegator: DELEGATOR });

    router.switchChain(11155111);
    await service.grantPermit([B], { signer: USER });

    await service.clearPermitsAfterInvalidation(checksum(USER));

    await expect(service.hasPermit([B])).resolves.toBe(false);

    router.switchChain(31337);
    await expect(service.hasPermit([A])).resolves.toBe(true);
    await expect(service.hasPermit([A], DELEGATOR)).resolves.toBe(true);
  });

  test("a storage failure never propagates — the on-chain write already succeeded", async ({
    createCredentialService,
    storage,
  }) => {
    const service = createCredentialService({ storage });
    await service.grantPermit([A], { signer: USER });
    vi.spyOn(storage, "delete").mockRejectedValue(new Error("storage offline"));

    await expect(service.clearPermitsAfterInvalidation(checksum(USER))).resolves.toBeUndefined();
  });
});

// V2 (unified) permits widen the signature field to a variable-length blob so
// ERC-1271 smart-contract-wallet signers (e.g. Safe multisigs) can sign
// alongside plain 65-byte EOA signatures — see @fhevm/sdk's
// `SignedDecryptionPermitV2`. `packages/sdk`'s own `hex` primitive schema has
// no length constraint, and any relayer-side rejection is wrapped the same
// way as any other signing failure — these tests confirm both, rather than
// assuming it from reading the schema.
describe("CredentialService — ERC-1271 / variable-length V2 signatures", () => {
  test("grantPermit round-trips a variable-length signature", async ({
    createCredentialService,
    createMockSigner,
  }) => {
    const smartWalletSigner = createMockSigner(USER, {
      signTypedData: vi.fn().mockResolvedValue(TEST_ERC1271_SIGNATURE),
    });
    const service = createCredentialService({ signer: smartWalletSigner });

    const granted = await service.grantPermit([A], { signer: USER });

    expect(granted.permissions[0]?.version).toBe(2);
    expect(granted.permissions[0]?.serializedPermit.signature).toBe(TEST_ERC1271_SIGNATURE);
    await expect(service.hasPermit([A])).resolves.toBe(true);
  });

  test("registerPermit round-trips a variable-length signature (offline flow)", async ({
    createCredentialService,
  }) => {
    const service = createCredentialService({});

    const prepared = await service.preparePermit({ signer: USER, contracts: [A] });
    expect(prepared.version).toBe(2);
    await service.batchRegisterPermits([{ prepared, signature: TEST_ERC1271_SIGNATURE }]);

    await expect(service.hasPermit([A])).resolves.toBe(true);
  });

  test("a relayer-side signature rejection during grantPermit surfaces as SigningFailedError, not a crash", async ({
    createCredentialService,
    createMockSigner,
    relayer,
  }) => {
    const rejectionError = new Error(
      "ERC-1271 isValidSignature returned non-magic value 0xdeadbeef for userAddress " + USER,
    );
    vi.mocked(relayer.signUnifiedDecryptionPermit).mockRejectedValueOnce(rejectionError);
    const smartWalletSigner = createMockSigner(USER);
    const service = createCredentialService({ signer: smartWalletSigner });

    const error = await service.grantPermit([A], { signer: USER }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(SigningFailedError);
    expect((error as SigningFailedError).cause).toBe(rejectionError);
  });

  test("a relayer-side signature rejection during registerPermit surfaces as SigningFailedError, not a crash", async ({
    createCredentialService,
    relayer,
  }) => {
    const service = createCredentialService({});
    const prepared = await service.preparePermit({ signer: USER, contracts: [A] });

    const rejectionError = new Error(
      "ERC-1271 isValidSignature returned non-magic value 0xdeadbeef for userAddress " + USER,
    );
    vi.mocked(relayer.parseSignedDecryptionPermit).mockRejectedValueOnce(rejectionError);

    const error = await service
      .batchRegisterPermits([{ prepared, signature: TEST_ERC1271_SIGNATURE }])
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(SigningFailedError);
    expect((error as SigningFailedError).cause).toBe(rejectionError);
  });
});
