import { createMockRouter, describe, expect, test, vi } from "../../test-fixtures";
import type { Address, Hex } from "viem";
import { chainWithoutProtocolConfig, createMockChain } from "../../test-fixtures/chain";
import { createMockRelayer } from "../../test-fixtures/relayer";
import { SigningFailedError } from "../../errors/signing";
import {
  InvalidTransportKeyPairError,
  PreparedPermitChainMismatchError,
  PreparedPermitExpiredError,
  TransportKeyPairChangedError,
  UnifiedPermitNotSupportedError,
} from "../../errors/credential";
import { ConfigurationError } from "../../errors/relayer";
import { ZamaSDKEvents } from "../../events/sdk-events";
import type { GenericSigner } from "../../types";
import { assertNonNullable } from "../../utils/assertions";
import type { CredentialService } from "../credential-service";
import {
  MAX_CONTRACTS_PER_PERMIT,
  normalizeAddresses,
  SECONDS_PER_DAY,
  WILDCARD_PERMIT,
} from "../utils";

const USER = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;
const DELEGATOR = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as Address;

const ADDRS = Array.from({ length: 23 }, (_, i) => {
  const hex = i.toString(16).padStart(40, "0");
  return `0x${hex}` as const;
});
const A = ADDRS[0]!;
const B = ADDRS[1]!;
const C = ADDRS[2]!;

async function prepareAndSign(
  credentialService: CredentialService,
  signer: GenericSigner,
  overrides: { delegator?: Address; contracts?: Address[] | typeof WILDCARD_PERMIT } = {},
) {
  const prepared = await credentialService.preparePermit({
    signer: USER,
    contracts: overrides.contracts ?? [A],
    delegator: overrides.delegator,
  });
  const signature = (await signer.signTypedData(prepared.eip712)) as Hex;
  return { prepared, signature };
}

describe("CredentialService.preparePermit, V1 (legacy)", () => {
  test.override({ chain: chainWithoutProtocolConfig });

  test("builds unsigned EIP-712 typed data without prompting the signer", async ({
    credentialService,
    signer,
  }) => {
    const prepared = await credentialService.preparePermit({ signer: USER, contracts: [A] });

    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(prepared.version).toBe(1);
    expect(prepared.signerAddress).toBe(USER);
    expect(prepared.eip712.message.contractAddresses).toEqual([A]);
    expect(prepared.eip712.domain.chainId).toBe(String(31337));
    expect(prepared.eip712.message.delegatorAddress).toBeUndefined();
    expect(prepared.eip712).toBeDefined();
  });

  test("embeds delegatorAddress in the EIP-712 message for a delegated request", async ({
    credentialService,
  }) => {
    const prepared = await credentialService.preparePermit({
      signer: USER,
      contracts: [A],
      delegator: DELEGATOR,
    });
    expect(prepared.eip712.message.delegatorAddress).toBe(DELEGATOR);
  });

  test("defaults durationDays to the configured permitTTL", async ({ credentialService }) => {
    const prepared = await credentialService.preparePermit({ signer: USER, contracts: [A] });
    expect(prepared.eip712.message.durationDays).toBe(String(1)); // fixture permitTTL
  });

  test("honors an explicit durationDays override", async ({ credentialService }) => {
    const prepared = await credentialService.preparePermit({
      signer: USER,
      contracts: [A],
      durationDays: 7,
    });
    expect(prepared.eip712.message.durationDays).toBe(String(7));
  });
});

