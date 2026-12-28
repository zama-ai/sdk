import type { Address } from "viem";
import { WILDCARD_PERMIT } from "../../credentials/utils";
import { describe, expect, test, vi } from "../../test-fixtures";
import { createMockSigner } from "../../test-fixtures/signer";
import {
  ChainMismatchError,
  ConfigurationError,
  PreparedPermitChainMismatchError,
  SignerNotConfiguredError,
} from "../../errors";
import { ZamaSDKEvents } from "../../events/sdk-events";
import type { ZamaSDKEvent } from "../../events/sdk-events";

const CONTRACT_A = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const CONTRACT_B = "0x3C3c3C3c3C3C3c3c3c3C3c3C3C3c3c3C3c3c3C3C" as Address;
const DELEGATOR = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as Address;
const OTHER_SIGNER = "0x4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d" as Address;

describe("Permits", () => {
  describe("guards (no signer configured)", () => {
    test("grantPermit throws SignerNotConfiguredError", async ({ createSDK }) => {
      const sdk = createSDK({ signer: undefined });
      await expect(sdk.permits.grantPermit([CONTRACT_A])).rejects.toBeInstanceOf(
        SignerNotConfiguredError,
      );
    });

    test("grantDelegationPermit throws SignerNotConfiguredError", async ({ createSDK }) => {
      const sdk = createSDK({ signer: undefined });
      await expect(
        sdk.permits.grantDelegationPermit(DELEGATOR, [CONTRACT_A]),
      ).rejects.toBeInstanceOf(SignerNotConfiguredError);
    });

    test("revokePermits throws SignerNotConfiguredError", async ({ createSDK }) => {
      const sdk = createSDK({ signer: undefined });
      await expect(sdk.permits.revokePermits()).rejects.toBeInstanceOf(SignerNotConfiguredError);
    });

    test("clear throws SignerNotConfiguredError", async ({ createSDK }) => {
      const sdk = createSDK({ signer: undefined });
      await expect(sdk.permits.clear()).rejects.toBeInstanceOf(SignerNotConfiguredError);
    });

    test("hasPermit returns false (no signer required)", async ({ createSDK }) => {
      const sdk = createSDK({ signer: undefined });
      await expect(sdk.permits.hasPermit([CONTRACT_A])).resolves.toBe(false);
      await expect(sdk.permits.hasPermit(WILDCARD_PERMIT)).resolves.toBe(false);
    });

    test("hasDelegationPermit returns false (no signer required)", async ({ createSDK }) => {
      const sdk = createSDK({ signer: undefined });
      await expect(sdk.permits.hasDelegationPermit(DELEGATOR, [CONTRACT_A])).resolves.toBe(false);
      await expect(sdk.permits.hasDelegationPermit(DELEGATOR, WILDCARD_PERMIT)).resolves.toBe(
        false,
      );
    });

    test("warmTransportKeyPair resolves silently (no signer required)", async ({
      createSDK,
      relayer,
    }) => {
      const sdk = createSDK({ signer: undefined });
      await expect(sdk.permits.warmTransportKeyPair()).resolves.toBeUndefined();
      expect(relayer.generateTransportKeyPair).not.toHaveBeenCalled();
    });

    // This guard runs in Permits itself, before CredentialService is ever
    // reached — it has its own emit point specifically so this is observable.
    test("grantPermit emits a PermitError event for a failure before any signing", async ({
      createSDK,
    }) => {
      const events: ZamaSDKEvent[] = [];
      const sdk = createSDK({ signer: undefined, onEvent: (e) => events.push(e) });

      await expect(sdk.permits.grantPermit([CONTRACT_A])).rejects.toBeInstanceOf(
        SignerNotConfiguredError,
      );

      expect(events).toEqual([
        expect.objectContaining({
          type: ZamaSDKEvents.PermitError,
          operation: "grantPermit",
          error: expect.any(SignerNotConfiguredError),
        }),
      ]);
    });

    test("grantDelegationPermit emits a PermitError event for a failure before any signing", async ({
      createSDK,
    }) => {
      const events: ZamaSDKEvent[] = [];
      const sdk = createSDK({ signer: undefined, onEvent: (e) => events.push(e) });

      await expect(
        sdk.permits.grantDelegationPermit(DELEGATOR, [CONTRACT_A]),
      ).rejects.toBeInstanceOf(SignerNotConfiguredError);

      expect(events).toEqual([
        expect.objectContaining({
          type: ZamaSDKEvents.PermitError,
          operation: "grantDelegationPermit",
          error: expect.any(SignerNotConfiguredError),
        }),
      ]);
    });
  });

  describe("empty-array short-circuit", () => {
    test("grantPermit([]) returns without calling the signer", async ({ sdk, signer }) => {
      await sdk.permits.grantPermit([]);
      expect(signer.signTypedData).not.toHaveBeenCalled();
    });

    test("grantDelegationPermit(delegator, []) returns without calling the signer", async ({
      sdk,
      signer,
    }) => {
      await sdk.permits.grantDelegationPermit(DELEGATOR, []);
      expect(signer.signTypedData).not.toHaveBeenCalled();
    });
  });

  describe("chain alignment", () => {
    test("grantPermit throws ChainMismatchError when signer and provider disagree", async ({
      sdk,
      signer,
      provider,
    }) => {
      const account = { address: signer.walletAccount.getSnapshot()!.address, chainId: 1 };
      vi.mocked(signer.walletAccount.getSnapshot).mockReturnValue(account);
      vi.mocked(signer.requireWalletAccount).mockReturnValue(account);
      vi.mocked(provider.getChainId).mockResolvedValue(11155111);

      await expect(sdk.permits.grantPermit([CONTRACT_A])).rejects.toMatchObject({
        operation: "grantPermit",
      });
      await expect(sdk.permits.grantPermit([CONTRACT_A])).rejects.toBeInstanceOf(
        ChainMismatchError,
      );
    });

    test("grantDelegationPermit throws ChainMismatchError when signer and provider disagree", async ({
      sdk,
      signer,
      provider,
    }) => {
      const account = { address: signer.walletAccount.getSnapshot()!.address, chainId: 1 };
      vi.mocked(signer.walletAccount.getSnapshot).mockReturnValue(account);
      vi.mocked(signer.requireWalletAccount).mockReturnValue(account);
      vi.mocked(provider.getChainId).mockResolvedValue(11155111);

      await expect(
        sdk.permits.grantDelegationPermit(DELEGATOR, [CONTRACT_A]),
      ).rejects.toMatchObject({ operation: "grantDelegationPermit" });
    });

    test("grantPermit emits a PermitError event on chain mismatch, before any signing", async ({
      createSDK,
      signer,
      provider,
    }) => {
      const events: ZamaSDKEvent[] = [];
      const sdk = createSDK({ onEvent: (e) => events.push(e) });
      const account = { address: signer.walletAccount.getSnapshot()!.address, chainId: 1 };
      vi.mocked(signer.walletAccount.getSnapshot).mockReturnValue(account);
      vi.mocked(signer.requireWalletAccount).mockReturnValue(account);
      vi.mocked(provider.getChainId).mockResolvedValue(11155111);

      await expect(sdk.permits.grantPermit([CONTRACT_A])).rejects.toBeInstanceOf(
        ChainMismatchError,
      );

      expect(events).toEqual([
        expect.objectContaining({
          type: ZamaSDKEvents.PermitError,
          operation: "grantPermit",
          error: expect.any(ChainMismatchError),
        }),
      ]);
      expect(signer.signTypedData).not.toHaveBeenCalled();
    });
  });

  describe("happy paths", () => {
    test("grantPermit triggers a wallet signature for uncached contracts", async ({
      sdk,
      signer,
    }) => {
      await sdk.permits.grantPermit([CONTRACT_A, CONTRACT_B]);
      expect(signer.signTypedData).toHaveBeenCalled();
    });

    test("hasPermit(WILDCARD_PERMIT) is true after a wildcard grant", async ({ sdk }) => {
      await sdk.permits.grantPermit(WILDCARD_PERMIT);
      expect(await sdk.permits.hasPermit(WILDCARD_PERMIT)).toBe(true);
    });

    test("hasDelegationPermit(WILDCARD_PERMIT) is true after a wildcard delegation grant", async ({
      sdk,
    }) => {
      await sdk.permits.grantDelegationPermit(DELEGATOR, WILDCARD_PERMIT);
      expect(await sdk.permits.hasDelegationPermit(DELEGATOR, WILDCARD_PERMIT)).toBe(true);
    });

    test("warmTransportKeyPair generates the keypair against the active dispatcher chain", async ({
      sdk,
      relayer,
    }) => {
      vi.mocked(relayer.generateTransportKeyPair).mockClear();

      await sdk.permits.warmTransportKeyPair();

      expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();
    });

    test("warmTransportKeyPair resolves silently when the signer has no wallet snapshot", async ({
      sdk,
      signer,
      relayer,
    }) => {
      vi.mocked(signer.walletAccount.getSnapshot).mockReturnValue(undefined);
      vi.mocked(relayer.generateTransportKeyPair).mockClear();

      await expect(sdk.permits.warmTransportKeyPair()).resolves.toBeUndefined();
      expect(relayer.generateTransportKeyPair).not.toHaveBeenCalled();
    });

    test("revokePermits() after grantPermit clears the decrypt cache for the signer", async ({
      sdk,
      relayer,
      handle,
    }) => {
      const handles = [{ encryptedValue: handle, contractAddress: CONTRACT_A }];
      await sdk.decryption.decryptValues(handles);
      expect(relayer.decryptValues).toHaveBeenCalledOnce();

      await sdk.permits.revokePermits();

      await sdk.decryption.decryptValues(handles);
      expect(relayer.decryptValues).toHaveBeenCalledTimes(2);
    });

    test("revokePermits(addresses) clears the decrypt cache for the requester", async ({
      sdk,
      relayer,
      handle,
    }) => {
      const handles = [{ encryptedValue: handle, contractAddress: CONTRACT_A }];
      await sdk.decryption.decryptValues(handles);
      expect(relayer.decryptValues).toHaveBeenCalledOnce();

      await sdk.permits.revokePermits([CONTRACT_A]);

      await sdk.decryption.decryptValues(handles);
      expect(relayer.decryptValues).toHaveBeenCalledTimes(2);
    });

    test("clear after grantPermit clears the decrypt cache for the signer", async ({
      sdk,
      relayer,
      handle,
    }) => {
      const handles = [{ encryptedValue: handle, contractAddress: CONTRACT_A }];
      await sdk.decryption.decryptValues(handles);
      expect(relayer.decryptValues).toHaveBeenCalledOnce();

      await sdk.permits.clear();

      await sdk.decryption.decryptValues(handles);
      expect(relayer.decryptValues).toHaveBeenCalledTimes(2);
    });

    test("registerPermit clears the decrypt cache for the requester", async ({
      sdk,
      signer,
      relayer,
      handle,
    }) => {
      const handles = [{ encryptedValue: handle, contractAddress: CONTRACT_A }];
      await sdk.decryption.decryptValues(handles);
      expect(relayer.decryptValues).toHaveBeenCalledOnce();

      const signerAddress = signer.walletAccount.getSnapshot()!.address;
      const prepared = await sdk.offline.preparePermit({
        signer: signerAddress,
        contracts: [CONTRACT_A],
      });
      const signature = await signer.signTypedData(prepared.eip712);
      await sdk.permits.registerPermit(prepared, signature);

      await sdk.decryption.decryptValues(handles);
      expect(relayer.decryptValues).toHaveBeenCalledTimes(2);
    });

    test("batchRegisterPermits([]) throws ConfigurationError", async ({ sdk }) => {
      await expect(sdk.permits.batchRegisterPermits([])).rejects.toBeInstanceOf(ConfigurationError);
    });

    test("batchRegisterPermits registers every permit in the list", async ({ sdk, signer }) => {
      const signerAddress = signer.walletAccount.getSnapshot()!.address;
      const prepared = await sdk.offline.batchPreparePermits({
        signer: signerAddress,
        contracts: [CONTRACT_A, CONTRACT_B],
      });
      const permits = await Promise.all(
        prepared.map(async (p) => ({
          prepared: p,
          signature: await signer.signTypedData(p.eip712),
        })),
      );

      await sdk.permits.batchRegisterPermits(permits);

      expect(await sdk.permits.hasPermit([CONTRACT_A, CONTRACT_B])).toBe(true);
    });

    test("batchRegisterPermits persists nothing when a later permit fails", async ({
      sdk,
      signer,
    }) => {
      const signerAddress = signer.walletAccount.getSnapshot()!.address;
      const prepared = await sdk.offline.preparePermit({
        signer: signerAddress,
        contracts: [CONTRACT_A],
      });
      const signature = await signer.signTypedData(prepared.eip712);
      const wrongChain = {
        ...prepared,
        eip712: { ...prepared.eip712, domain: { ...prepared.eip712.domain, chainId: "999999" } },
      };

      await expect(
        sdk.permits.batchRegisterPermits([
          { prepared, signature },
          { prepared: wrongChain, signature },
        ]),
      ).rejects.toBeInstanceOf(PreparedPermitChainMismatchError);

      expect(await sdk.permits.hasPermit([CONTRACT_A])).toBe(false);
    });

    test("batchRegisterPermits clears the decrypt cache for every signer in the batch", async ({
      sdk,
      createSDK,
      signer,
      relayer,
      handle,
    }) => {
      const handles = [{ encryptedValue: handle, contractAddress: CONTRACT_A }];
      const otherSdk = createSDK({ signer: createMockSigner(OTHER_SIGNER) });
      await sdk.decryption.decryptValues(handles);
      await otherSdk.decryption.decryptValues(handles);
      expect(relayer.decryptValues).toHaveBeenCalledTimes(2);

      const signerAddress = signer.walletAccount.getSnapshot()!.address;
      const prepared = await Promise.all(
        [signerAddress, OTHER_SIGNER].map((s) =>
          sdk.offline.preparePermit({ signer: s, contracts: [CONTRACT_B] }),
        ),
      );
      const permits = await Promise.all(
        prepared.map(async (p) => ({
          prepared: p,
          signature: await signer.signTypedData(p.eip712),
        })),
      );
      await sdk.permits.batchRegisterPermits(permits);

      await sdk.decryption.decryptValues(handles);
      await otherSdk.decryption.decryptValues(handles);
      expect(relayer.decryptValues).toHaveBeenCalledTimes(4);
    });
  });

  describe("invalid transport key pair", () => {
    test.for([
      ["hasPermit", undefined],
      ["hasDelegationPermit", DELEGATOR],
    ] as const)(
      "%s reports no permit and evicts a key pair the FHE backend rejects",
      async ([, delegator], { sdk, relayer, signer }) => {
        const has = () =>
          delegator === undefined
            ? sdk.permits.hasPermit([CONTRACT_A])
            : sdk.permits.hasDelegationPermit(delegator, [CONTRACT_A]);
        const grant = () =>
          delegator === undefined
            ? sdk.permits.grantPermit([CONTRACT_A])
            : sdk.permits.grantDelegationPermit(delegator, [CONTRACT_A]);
        await grant();
        vi.mocked(signer.signTypedData).mockClear();
        vi.mocked(relayer.parseTransportKeyPair).mockRejectedValueOnce(
          new Error("invalid TransportKeyPairKeyPair"),
        );

        await expect(has()).resolves.toBe(false);
        expect(signer.signTypedData).not.toHaveBeenCalled();

        // Evicted: no stored key pair left to check.
        vi.mocked(relayer.parseTransportKeyPair).mockClear();
        await expect(has()).resolves.toBe(false);
        expect(relayer.parseTransportKeyPair).not.toHaveBeenCalled();

        await grant();
        expect(relayer.generateTransportKeyPair).toHaveBeenCalledTimes(2);
      },
    );
  });

  describe("scope (opt-in shared-tenant)", () => {
    test("revokeTransportKeyPair works with no signer configured (storage-only, operator-level)", async ({
      createSDK,
    }) => {
      const sdk = createSDK({ signer: undefined, transportKeyPairScope: "tenant-1" });
      await expect(sdk.permits.revokeTransportKeyPair("tenant-1")).resolves.toBeUndefined();
    });

    test("warmTransportKeyPairScope works with no signer configured (storage-only, operator-level)", async ({
      createSDK,
    }) => {
      const sdk = createSDK({ signer: undefined, transportKeyPairScope: "tenant-1" });
      await expect(sdk.permits.warmTransportKeyPairScope("tenant-1")).resolves.toBeUndefined();
    });

    test("revokeTransportKeyPair throws ConfigurationError when no scope is configured", async ({
      sdk,
    }) => {
      await expect(sdk.permits.revokeTransportKeyPair("tenant-1")).rejects.toBeInstanceOf(
        ConfigurationError,
      );
    });

    test("warmTransportKeyPairScope throws ConfigurationError when no scope is configured", async ({
      sdk,
    }) => {
      await expect(sdk.permits.warmTransportKeyPairScope("tenant-1")).rejects.toBeInstanceOf(
        ConfigurationError,
      );
    });

    test("warmTransportKeyPairScope throws ConfigurationError when scopeId doesn't match the configured scope", async ({
      createSDK,
    }) => {
      const sdk = createSDK({ transportKeyPairScope: "tenant-1" });
      await expect(sdk.permits.warmTransportKeyPairScope("tenant-2")).rejects.toBeInstanceOf(
        ConfigurationError,
      );
    });

    test("warmTransportKeyPairScope succeeds with a signer configured but no connected wallet account — unlike warmTransportKeyPair", async ({
      createSDK,
      signer,
      relayer,
    }) => {
      vi.mocked(signer.walletAccount.getSnapshot).mockReturnValue(undefined);
      const sdk = createSDK({ transportKeyPairScope: "tenant-1" });

      // The sibling per-signer primitive silently no-ops under this exact condition —
      // this is precisely the gap warmTransportKeyPairScope exists to not have.
      await expect(sdk.permits.warmTransportKeyPair()).resolves.toBeUndefined();
      expect(relayer.generateTransportKeyPair).not.toHaveBeenCalled();

      await sdk.permits.warmTransportKeyPairScope("tenant-1");
      expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();
    });

    test("revokeTransportKeyPair succeeds with a signer configured but no connected wallet account", async ({
      createSDK,
      signer,
    }) => {
      vi.mocked(signer.walletAccount.getSnapshot).mockReturnValue(undefined);
      const sdk = createSDK({ transportKeyPairScope: "tenant-1" });

      await sdk.permits.warmTransportKeyPairScope("tenant-1");
      await expect(sdk.permits.revokeTransportKeyPair("tenant-1")).resolves.toBeUndefined();
    });

    test("warmTransportKeyPair, despite its per-signer-sounding name, mis-keys into a scope's shared slot when a scope is configured", async ({
      createSDK,
      storage,
      relayer,
    }) => {
      const signerB = createMockSigner(DELEGATOR);
      const sdkA = createSDK({ transportKeyPairScope: "tenant-1", storage });
      const sdkB = createSDK({ transportKeyPairScope: "tenant-1", storage, signer: signerB });

      vi.mocked(relayer.generateTransportKeyPair).mockClear();
      await sdkA.permits.warmTransportKeyPair();
      expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();

      // sdkB is a *different* signer sharing the same scope + storage. If
      // warmTransportKeyPair() had actually kept its per-signer contract, sdkB would
      // find no key under its own address and generate one of its own here. It doesn't
      // — because with a scope configured, `address` is ignored for storage keying and
      // sdkA's warm already landed in the shared slot sdkB also reads from.
      await sdkB.permits.grantPermit([CONTRACT_A]);
      expect(relayer.generateTransportKeyPair).toHaveBeenCalledOnce();
    });
  });

  describe("invalidateDecryptionSignatures", () => {
    test("throws SignerNotConfiguredError with no signer", async ({ createSDK }) => {
      const sdk = createSDK({ signer: undefined });
      await expect(sdk.permits.invalidateDecryptionSignatures()).rejects.toBeInstanceOf(
        SignerNotConfiguredError,
      );
    });

    test("submits the ACL write, then drops this chain's stored permits", async ({
      sdk,
      signer,
    }) => {
      await sdk.permits.grantPermit([CONTRACT_A]);
      await expect(sdk.permits.hasPermit([CONTRACT_A])).resolves.toBe(true);

      await sdk.permits.invalidateDecryptionSignatures();

      expect(signer.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({
          functionName: "invalidateDecryptionSignaturesBefore",
          args: [0n],
        }),
      );
      await expect(sdk.permits.hasPermit([CONTRACT_A])).resolves.toBe(false);
    });

    test("keeps stored permits when the ACL write reverts", async ({ sdk, signer }) => {
      await sdk.permits.grantPermit([CONTRACT_A]);
      vi.mocked(signer.writeContract).mockRejectedValueOnce(
        new Error("execution reverted: InvalidationTimestampTooLow()"),
      );

      await expect(sdk.permits.invalidateDecryptionSignatures()).rejects.toMatchObject({
        code: "INVALIDATION_TIMESTAMP_TOO_LOW",
      });

      await expect(sdk.permits.hasPermit([CONTRACT_A])).resolves.toBe(true);
    });

    test("throws ChainMismatchError when signer and provider disagree", async ({
      sdk,
      signer,
      provider,
    }) => {
      const account = { address: signer.walletAccount.getSnapshot()!.address, chainId: 1 };
      vi.mocked(signer.walletAccount.getSnapshot).mockReturnValue(account);
      vi.mocked(signer.requireWalletAccount).mockReturnValue(account);
      vi.mocked(provider.getChainId).mockResolvedValue(11155111);

      await expect(sdk.permits.invalidateDecryptionSignatures()).rejects.toBeInstanceOf(
        ChainMismatchError,
      );
      expect(signer.writeContract).not.toHaveBeenCalled();
    });
  });
});