describe("CredentialService.preparePermit", () => {
  test("rejects an empty contracts list", async ({ credentialService }) => {
    await expect(
      credentialService.preparePermit({ signer: USER, contracts: [] }),
    ).rejects.toBeInstanceOf(ConfigurationError);
  });

  test("rejects MAX_CONTRACTS_PER_PERMIT + 1 addresses, pointing at batchPreparePermits", async ({
    credentialService,
  }) => {
    await expect(
      credentialService.preparePermit({
        signer: USER,
        contracts: ADDRS.slice(0, MAX_CONTRACTS_PER_PERMIT + 1),
      }),
    ).rejects.toBeInstanceOf(ConfigurationError);
  });

  test("accepts exactly MAX_CONTRACTS_PER_PERMIT addresses", async ({ credentialService }) => {
    const prepared = await credentialService.preparePermit({
      signer: USER,
      contracts: ADDRS.slice(0, MAX_CONTRACTS_PER_PERMIT),
    });
    expect(prepared.eip712.message.allowedContracts).toHaveLength(MAX_CONTRACTS_PER_PERMIT);
  });

  test("rejects self-delegation (delegator === signer)", async ({ credentialService }) => {
    await expect(
      credentialService.preparePermit({ signer: USER, contracts: [A], delegator: USER }),
    ).rejects.toBeInstanceOf(ConfigurationError);
  });

  test("rejects a durationDays above the V1 permit maximum of 365", async ({
    credentialService,
  }) => {
    await expect(
      credentialService.preparePermit({ signer: USER, contracts: [A], durationDays: 366 }),
    ).rejects.toBeInstanceOf(ConfigurationError);
  });

  test("returns a JSON-safe payload that round-trips through JSON.stringify/parse", async ({
    credentialService,
  }) => {
    const prepared = await credentialService.preparePermit({ signer: USER, contracts: [A] });

    const roundTripped = JSON.parse(JSON.stringify(prepared));

    expect(roundTripped).toEqual(prepared);
    expect(typeof roundTripped.eip712.domain.chainId).toBe("string");
  });

  test("fails immediately when the transport key pair fails to persist, instead of returning an unpersisted key", async ({
    credentialService,
    storage,
  }) => {
    vi.spyOn(storage, "set").mockRejectedValueOnce(new Error("storage full"));

    await expect(credentialService.preparePermit({ signer: USER, contracts: [A] })).rejects.toThrow(
      "storage full",
    );
  });

  test("rejects instead of returning an unpersisted key when a concurrent revokeTransportKeyPair rotates the scope mid-generation", async ({
    createCredentialService,
    relayer,
  }) => {
    // A scoped key pair is required to reach clearScope()'s epoch bump: the
    // per-signer path has no equivalent rotation primitive.
    const credentialService = createCredentialService({ scope: "tenant-1" });

    // Simulate revokeTransportKeyPair() landing while preparePermit's own
    // getOrCreate() is still generating a fresh key pair for the same scope.
    // Delegates to the default mock implementation for the branded return value;
    // only the timing (the revoke landing mid-generation) is under test here.
    const originalGenerate = vi.mocked(relayer.generateTransportKeyPair).getMockImplementation();
    assertNonNullable(originalGenerate, "relayer.generateTransportKeyPair mock implementation");
    vi.mocked(relayer.generateTransportKeyPair).mockImplementationOnce(async () => {
      await credentialService.revokeTransportKeyPair("tenant-1");
      return originalGenerate();
    });

    await expect(
      credentialService.preparePermit({ signer: USER, contracts: [A] }),
    ).rejects.toBeInstanceOf(TransportKeyPairChangedError);
  });

  test("keeps the EIP-712 domain consistent with the chain active when the call started, despite a switch mid-flight", async ({
    createCredentialService,
  }) => {
    const relayerA = createMockRelayer({ chain: createMockChain({ id: 1 }) });
    const relayerB = createMockRelayer({ chain: createMockChain({ id: 2 }) });
    const router = createMockRouter({
      chains: [createMockChain({ id: 1 }), createMockChain({ id: 2 })],
      relayers: { 1: relayerA, 2: relayerB },
      activeChainId: 1,
    });
    const credentialService = createCredentialService({ router });

    // Switch chains between preparePermit's snapshot of the relayer and its
    // relayer call, simulating a race with a concurrent switchChain(). Delegates
    // to the default mock implementation; only the timing is under test here.
    const originalCreate = vi
      .mocked(relayerA.createUnsignedUnifiedDecryptionPermitEip712)
      .getMockImplementation();
    assertNonNullable(
      originalCreate,
      "relayerA.createUnsignedUnifiedDecryptionPermitEip712 mock implementation",
    );
    vi.mocked(relayerA.createUnsignedUnifiedDecryptionPermitEip712).mockImplementationOnce(
      async (params) => {
        router.switchChain(2);
        return originalCreate(params);
      },
    );

    const prepared = await credentialService.preparePermit({ signer: USER, contracts: [A] });

    // Must reflect chain 1 (the chain active when preparePermit started, and the
    // relayer instance snapshotted before the first await), not chain 2 (active
    // by the time the relayer call returned).
    expect(prepared.eip712.domain.chainId).toBe(String(1));
    expect(relayerA.createUnsignedUnifiedDecryptionPermitEip712).toHaveBeenCalledOnce();
    expect(relayerB.createUnsignedUnifiedDecryptionPermitEip712).not.toHaveBeenCalled();
  });

  test("keeps the permit version of the chain active when the call started, despite a switch mid-flight", async ({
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

    // Switch to a V1-only chain while the transport key pair is being parsed,
    // before any EIP-712 typed data is built.
    const originalParse = vi.mocked(relayerA.parseTransportKeyPair).getMockImplementation();
    assertNonNullable(originalParse, "relayerA.parseTransportKeyPair mock implementation");
    vi.mocked(relayerA.parseTransportKeyPair).mockImplementationOnce(async (keypair) => {
      router.switchChain(2);
      return originalParse(keypair);
    });

    const prepared = await credentialService.preparePermit({ signer: USER, contracts: [A] });

    expect(prepared.version).toBe(2);
    expect(relayerA.createUnsignedUnifiedDecryptionPermitEip712).toHaveBeenCalledOnce();
    expect(relayerA.createUnsignedLegacyDecryptionPermitEip712).not.toHaveBeenCalled();
    expect(relayerB.createUnsignedLegacyDecryptionPermitEip712).not.toHaveBeenCalled();
  });
});

describe("CredentialService.preparePermit — V2 (unified)", () => {
  test("builds a V2 unsigned payload when the chain supports unified permits", async ({
    credentialService,
    relayer,
  }) => {
    const prepared = await credentialService.preparePermit({ signer: USER, contracts: [A] });

    expect(prepared.version).toBe(2);
    expect(prepared.eip712.message.allowedContracts).toEqual([A]);
    expect(relayer.createUnsignedUnifiedDecryptionPermitEip712).toHaveBeenCalledOnce();
    expect(relayer.createUnsignedLegacyDecryptionPermitEip712).not.toHaveBeenCalled();
  });

  test("builds a V2 unsigned payload with an empty allowedContracts for a wildcard request", async ({
    credentialService,
    relayer,
  }) => {
    const prepared = await credentialService.preparePermit({
      signer: USER,
      contracts: WILDCARD_PERMIT,
    });

    expect(prepared.version).toBe(2);
    expect(prepared.eip712.message.allowedContracts).toEqual([]);
    expect(relayer.createUnsignedUnifiedDecryptionPermitEip712).toHaveBeenCalledOnce();
  });

  test("carries delegatorAddress at the top level, not inside eip712.message", async ({
    credentialService,
  }) => {
    const prepared = await credentialService.preparePermit({
      signer: USER,
      contracts: [A],
      delegator: DELEGATOR,
    });

    expect(prepared).toMatchObject({ version: 2, delegatorAddress: DELEGATOR });
    expect(prepared.eip712.message.delegatorAddress).toBeUndefined();
  });

  test("rejects self-delegation for a wildcard request", async ({ credentialService }) => {
    await expect(
      credentialService.preparePermit({
        signer: USER,
        contracts: WILDCARD_PERMIT,
        delegator: USER,
      }),
    ).rejects.toBeInstanceOf(ConfigurationError);
  });

  describe("on a chain without a ProtocolConfig", () => {
    test.override({ chain: chainWithoutProtocolConfig });

    test("throws UnifiedPermitNotSupportedError, without ever building the typed data", async ({
      credentialService,
      relayer,
    }) => {
      const error = await credentialService
        .preparePermit({ signer: USER, contracts: WILDCARD_PERMIT })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(UnifiedPermitNotSupportedError);
      expect(relayer.createUnsignedUnifiedDecryptionPermitEip712).not.toHaveBeenCalled();
    });
  });

  test("throws UnifiedPermitNotSupportedError, without generating a signature request, on a pre-v0.14 chain", async ({
    credentialService,
    relayer,
  }) => {
    // Mirrors @fhevm/sdk's real behavior: the chain-version check inside the
    // V2 unsigned-payload builder rejects before any typed data is returned.
    vi.mocked(relayer.createUnsignedUnifiedDecryptionPermitEip712).mockRejectedValueOnce(
      new Error(
        "createUnsignedDecryptionPermitEip712V2 error: Invalid extraData version extraData=0x01",
      ),
    );

    const error = await credentialService
      .preparePermit({ signer: USER, contracts: WILDCARD_PERMIT })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnifiedPermitNotSupportedError);
    expect((error as Error).message).toContain("protocol v0.14");
  });
});

describe("CredentialService.batchPreparePermits", () => {
  test("splits the request into one permit per MAX_CONTRACTS_PER_PERMIT addresses", async ({
    credentialService,
    signer,
  }) => {
    expect(ADDRS.length).toBe(23);
    const prepared = await credentialService.batchPreparePermits({
      signer: USER,
      contracts: ADDRS,
      delegator: DELEGATOR,
    });

    expect(signer.signTypedData).not.toHaveBeenCalled();
    const chunks = prepared.map((p) => p.eip712.message.allowedContracts as Address[]);
    expect(chunks.map((c) => c.length)).toEqual([10, 10, 3]);
    expect(chunks.flat()).toEqual(normalizeAddresses(ADDRS));
    for (const p of prepared) {
      expect(p.signerAddress).toBe(USER);
      expect(p).toMatchObject({ version: 2, delegatorAddress: DELEGATOR });
      expect(p.eip712.message.startTimestamp).toBe(prepared[0]!.eip712.message.startTimestamp);
      expect(p.eip712.message.publicKey).toBe(prepared[0]!.eip712.message.publicKey);
    }
  });

  test("returns a single permit for MAX_CONTRACTS_PER_PERMIT or fewer addresses", async ({
    credentialService,
  }) => {
    const prepared = await credentialService.batchPreparePermits({ signer: USER, contracts: [A] });
    expect(prepared).toHaveLength(1);
  });

  test("splits MAX_CONTRACTS_PER_PERMIT + 1 addresses into a full permit and a single-address one", async ({
    credentialService,
  }) => {
    const prepared = await credentialService.batchPreparePermits({
      signer: USER,
      contracts: ADDRS.slice(0, MAX_CONTRACTS_PER_PERMIT + 1),
    });
    const chunks = prepared.map((p) => p.eip712.message.allowedContracts as Address[]);
    expect(chunks.map((c) => c.length)).toEqual([MAX_CONTRACTS_PER_PERMIT, 1]);
  });

  test("rejects an empty contracts list", async ({ credentialService }) => {
    await expect(
      credentialService.batchPreparePermits({ signer: USER, contracts: [] }),
    ).rejects.toBeInstanceOf(ConfigurationError);
  });
});

describe("CredentialService.batchRegisterPermits, V1 (legacy)", () => {
  test.override({ chain: chainWithoutProtocolConfig });

  test("persists best-effort: a storage failure on one permit neither rejects nor undoes the others", async ({
    credentialService,
    signer,
    storage,
  }) => {
    const prepared = await credentialService.batchPreparePermits({
      signer: USER,
      contracts: ADDRS.slice(0, MAX_CONTRACTS_PER_PERMIT + 1),
    });
    const permits = await Promise.all(
      prepared.map(async (p) => ({
        prepared: p,
        signature: (await signer.signTypedData(p.eip712)) as Hex,
      })),
    );
    const originalSet = storage.set.bind(storage);
    let permitWrites = 0;
    vi.spyOn(storage, "set").mockImplementation(async (key: string, value: unknown) => {
      if (key.startsWith("permits:") && ++permitWrites === 2) {
        throw new Error("quota exceeded");
      }
      return originalSet(key, value);
    });

    await expect(credentialService.batchRegisterPermits(permits)).resolves.toBeUndefined();

    const [first, second] = prepared.map((p) => p.eip712.message.contractAddresses as Address[]);
    expect(await credentialService.hasPermit(first!)).toBe(true);
    expect(await credentialService.hasPermit(second!)).toBe(false);
  });

  test("rejects an empty permit list", async ({ credentialService }) => {
    await expect(credentialService.batchRegisterPermits([])).rejects.toBeInstanceOf(
      ConfigurationError,
    );
  });

  test("registers every chunk of a multi-permit batch", async ({ credentialService, signer }) => {
    const prepared = await credentialService.batchPreparePermits({
      signer: USER,
      contracts: ADDRS,
    });
    expect(prepared).toHaveLength(3);
    const permits = await Promise.all(
      prepared.map(async (p) => ({
        prepared: p,
        signature: (await signer.signTypedData(p.eip712)) as Hex,
      })),
    );

    await credentialService.batchRegisterPermits(permits);

    expect(await credentialService.hasPermit(ADDRS)).toBe(true);
  });

  test("emits a single PermitError event when several permits would fail", async ({
    createCredentialService,
    signer,
  }) => {
    const emitEvent = vi.fn();
    const credentialService = createCredentialService({ emitEvent });
    const prepared = await credentialService.preparePermit({ signer: USER, contracts: [A] });
    const signature = (await signer.signTypedData(prepared.eip712)) as Hex;
    const wrongChain = {
      ...prepared,
      eip712: { ...prepared.eip712, domain: { ...prepared.eip712.domain, chainId: "999999" } },
    };

    await expect(
      credentialService.batchRegisterPermits([
        { prepared: wrongChain, signature },
        { prepared: wrongChain, signature },
      ]),
    ).rejects.toBeInstanceOf(PreparedPermitChainMismatchError);

    expect(emitEvent).toHaveBeenCalledOnce();
  });

  test("prefixes the error with the failing permit's position", async ({
    credentialService,
    signer,
  }) => {
    const [first, second] = await credentialService.batchPreparePermits({
      signer: USER,
      contracts: ADDRS.slice(0, MAX_CONTRACTS_PER_PERMIT + 1),
    });
    assertNonNullable(first, "first");
    assertNonNullable(second, "second");
    const signature = (await signer.signTypedData(first.eip712)) as Hex;
    const wrongChain = {
      ...second,
      eip712: { ...second.eip712, domain: { ...second.eip712.domain, chainId: "999999" } },
    };

    await expect(
      credentialService.batchRegisterPermits([
        { prepared: first, signature },
        { prepared: wrongChain, signature },
      ]),
    ).rejects.toThrow(/^permits\[1\]: /);
  });

  test("verifies and persists a valid signature", async ({ credentialService, signer }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer);

    await credentialService.batchRegisterPermits([{ prepared, signature }]);

    expect(await credentialService.hasPermit([A])).toBe(true);
  });

  test("registers a delegated permit under the delegator scope only", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer, {
      delegator: DELEGATOR,
    });

    await credentialService.batchRegisterPermits([{ prepared, signature }]);

    expect(await credentialService.hasPermit([A])).toBe(false);
    expect(await credentialService.hasPermit([A], DELEGATOR)).toBe(true);
  });

  test("registers successfully after a JSON.stringify/parse round trip (the exact custody handoff)", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer);

    const rehydrated = JSON.parse(JSON.stringify(prepared));
    await credentialService.batchRegisterPermits([{ prepared: rehydrated, signature }]);

    expect(await credentialService.hasPermit([A])).toBe(true);
  });

  test("is idempotent: re-registering the same (prepared, signature) pair does not duplicate the stored permit", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer);

    await credentialService.batchRegisterPermits([{ prepared, signature }]);
    await credentialService.batchRegisterPermits([{ prepared, signature }]);

    const { permissions } = await credentialService.grantPermit([A]);
    expect(permissions).toHaveLength(1);
  });

  test("wraps a malformed prepared payload in ConfigurationError, not a raw ZodError", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer);
    const malformed = { ...prepared, eip712: "not-an-object" };

    await expect(
      credentialService.batchRegisterPermits([
        { prepared: malformed as unknown as typeof prepared, signature },
      ]),
    ).rejects.toBeInstanceOf(ConfigurationError);
  });

  test("keeps one relayer/chain snapshot across its awaits despite a chain switch mid-flight", async ({
    createCredentialService,
    storage,
  }) => {
    const relayerA = createMockRelayer({ chain: createMockChain({ id: 1 }) });
    const relayerB = createMockRelayer({ chain: createMockChain({ id: 2 }) });
    const router = createMockRouter({
      chains: [createMockChain({ id: 1 }), createMockChain({ id: 2 })],
      relayers: { 1: relayerA, 2: relayerB },
      activeChainId: 1,
    });
    const credentialService = createCredentialService({ router });

    const prepared = await credentialService.preparePermit({ signer: USER, contracts: [A] });
    const signature = "0x1234" as Hex;

    // Switch chains during registerPermit's keypair lookup (its first await),
    // simulating a race with a concurrent switchChain().
    const originalGet = storage.get.bind(storage);
    vi.spyOn(storage, "get").mockImplementationOnce(async (key: string) => {
      router.switchChain(2);
      return originalGet(key);
    });

    await credentialService.batchRegisterPermits([{ prepared, signature }]);

    expect(relayerA.parseSignedDecryptionPermit).toHaveBeenCalledOnce();
    expect(relayerB.parseSignedDecryptionPermit).not.toHaveBeenCalled();
  });

  test("throws PreparedPermitChainMismatchError when the chain embedded in eip712.domain differs from the active chain", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer);
    const mismatched = {
      ...prepared,
      eip712: { ...prepared.eip712, domain: { ...prepared.eip712.domain, chainId: "999999" } },
    };

    await expect(
      credentialService.batchRegisterPermits([{ prepared: mismatched, signature }]),
    ).rejects.toBeInstanceOf(PreparedPermitChainMismatchError);
  });

  test("throws PreparedPermitExpiredError once the permit's validity window has elapsed", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer);
    const expired = {
      ...prepared,
      eip712: {
        ...prepared.eip712,
        message: {
          ...prepared.eip712.message,
          startTimestamp: String(
            Number(prepared.eip712.message.startTimestamp) - 10 * SECONDS_PER_DAY,
          ),
          durationDays: "1",
        },
      },
    };

    await expect(
      credentialService.batchRegisterPermits([{ prepared: expired, signature }]),
    ).rejects.toBeInstanceOf(PreparedPermitExpiredError);
  });

  test("throws TransportKeyPairChangedError when no transport key pair is stored for the signer", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer);
    // Simulate registerPermit running against a fresh SDK instance / after the
    // key pair evicted: no prior preparePermit call means nothing stored.
    await credentialService.clearCredentials();

    await expect(
      credentialService.batchRegisterPermits([{ prepared, signature }]),
    ).rejects.toBeInstanceOf(TransportKeyPairChangedError);
  });

  test("emits a PermitError event on chain mismatch, before any signing/verification happens", async ({
    createCredentialService,
    signer,
  }) => {
    const emitEvent = vi.fn();
    const credentialService = createCredentialService({ emitEvent });
    const { prepared, signature } = await prepareAndSign(credentialService, signer);
    const mismatched = {
      ...prepared,
      eip712: { ...prepared.eip712, domain: { ...prepared.eip712.domain, chainId: "999999" } },
    };

    await expect(
      credentialService.batchRegisterPermits([{ prepared: mismatched, signature }]),
    ).rejects.toBeInstanceOf(PreparedPermitChainMismatchError);

    expect(emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ZamaSDKEvents.PermitError,
        operation: "registerPermit",
        error: expect.any(PreparedPermitChainMismatchError),
      }),
    );
  });

  test("emits a PermitError event once the permit's validity window has elapsed", async ({
    createCredentialService,
    signer,
  }) => {
    const emitEvent = vi.fn();
    const credentialService = createCredentialService({ emitEvent });
    const { prepared, signature } = await prepareAndSign(credentialService, signer);
    const expired = {
      ...prepared,
      eip712: {
        ...prepared.eip712,
        message: {
          ...prepared.eip712.message,
          startTimestamp: String(
            Number(prepared.eip712.message.startTimestamp) - 10 * SECONDS_PER_DAY,
          ),
          durationDays: "1",
        },
      },
    };

    await expect(
      credentialService.batchRegisterPermits([{ prepared: expired, signature }]),
    ).rejects.toBeInstanceOf(PreparedPermitExpiredError);

    expect(emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ZamaSDKEvents.PermitError,
        operation: "registerPermit",
        error: expect.any(PreparedPermitExpiredError),
      }),
    );
  });

  test("does NOT emit a PermitError event for a credential/vault-resolution failure (TransportKeyPairChangedError)", async ({
    createCredentialService,
    signer,
  }) => {
    const emitEvent = vi.fn();
    const credentialService = createCredentialService({ emitEvent });
    const { prepared, signature } = await prepareAndSign(credentialService, signer);
    await credentialService.clearCredentials();

    await expect(
      credentialService.batchRegisterPermits([{ prepared, signature }]),
    ).rejects.toBeInstanceOf(TransportKeyPairChangedError);

    expect(emitEvent).not.toHaveBeenCalled();
  });

  test("throws TransportKeyPairChangedError without generating a new key pair when the stored key no longer matches", async ({
    credentialService,
    signer,
    relayer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer);
    const staleKeyPair = {
      ...prepared,
      eip712: {
        ...prepared.eip712,
        message: { ...prepared.eip712.message, publicKey: "0xdead" as Hex },
      },
    };
    // preparePermit above already generated the real stored key pair; only
    // calls made during registerPermit itself are under test here.
    vi.mocked(relayer.generateTransportKeyPair).mockClear();

    await expect(
      credentialService.batchRegisterPermits([{ prepared: staleKeyPair, signature }]),
    ).rejects.toBeInstanceOf(TransportKeyPairChangedError);
    expect(relayer.generateTransportKeyPair).not.toHaveBeenCalled();
  });

  test("wraps signature verification failure as a typed signing error", async ({
    credentialService,
    signer,
    relayer,
  }) => {
    const { prepared } = await prepareAndSign(credentialService, signer);
    vi.mocked(relayer.parseSignedDecryptionPermit).mockRejectedValueOnce(
      new Error("bad signature"),
    );

    await expect(
      credentialService.batchRegisterPermits([{ prepared, signature: "0xbad" as Hex }]),
    ).rejects.toBeInstanceOf(SigningFailedError);
  });

  test("types a rejection of the stored key pair as InvalidTransportKeyPairError", async ({
    credentialService,
    signer,
    relayer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer);
    vi.mocked(relayer.parseTransportKeyPair).mockRejectedValueOnce(
      new Error("invalid TransportKeyPairKeyPair"),
    );

    await expect(
      credentialService.batchRegisterPermits([{ prepared, signature }]),
    ).rejects.toBeInstanceOf(InvalidTransportKeyPairError);
  });

  test("emits a PermitError event with operation=registerPermit on verification failure", async ({
    createCredentialService,
    signer,
    relayer,
  }) => {
    const emitEvent = vi.fn();
    const credentialService = createCredentialService({ emitEvent });
    const { prepared } = await prepareAndSign(credentialService, signer);
    vi.mocked(relayer.parseSignedDecryptionPermit).mockRejectedValueOnce(
      new Error("bad signature"),
    );

    await expect(
      credentialService.batchRegisterPermits([{ prepared, signature: "0xbad" as Hex }]),
    ).rejects.toBeInstanceOf(SigningFailedError);

    expect(emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ZamaSDKEvents.PermitError,
        operation: "registerPermit",
        error: expect.any(SigningFailedError),
      }),
    );
  });
});

describe("CredentialService.batchRegisterPermits — V2 (unified)", () => {
  test("verifies and persists a V2 permit end-to-end", async ({ credentialService, signer }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer);
    expect(prepared.version).toBe(2);

    await credentialService.batchRegisterPermits([{ prepared, signature }]);

    expect(await credentialService.hasPermit([A])).toBe(true);
  });

  test("verifies and persists a wildcard V2 permit end-to-end", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer, {
      contracts: WILDCARD_PERMIT,
    });
    expect(prepared.version).toBe(2);

    await credentialService.batchRegisterPermits([{ prepared, signature }]);

    expect(await credentialService.hasPermit([A])).toBe(true);
    expect(await credentialService.hasPermit([B, C])).toBe(true);
  });

  test("registers a delegated V2 permit under the delegator scope only", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer, {
      delegator: DELEGATOR,
    });
    expect(prepared.version).toBe(2);

    await credentialService.batchRegisterPermits([{ prepared, signature }]);

    expect(await credentialService.hasPermit([A])).toBe(false);
    expect(await credentialService.hasPermit([A], DELEGATOR)).toBe(true);
  });

  test("registers successfully after a JSON.stringify/parse round trip", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer, {
      contracts: WILDCARD_PERMIT,
    });

    const rehydrated = JSON.parse(JSON.stringify(prepared));
    await credentialService.batchRegisterPermits([{ prepared: rehydrated, signature }]);

    expect(await credentialService.hasPermit([A])).toBe(true);
  });

  test("throws PreparedPermitExpiredError once a V2 permit's validity window has elapsed", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer, {
      contracts: WILDCARD_PERMIT,
    });
    const expired = {
      ...prepared,
      eip712: {
        ...prepared.eip712,
        message: {
          ...prepared.eip712.message,
          startTimestamp: String(
            Number(prepared.eip712.message.startTimestamp) - 10 * SECONDS_PER_DAY,
          ),
          durationSeconds: "1",
        },
      },
    };

    await expect(
      credentialService.batchRegisterPermits([{ prepared: expired, signature }]),
    ).rejects.toBeInstanceOf(PreparedPermitExpiredError);
  });

  test("throws TransportKeyPairChangedError for a V2 permit when the stored key no longer matches", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer, {
      contracts: WILDCARD_PERMIT,
    });
    const staleKeyPair = {
      ...prepared,
      eip712: {
        ...prepared.eip712,
        message: { ...prepared.eip712.message, publicKey: "0xdead" as Hex },
      },
    };

    await expect(
      credentialService.batchRegisterPermits([{ prepared: staleKeyPair, signature }]),
    ).rejects.toBeInstanceOf(TransportKeyPairChangedError);
  });

  test("wraps a malformed V2 prepared payload in ConfigurationError, not a raw ZodError", async ({
    credentialService,
    signer,
  }) => {
    const { prepared, signature } = await prepareAndSign(credentialService, signer, {
      contracts: WILDCARD_PERMIT,
    });
    const malformed = { ...prepared, eip712: "not-an-object" };

    await expect(
      credentialService.batchRegisterPermits([
        { prepared: malformed as unknown as typeof prepared, signature },
      ]),
    ).rejects.toBeInstanceOf(ConfigurationError);
  });
});
