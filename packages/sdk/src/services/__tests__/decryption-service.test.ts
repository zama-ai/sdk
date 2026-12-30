import { getAddress, type Address } from "viem";
import { MAX_UINT64 } from "../../contracts";
import { WILDCARD_PERMIT } from "../../credentials/utils";
import {
  DelegationNotPropagatedError,
  InvalidTransportKeyPairError,
  NotEntitledError,
  PermitCheckUnavailableError,
  RevokedKmsContextError,
  RpcRateLimitError,
  SigningFailedError,
  SigningRejectedError,
  WalletAccountChangedError,
} from "../../errors";
import type { EncryptedInput } from "../../query/user-decrypt";
import type { EncryptedValue } from "../../relayer/types";
import type { GenericSigner } from "../../types";
import { describe, expect, test, vi } from "../../test-fixtures";
import { TEST_TKMS_VERSION, USER } from "../../test-fixtures/constants";
import { LoggerService } from "../logger-service";

import { CachingService } from "../caching-service";
import type { TypedValue } from "@fhevm/sdk/types";
import type { DecryptValuesParameters } from "@fhevm/sdk/actions/decrypt";

const CONTRACT_A = getAddress("0x3333333333333333333333333333333333333333") as Address;
const CONTRACT_B = getAddress("0x4444444444444444444444444444444444444444") as Address;
const HANDLE_A = `0x${"aa".repeat(32)}` as EncryptedValue;
const HANDLE_B = `0x${"bb".repeat(32)}` as EncryptedValue;
const ZERO_ENCRYPTED_VALUE = `0x${"00".repeat(32)}` as EncryptedValue;
const OTHER_ACCOUNT = getAddress("0x5555555555555555555555555555555555555555") as Address;

function switchAccount(signer: GenericSigner, address: Address): void {
  const account = { address, chainId: 31337 };
  vi.mocked(signer.requireWalletAccount).mockReturnValue(account);
  vi.mocked(signer.walletAccount.getSnapshot).mockReturnValue(account);
}

function handles(items: Array<[EncryptedValue, Address]>): EncryptedInput[] {
  return items.map(([encryptedValue, contractAddress]) => ({ encryptedValue, contractAddress }));
}

describe("DecryptionService", () => {
  // A delegated decrypt runs as the connected signer, so the delegate is the signer fixture.
  test.override({ delegateAddress: USER });

  test("decryptValues returns zero handles without credentials or relayer calls", async ({
    decryptionService,
    relayer,
    userAddress,
  }) => {
    await expect(
      decryptionService.decryptValues(handles([[ZERO_ENCRYPTED_VALUE, CONTRACT_A]]), userAddress),
    ).resolves.toEqual({ [ZERO_ENCRYPTED_VALUE]: 0n });
    expect(relayer.signUnifiedDecryptionPermit).not.toHaveBeenCalled();
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("evicts the transport key pair and surfaces a typed error when the relayer rejects it", async ({
    decryptionService,
    credentialService,
    relayer,
    userAddress,
  }) => {
    await credentialService.grantPermit([CONTRACT_A], { signer: USER });
    const generateCalls = vi.mocked(relayer.generateTransportKeyPair).mock.calls.length;

    // The relayer can no longer re-derive the stored key pair (post KMS/TKMS rotation).
    const parse = vi.mocked(relayer.parseTransportKeyPair);
    const parseValid = parse.getMockImplementation()!;
    parse.mockRejectedValue(new Error("invalid TransportKeyPairKeyPair"));

    await expect(
      decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
    ).rejects.toBeInstanceOf(InvalidTransportKeyPairError);
    parse.mockImplementation(parseValid);

    // Self-heal: the stale key pair was evicted, so the next resolution regenerates.
    await credentialService.grantPermit([CONTRACT_B], { signer: USER });
    expect(vi.mocked(relayer.generateTransportKeyPair).mock.calls.length).toBe(generateCalls + 1);
  });

  test("forwards the persisted tkmsVersion when re-deriving the key pair to decrypt", async ({
    decryptionService,
    credentialService,
    relayer,
    userAddress,
  }) => {
    // Warm a permit so the decrypt path re-derives the stored key pair; the TKMS
    // version persisted at generation must ride along so the relayer deserializes
    // the private key under the version it was generated with.
    await credentialService.grantPermit([CONTRACT_A], { signer: USER });
    vi.mocked(relayer.parseTransportKeyPair).mockClear();

    await decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress);

    expect(relayer.parseTransportKeyPair).toHaveBeenCalledWith(
      expect.objectContaining({ tkmsVersion: TEST_TKMS_VERSION }),
    );
  });

  test("decryptValues decrypts uncached handles grouped by contract and writes cache", async ({
    cachingService,
    createDecryptionService,
    relayer,
    userAddress,
    events,
  }) => {
    const emitEvent = vi.fn();
    const service = createDecryptionService({ emitEvent });
    vi.mocked(relayer.decryptValues)
      .mockResolvedValueOnce([{ type: "uint64", value: 10n } as TypedValue])
      .mockResolvedValueOnce([{ type: "uint64", value: 20n } as TypedValue]);

    const result = await service.decryptValues(
      handles([
        [HANDLE_A, CONTRACT_A],
        [HANDLE_B, CONTRACT_B],
      ]),
      userAddress,
    );

    expect(result).toEqual({ [HANDLE_A]: 10n, [HANDLE_B]: 20n });
    await expect(cachingService.get(userAddress, CONTRACT_A, HANDLE_A)).resolves.toBe(10n);
    await expect(cachingService.get(userAddress, CONTRACT_B, HANDLE_B)).resolves.toBe(20n);
    expect(relayer.decryptValues).toHaveBeenCalledWith(
      expect.objectContaining({ encryptedValues: [HANDLE_A], contractAddress: CONTRACT_A }),
    );
    expect(relayer.decryptValues).toHaveBeenCalledWith(
      expect.objectContaining({ encryptedValues: [HANDLE_B], contractAddress: CONTRACT_B }),
    );
    expect(emitEvent).toHaveBeenCalledWith(expect.objectContaining({ type: events.DecryptStart }));
    expect(emitEvent).toHaveBeenCalledWith(expect.objectContaining({ type: events.DecryptEnd }));
  });

  test("decryptValues serves a second decrypt of a euint32 handle from the cache", async ({
    decryptionService,
    relayer,
    userAddress,
  }) => {
    vi.mocked(relayer.decryptValues).mockResolvedValueOnce([
      { type: "uint32", value: 7 } as TypedValue,
    ]);
    const input = handles([[HANDLE_A, CONTRACT_A]]);

    await expect(decryptionService.decryptValues(input, userAddress)).resolves.toEqual({
      [HANDLE_A]: 7,
    });
    await expect(decryptionService.decryptValues(input, userAddress)).resolves.toEqual({
      [HANDLE_A]: 7,
    });
    expect(relayer.decryptValues).toHaveBeenCalledOnce();
  });

  test("a decrypt running when the cache is cleared returns its value without caching it", async ({
    cachingService,
    decryptionService,
    relayer,
    userAddress,
  }) => {
    vi.mocked(relayer.decryptValues).mockImplementationOnce(async () => {
      await cachingService.clearForRequester(userAddress);
      return [{ type: "uint64", value: 10n } as TypedValue];
    });

    await expect(
      decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
    ).resolves.toEqual({ [HANDLE_A]: 10n });
    await expect(cachingService.get(userAddress, CONTRACT_A, HANDLE_A)).resolves.toBeNull();
  });

  test("decryptValues splits one contract's handles across the 2048-bit request budget", async ({
    cachingService,
    decryptionService,
    relayer,
    userAddress,
  }) => {
    // 40 euint64 handles (64 bits each) on one contract = 2560 bits, over the
    // 2048 cap: must split into a 32-handle chunk (exactly 2048 bits) and an
    // 8-handle remainder, each within budget.
    const euint64Handles: EncryptedValue[] = Array.from(
      { length: 40 },
      (_, i) => `0x${i.toString(16).padStart(60, "0")}0500` as EncryptedValue,
    );
    const expected: Record<EncryptedValue, bigint> = {};
    euint64Handles.forEach((h, i) => {
      expected[h] = BigInt(i);
    });

    vi.mocked(relayer.decryptValues).mockImplementation(
      async ({ encryptedValues }: DecryptValuesParameters) => {
        return encryptedValues.map(
          (ev) => ({ type: "uint64", value: expected[ev as EncryptedValue] }) as TypedValue,
        );
      },
    );

    const result = await decryptionService.decryptValues(
      handles(euint64Handles.map((h) => [h, CONTRACT_A] as [EncryptedValue, Address])),
      userAddress,
    );

    expect(result).toEqual(expected);
    for (const h of euint64Handles) {
      await expect(cachingService.get(userAddress, CONTRACT_A, h)).resolves.toBe(expected[h]);
    }

    expect(relayer.decryptValues).toHaveBeenCalledTimes(2);
    const callSizes = vi
      .mocked(relayer.decryptValues)
      .mock.calls.map(([arg]) => arg.encryptedValues.length)
      .sort((a, b) => a - b);
    expect(callSizes).toEqual([8, 32]);
  });

  test("decryptValues serves cached values without prompting for credentials", async ({
    cachingService,
    decryptionService,
    relayer,
    userAddress,
  }) => {
    await cachingService.writer().set(userAddress, CONTRACT_A, HANDLE_A, 42n);

    await expect(
      decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
    ).resolves.toEqual({ [HANDLE_A]: 42n });
    expect(relayer.signUnifiedDecryptionPermit).not.toHaveBeenCalled();
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("decryptValues resolves credentials against all contracts including zero handles", async ({
    decryptionService,
    relayer,
    userAddress,
  }) => {
    vi.mocked(relayer.decryptValues).mockResolvedValue([
      { type: "uint64", value: 20n } as TypedValue,
    ]);

    await expect(
      decryptionService.decryptValues(
        handles([
          [ZERO_ENCRYPTED_VALUE, CONTRACT_A],
          [HANDLE_B, CONTRACT_B],
        ]),
        userAddress,
      ),
    ).resolves.toEqual({ [ZERO_ENCRYPTED_VALUE]: 0n, [HANDLE_B]: 20n });

    expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledWith(
      expect.objectContaining({ contractAddresses: [CONTRACT_A, CONTRACT_B] }),
    );
    expect(relayer.decryptValues).toHaveBeenCalledWith(
      expect.objectContaining({ encryptedValues: [HANDLE_B], contractAddress: CONTRACT_B }),
    );
  });

  test("delegatedDecryptValues validates delegation before returning cached values", async ({
    cachingService,
    decryptionService,
    provider,
    relayer,
    delegatorAddress,
    delegateAddress,
  }) => {
    await cachingService.writer().set(delegateAddress, CONTRACT_A, HANDLE_A, 42n, delegatorAddress);
    vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);

    await expect(
      decryptionService.delegatedDecryptValues(
        handles([[HANDLE_A, CONTRACT_A]]),
        delegatorAddress,
        delegateAddress,
      ),
    ).resolves.toEqual({ [HANDLE_A]: 42n });
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("delegatedDecryptValues does not read values cached by a direct decrypt", async ({
    cachingService,
    decryptionService,
    provider,
    relayer,
    delegatorAddress,
    delegateAddress,
  }) => {
    await cachingService.writer().set(delegatorAddress, CONTRACT_A, HANDLE_A, 42n);
    vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
    vi.mocked(relayer.decryptValues).mockResolvedValueOnce([
      { type: "uint64", value: 10n } as TypedValue,
    ]);

    await expect(
      decryptionService.delegatedDecryptValues(
        handles([[HANDLE_A, CONTRACT_A]]),
        delegatorAddress,
        delegateAddress,
      ),
    ).resolves.toEqual({ [HANDLE_A]: 10n });
    await expect(
      cachingService.get(delegateAddress, CONTRACT_A, HANDLE_A, delegatorAddress),
    ).resolves.toBe(10n);
  });

  test("delegatedDecryptValues fails fast when delegation is inactive", async ({
    decryptionService,
    provider,
    relayer,
    delegatorAddress,
    delegateAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(0n);

    await expect(
      decryptionService.delegatedDecryptValues(
        handles([[HANDLE_A, CONTRACT_A]]),
        delegatorAddress,
        delegateAddress,
      ),
    ).rejects.toMatchObject({ code: "DELEGATION_NOT_FOUND" });
    expect(relayer.signUnifiedDecryptionPermit).not.toHaveBeenCalled();
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("delegatedBatchDecryptHandlesAs isolates per-handle failures after batch failure", async ({
    decryptionService,
    provider,
    relayer,
    delegatorAddress,
    delegateAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
    vi.mocked(relayer.decryptValues)
      .mockRejectedValueOnce(new Error("batch failed"))
      .mockRejectedValueOnce(new Error("batch failed"))
      .mockResolvedValueOnce([{ type: "uint64", value: 10n } as TypedValue])
      .mockRejectedValueOnce(new Error("handle failed"));

    const result = await decryptionService.delegatedBatchDecryptHandlesAs({
      encryptedInputs: handles([
        [HANDLE_A, CONTRACT_A],
        [HANDLE_B, CONTRACT_B],
      ]),
      delegatorAddress,
      delegateAddress,
      maxConcurrency: 1,
    });

    expect(result.items).toEqual([
      { encryptedValue: HANDLE_A, contractAddress: CONTRACT_A, value: 10n },
      {
        encryptedValue: HANDLE_B,
        contractAddress: CONTRACT_B,
        error: expect.objectContaining({ code: "DECRYPTION_FAILED" }),
      },
    ]);
  });

  test("delegatedBatchDecryptHandlesAs does not cache values when the cache is cleared during the batch attempt", async ({
    cachingService,
    decryptionService,
    provider,
    relayer,
    delegatorAddress,
    delegateAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
    vi.mocked(relayer.decryptValues)
      .mockImplementationOnce(async () => {
        await cachingService.clearForRequester(delegateAddress);
        throw new Error("batch failed");
      })
      .mockRejectedValueOnce(new Error("batch failed"))
      .mockResolvedValueOnce([{ type: "uint64", value: 10n } as TypedValue])
      .mockResolvedValueOnce([{ type: "uint64", value: 20n } as TypedValue]);

    const result = await decryptionService.delegatedBatchDecryptHandlesAs({
      encryptedInputs: handles([
        [HANDLE_A, CONTRACT_A],
        [HANDLE_B, CONTRACT_B],
      ]),
      delegatorAddress,
      delegateAddress,
      maxConcurrency: 1,
    });

    expect(result.items).toEqual([
      { encryptedValue: HANDLE_A, contractAddress: CONTRACT_A, value: 10n },
      { encryptedValue: HANDLE_B, contractAddress: CONTRACT_B, value: 20n },
    ]);
    await expect(
      cachingService.get(delegateAddress, CONTRACT_A, HANDLE_A, delegatorAddress),
    ).resolves.toBeNull();
    await expect(
      cachingService.get(delegateAddress, CONTRACT_B, HANDLE_B, delegatorAddress),
    ).resolves.toBeNull();
  });

  test("delegatedBatchDecryptHandlesAs records missing non-zero relayer values as item errors", async ({
    decryptionService,
    provider,
    relayer,
    delegatorAddress,
    delegateAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
    vi.mocked(relayer.decryptValues).mockResolvedValue([]);

    const result = await decryptionService.delegatedBatchDecryptHandlesAs({
      encryptedInputs: handles([[HANDLE_A, CONTRACT_A]]),
      delegatorAddress,
      delegateAddress,
    });

    expect(result.items).toEqual([
      {
        encryptedValue: HANDLE_A,
        contractAddress: CONTRACT_A,
        error: expect.objectContaining({ code: "DECRYPTION_FAILED" }),
      },
    ]);
  });

  test("cache write failures do not fail a successful decrypt", async ({
    createDecryptionService,
    createMockStorage,
    relayer,
    userAddress,
  }) => {
    const storage = createMockStorage();
    storage.set = async () => {
      throw new Error("cache unavailable");
    };
    const service = createDecryptionService({
      cache: new CachingService(storage, new LoggerService()),
    });
    vi.mocked(relayer.decryptValues).mockResolvedValue([
      { type: "uint64", value: 10n } as TypedValue,
    ]);

    await expect(
      service.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
    ).resolves.toEqual({ [HANDLE_A]: 10n });
  });

  describe("revoked KMS context recovery (SDK-294)", () => {
    // The KMS signers read reverting with InvalidKmsContext, as it reaches us
    // through viem without the error in the read's ABI: raw data only.
    const revokedContextRevert = (): Error =>
      Object.assign(new Error("execution reverted"), {
        cause: {
          name: "ContractFunctionRevertedError",
          raw: `0x77ddbe81${"22".repeat(32)}`,
          signature: "0x77ddbe81",
        },
      });

    test("evicts the dead permit, re-grants, and retries once with the fresh permit", async ({
      decryptionService,
      credentialService,
      relayer,
      signer,
      userAddress,
    }) => {
      await credentialService.grantPermit([CONTRACT_A], { signer: USER });
      const grantsBefore = vi.mocked(relayer.signUnifiedDecryptionPermit).mock.calls.length;
      // A distinguishable signature for the recovery re-grant, so the retry
      // provably decrypts with the re-signed permit and not the dead one.
      const freshSignature = `0x${"44".repeat(65)}` as `0x${string}`;
      vi.mocked(signer.signTypedData).mockResolvedValueOnce(freshSignature);
      vi.mocked(relayer.decryptValues)
        .mockRejectedValueOnce(revokedContextRevert())
        .mockResolvedValueOnce([{ type: "uint64", value: 10n } as TypedValue]);

      await expect(
        decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
      ).resolves.toEqual({ [HANDLE_A]: 10n });

      // The pre-granted permit was evicted, so the retry re-signed exactly one.
      expect(vi.mocked(relayer.signUnifiedDecryptionPermit).mock.calls.length).toBe(
        grantsBefore + 1,
      );
      expect(relayer.decryptValues).toHaveBeenCalledTimes(2);
      const retryPermit = vi.mocked(relayer.decryptValues).mock.calls[1]![0]
        .signedPermit as unknown as { signature: string };
      expect(retryPermit.signature).toBe(freshSignature);
    });

    test("recovers the same way when the permit names a stale KMS context", async ({
      decryptionService,
      relayer,
      userAddress,
    }) => {
      // From KMSVerifier 0.4.0, @fhevm/sdk throws this when the permit does not
      // name the current KMS context.
      const stalePermit = Object.assign(new Error("sign a new permit"), {
        name: "InvalidSignedPermitError",
      });
      vi.mocked(relayer.decryptValues)
        .mockRejectedValueOnce(stalePermit)
        .mockResolvedValueOnce([{ type: "uint64", value: 10n } as TypedValue]);

      await expect(
        decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
      ).resolves.toEqual({ [HANDLE_A]: 10n });

      expect(relayer.decryptValues).toHaveBeenCalledTimes(2);
      expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledTimes(2);
    });

    test("recovers when the relayer rejects a permit that the cached KMS context still accepted", async ({
      decryptionService,
      relayer,
      userAddress,
    }) => {
      const rejected = Object.assign(new Error("bad request"), {
        name: "RelayerResponseApiError",
        status: 400,
      });
      const stalePermit = Object.assign(new Error("sign a new permit", { cause: rejected }), {
        name: "InvalidSignedPermitError",
      });
      vi.mocked(relayer.decryptValues)
        .mockRejectedValueOnce(stalePermit)
        .mockResolvedValueOnce([{ type: "uint64", value: 10n } as TypedValue]);

      await expect(
        decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
      ).resolves.toEqual({ [HANDLE_A]: 10n });

      expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledTimes(2);
    });

    test("retries only the still-unresolved chunks after a partial first pass", async ({
      decryptionService,
      relayer,
      userAddress,
    }) => {
      let contractBFailed = false;
      vi.mocked(relayer.decryptValues).mockImplementation(
        async ({ contractAddress }: DecryptValuesParameters) => {
          if (contractAddress === CONTRACT_B && !contractBFailed) {
            contractBFailed = true;
            throw revokedContextRevert();
          }
          return [
            { type: "uint64", value: contractAddress === CONTRACT_A ? 10n : 20n } as TypedValue,
          ];
        },
      );

      await expect(
        decryptionService.decryptValues(
          handles([
            [HANDLE_A, CONTRACT_A],
            [HANDLE_B, CONTRACT_B],
          ]),
          userAddress,
        ),
      ).resolves.toEqual({ [HANDLE_A]: 10n, [HANDLE_B]: 20n });

      // The satisfied chunk (A) is not re-decrypted by the retry.
      const calls = vi.mocked(relayer.decryptValues).mock.calls;
      expect(calls.filter(([p]) => p.contractAddress === CONTRACT_A)).toHaveLength(1);
      expect(calls.filter(([p]) => p.contractAddress === CONTRACT_B)).toHaveLength(2);
      expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledTimes(2);
    });

    test("a sibling failure settling first does not hide the revoked context", async ({
      decryptionService,
      relayer,
      signer,
      userAddress,
    }) => {
      // Contract A denies entitlement immediately; contract B's revoked-context
      // revert settles later. The recovery must still fire (the first-settled
      // rejection must not decide alone), then B succeeds under the fresh
      // permit while A's denial surfaces.
      let contractBFailed = false;
      vi.mocked(relayer.decryptValues).mockImplementation(
        async ({ contractAddress }: DecryptValuesParameters) => {
          if (contractAddress === CONTRACT_A) {
            throw new Error(`User ${userAddress} is not authorized to decrypt handle ${HANDLE_A}!`);
          }
          if (!contractBFailed) {
            contractBFailed = true;
            await new Promise((resolve) => setTimeout(resolve, 5));
            throw revokedContextRevert();
          }
          return [{ type: "uint64", value: 20n } as TypedValue];
        },
      );

      await expect(
        decryptionService.decryptValues(
          handles([
            [HANDLE_A, CONTRACT_A],
            [HANDLE_B, CONTRACT_B],
          ]),
          userAddress,
        ),
      ).rejects.toBeInstanceOf(NotEntitledError);

      // The recovery fired exactly once despite the earlier-settling denial.
      expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledTimes(2);
      expect(signer.signTypedData).toHaveBeenCalledTimes(2);
    });

    test("surfaces the typed error after the single retry fails identically", async ({
      decryptionService,
      relayer,
      userAddress,
    }) => {
      // The retry may re-hit the same revert (e.g. a lagging RPC node). One
      // recovery only: evict, re-grant, retry, then surface.
      vi.mocked(relayer.decryptValues).mockRejectedValue(revokedContextRevert());

      await expect(
        decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
      ).rejects.toBeInstanceOf(RevokedKmsContextError);

      expect(relayer.decryptValues).toHaveBeenCalledTimes(2);
      // Initial grant + one recovery re-grant, no further loops.
      expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledTimes(2);
    });

    test("recovers once for the whole call when several contracts share the dead context", async ({
      decryptionService,
      relayer,
      userAddress,
    }) => {
      const clear: Record<string, bigint> = { [HANDLE_A]: 10n, [HANDLE_B]: 20n };
      let failuresLeft = 2;
      vi.mocked(relayer.decryptValues).mockImplementation(
        async ({ encryptedValues }: DecryptValuesParameters) => {
          if (failuresLeft > 0) {
            failuresLeft--;
            throw revokedContextRevert();
          }
          return encryptedValues.map(
            (ev) => ({ type: "uint64", value: clear[ev as EncryptedValue] }) as TypedValue,
          );
        },
      );

      await expect(
        decryptionService.decryptValues(
          handles([
            [HANDLE_A, CONTRACT_A],
            [HANDLE_B, CONTRACT_B],
          ]),
          userAddress,
        ),
      ).resolves.toEqual({ [HANDLE_A]: 10n, [HANDLE_B]: 20n });

      // Both contracts failed on the first pass, yet the permit set was
      // re-granted once (one wallet prompt), not once per contract.
      expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledTimes(2);
      expect(relayer.decryptValues).toHaveBeenCalledTimes(4);
    });

    test("the delegated propagation retry loop does not re-arm the one-shot recovery", async ({
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.useFakeTimers();
      try {
        vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
        // Attempt 1: revoked context, recovery fires, the retry then hits a
        // propagation-lag denial, so the outer loop schedules attempt 2, which
        // hits the revoked context again. The spent budget must surface the
        // typed error instead of prompting again.
        vi.mocked(relayer.decryptValues)
          .mockRejectedValueOnce(revokedContextRevert())
          .mockRejectedValueOnce(
            new Error(`User ${delegatorAddress} is not authorized to decrypt handle ${HANDLE_A}!`),
          )
          .mockRejectedValue(revokedContextRevert());

        const settled = decryptionService
          .delegatedDecryptValues(
            handles([[HANDLE_A, CONTRACT_A]]),
            delegatorAddress,
            delegateAddress,
          )
          .catch((e: unknown) => e);
        await vi.advanceTimersByTimeAsync(2_000);

        expect(await settled).toBeInstanceOf(RevokedKmsContextError);
        // Initial grant + one recovery re-grant across the whole loop, not one
        // per propagation attempt.
        expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledTimes(2);
        expect(relayer.decryptValues).toHaveBeenCalledTimes(3);
      } finally {
        vi.useRealTimers();
      }
    });

    test("delegated batch aborts instead of recovering per item", async ({
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
      vi.mocked(relayer.decryptValues).mockRejectedValue(revokedContextRevert());

      await expect(
        decryptionService.delegatedBatchDecryptHandlesAs({
          encryptedInputs: handles([
            [HANDLE_A, CONTRACT_A],
            [HANDLE_B, CONTRACT_B],
          ]),
          delegatorAddress,
          delegateAddress,
          maxConcurrency: 1,
        }),
      ).rejects.toBeInstanceOf(RevokedKmsContextError);

      // The batch attempt spent the one allowed recovery (initial grant +
      // re-grant); the per-item fallback would have added one prompt per item.
      expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledTimes(2);
      // 2 contracts x 2 passes in the batch attempt, no per-item calls.
      expect(relayer.decryptValues).toHaveBeenCalledTimes(4);
    });

    test("identifies the recovery by the signatures the failed attempt decrypted with", async ({
      decryptionService,
      credentialService,
      relayer,
      userAddress,
    }) => {
      const granted = await credentialService.grantPermit([CONTRACT_A], { signer: USER });
      const recoverPermits = vi.spyOn(credentialService, "recoverPermits");
      vi.mocked(relayer.decryptValues)
        .mockRejectedValueOnce(revokedContextRevert())
        .mockResolvedValueOnce([{ type: "uint64", value: 10n } as TypedValue]);

      await decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress);

      expect(recoverPermits).toHaveBeenCalledWith([CONTRACT_A], {
        signer: userAddress,
        delegator: undefined,
        staleSignatures: granted.permissions.map((p) => p.serializedPermit.signature),
      });
    });

    test("a later call holding the already-replaced permit does not re-prompt", async ({
      decryptionService,
      credentialService,
      relayer,
      signer,
      userAddress,
    }) => {
      await credentialService.grantPermit([CONTRACT_A], { signer: USER });
      vi.mocked(signer.signTypedData).mockClear();
      const grantsBefore = vi.mocked(relayer.signUnifiedDecryptionPermit).mock.calls.length;

      // The second call grabs the same stale permit before the first call's
      // recovery runs, then fails only once that recovery has fully settled:
      // separate `RecoveryBudget`s, so nothing in-flight is left to join.
      let gate: () => void = () => {};
      const gated = new Promise<void>((resolve) => {
        gate = resolve;
      });
      let secondReachedRelayer: () => void = () => {};
      const secondStarted = new Promise<void>((resolve) => {
        secondReachedRelayer = resolve;
      });
      let firstFailed = false;
      let secondFailed = false;
      vi.mocked(relayer.decryptValues).mockImplementation(
        async ({ encryptedValues }: DecryptValuesParameters) => {
          const isSecond = encryptedValues.includes(HANDLE_B);
          if (isSecond && !secondFailed) {
            secondFailed = true;
            secondReachedRelayer();
            await gated;
            throw revokedContextRevert();
          }
          if (!isSecond && !firstFailed) {
            firstFailed = true;
            throw revokedContextRevert();
          }
          return [{ type: "uint64", value: isSecond ? 20n : 10n } as TypedValue];
        },
      );

      const second = decryptionService.decryptValues(
        handles([[HANDLE_B, CONTRACT_A]]),
        userAddress,
      );
      await secondStarted;
      await expect(
        decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
      ).resolves.toEqual({ [HANDLE_A]: 10n });
      gate();

      await expect(second).resolves.toEqual({ [HANDLE_B]: 20n });
      // One re-grant for the two revoked failures: the second call recognized
      // its permit as already replaced and retried with the fresh one.
      expect(vi.mocked(relayer.signUnifiedDecryptionPermit).mock.calls.length).toBe(
        grantsBefore + 1,
      );
      expect(signer.signTypedData).toHaveBeenCalledOnce();
    });

    test("a failed recovery re-grant surfaces the revocation, not the signing failure", async ({
      decryptionService,
      credentialService,
      relayer,
      signer,
      userAddress,
    }) => {
      await credentialService.grantPermit([CONTRACT_A], { signer: USER });
      vi.mocked(relayer.decryptValues).mockRejectedValue(revokedContextRevert());
      // The recovery re-grant fails mechanically, e.g. a custody signer that
      // cannot produce wallet signatures.
      vi.mocked(signer.signTypedData).mockRejectedValueOnce(
        new Error("custody signer unavailable"),
      );

      const error = await decryptionService
        .decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(RevokedKmsContextError);
      expect((error as Error).cause).toBeInstanceOf(SigningFailedError);
    });

    test("a recovery that cannot check the stored permits surfaces that, unwrapped", async ({
      decryptionService,
      credentialService,
      relayer,
      signer,
      userAddress,
    }) => {
      await credentialService.grantPermit([CONTRACT_A], { signer: USER });
      vi.mocked(signer.signTypedData).mockClear();
      vi.mocked(relayer.decryptValues).mockRejectedValue(revokedContextRevert());
      // The first check resolves the decrypt's credentials; the recovery's checks fail.
      vi.mocked(relayer.initPermitVerification)
        .mockResolvedValueOnce(undefined)
        .mockRejectedValue(new Error("backend offline"));

      await expect(
        decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
      ).rejects.toBeInstanceOf(PermitCheckUnavailableError);
      expect(signer.signTypedData).not.toHaveBeenCalled();
    });

    test("a rejected recovery re-grant prompt stays a rejection", async ({
      decryptionService,
      credentialService,
      relayer,
      signer,
      userAddress,
    }) => {
      await credentialService.grantPermit([CONTRACT_A], { signer: USER });
      vi.mocked(relayer.decryptValues).mockRejectedValue(revokedContextRevert());
      vi.mocked(signer.signTypedData).mockRejectedValueOnce(
        Object.assign(new Error("User rejected the request."), { code: 4001 }),
      );

      await expect(
        decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
      ).rejects.toBeInstanceOf(SigningRejectedError);
    });
  });

  describe("RPC rate-limit classification (SDK-239)", () => {
    test("delegatedUserDecrypt throws RpcRateLimitError when a delegation pre-check read is rate-limited", async ({
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      const rpcError = Object.assign(new Error("Too Many Requests"), { code: -32005 });
      vi.mocked(provider.readContract).mockRejectedValue(rpcError);

      await expect(
        decryptionService.delegatedDecryptValues(
          handles([[HANDLE_A, CONTRACT_A]]),
          delegatorAddress,
          delegateAddress,
        ),
      ).rejects.toBeInstanceOf(RpcRateLimitError);
      expect(relayer.decryptValues).not.toHaveBeenCalled();
    });

    test("maps the relayer's not-entitled failure on the delegated path to transient DelegationNotPropagatedError", async ({
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
      // After the worker boundary only the message survives.
      vi.mocked(relayer.decryptValues).mockRejectedValue(
        new Error(`User ${delegatorAddress} is not authorized to decrypt handle ${HANDLE_A}!`),
      );

      const error = await decryptionService
        .delegatedDecryptValues(
          handles([[HANDLE_A, CONTRACT_A]]),
          delegatorAddress,
          delegateAddress,
          // Assert the mapping only: opt out of the propagation retry so the
          // first not-propagated response surfaces immediately.
          { waitForPropagation: false },
        )
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(DelegationNotPropagatedError);
      expect(error).not.toBeInstanceOf(NotEntitledError);
    });

    test("delegatedDecryptValues rides out the propagation window and resolves once the delegation syncs", async ({
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.useFakeTimers();
      try {
        vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
        const notPropagated = new Error(
          `User ${delegatorAddress} is not authorized to decrypt handle ${HANDLE_A}!`,
        );
        vi.mocked(relayer.decryptValues)
          .mockRejectedValueOnce(notPropagated)
          .mockRejectedValueOnce(notPropagated)
          .mockResolvedValueOnce([{ type: "uint64", value: 7n } as TypedValue]);

        const promise = decryptionService.delegatedDecryptValues(
          handles([[HANDLE_A, CONTRACT_A]]),
          delegatorAddress,
          delegateAddress,
        );
        // Two 2s retries, then success on the third attempt.
        await vi.advanceTimersByTimeAsync(4000);

        await expect(promise).resolves.toEqual({ [HANDLE_A]: 7n });
        expect(relayer.decryptValues).toHaveBeenCalledTimes(3);
      } finally {
        vi.useRealTimers();
      }
    });

    test("delegatedDecryptValues retries a delegation-check denial and resolves once the delegation syncs", async ({
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.useFakeTimers();
      try {
        vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
        vi.mocked(relayer.decryptValues)
          .mockRejectedValueOnce(
            new Error(
              `Delegate ${delegateAddress} is not delegated by ${delegatorAddress} to user decrypt handle ${HANDLE_A} on contract ${CONTRACT_A}!`,
            ),
          )
          .mockResolvedValueOnce([{ type: "uint64", value: 7n } as TypedValue]);

        const promise = decryptionService.delegatedDecryptValues(
          handles([[HANDLE_A, CONTRACT_A]]),
          delegatorAddress,
          delegateAddress,
        );
        await vi.advanceTimersByTimeAsync(2_000);

        await expect(promise).resolves.toEqual({ [HANDLE_A]: 7n });
        expect(relayer.decryptValues).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });

    test("delegatedDecryptValues does not cache a value when the cache is cleared before a propagation retry", async ({
      cachingService,
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.useFakeTimers();
      try {
        vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
        vi.mocked(relayer.decryptValues)
          .mockImplementationOnce(async () => {
            await cachingService.clearForRequester(delegateAddress);
            throw new Error(
              `User ${delegatorAddress} is not authorized to decrypt handle ${HANDLE_A}!`,
            );
          })
          .mockResolvedValueOnce([{ type: "uint64", value: 7n } as TypedValue]);

        const promise = decryptionService.delegatedDecryptValues(
          handles([[HANDLE_A, CONTRACT_A]]),
          delegatorAddress,
          delegateAddress,
        );
        await vi.advanceTimersByTimeAsync(2_000);

        await expect(promise).resolves.toEqual({ [HANDLE_A]: 7n });
        expect(relayer.decryptValues).toHaveBeenCalledTimes(2);
        await expect(
          cachingService.get(delegateAddress, CONTRACT_A, HANDLE_A, delegatorAddress),
        ).resolves.toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    test("delegatedDecryptValues gives up with DelegationNotPropagatedError after the retry budget", async ({
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.useFakeTimers();
      try {
        vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
        vi.mocked(relayer.decryptValues).mockRejectedValue(
          new Error(`User ${delegatorAddress} is not authorized to decrypt handle ${HANDLE_A}!`),
        );

        const settled = decryptionService
          .delegatedDecryptValues(
            handles([[HANDLE_A, CONTRACT_A]]),
            delegatorAddress,
            delegateAddress,
          )
          .catch((e: unknown) => e);
        // Exhaust the ~30s budget.
        await vi.advanceTimersByTimeAsync(30_000);

        expect(await settled).toBeInstanceOf(DelegationNotPropagatedError);
        // It retried rather than giving up on the first response.
        expect(vi.mocked(relayer.decryptValues).mock.calls.length).toBeGreaterThan(1);
      } finally {
        vi.useRealTimers();
      }
    });

    test("delegatedDecryptValues with waitForPropagation:false fails fast on the first response", async ({
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
      vi.mocked(relayer.decryptValues).mockRejectedValue(
        new Error(`User ${delegatorAddress} is not authorized to decrypt handle ${HANDLE_A}!`),
      );

      await expect(
        decryptionService.delegatedDecryptValues(
          handles([[HANDLE_A, CONTRACT_A]]),
          delegatorAddress,
          delegateAddress,
          { waitForPropagation: false },
        ),
      ).rejects.toBeInstanceOf(DelegationNotPropagatedError);
      expect(relayer.decryptValues).toHaveBeenCalledTimes(1);
    });

    test("delegatedBatchDecryptHandlesAs aborts on RpcRateLimitError instead of per-item retry", async ({
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.mocked(provider.readContract).mockRejectedValue(
        Object.assign(new Error("Too Many Requests"), { code: -32005 }),
      );

      await expect(
        decryptionService.delegatedBatchDecryptHandlesAs({
          encryptedInputs: handles([
            [HANDLE_A, CONTRACT_A],
            [HANDLE_B, CONTRACT_B],
          ]),
          delegatorAddress,
          delegateAddress,
          maxConcurrency: 1,
        }),
      ).rejects.toBeInstanceOf(RpcRateLimitError);
      expect(relayer.decryptValues).not.toHaveBeenCalled();
    });

    test("delegatedBatchDecryptHandlesAs aborts on WalletAccountChangedError instead of per-item retry", async ({
      decryptionService,
      credentialService,
      provider,
      relayer,
      signer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
      const grantPermit = vi.spyOn(credentialService, "grantPermit");
      switchAccount(signer, OTHER_ACCOUNT);

      await expect(
        decryptionService.delegatedBatchDecryptHandlesAs({
          encryptedInputs: handles([
            [HANDLE_A, CONTRACT_A],
            [HANDLE_B, CONTRACT_B],
          ]),
          delegatorAddress,
          delegateAddress,
          maxConcurrency: 1,
        }),
      ).rejects.toBeInstanceOf(WalletAccountChangedError);
      // Only the batch attempt's delegation reads (two contracts and the wildcard) and grant:
      // the per-item fallback never ran.
      expect(provider.readContract).toHaveBeenCalledTimes(3);
      expect(grantPermit).toHaveBeenCalledOnce();
      expect(relayer.decryptValues).not.toHaveBeenCalled();
    });

    test("delegatedBatchDecryptHandlesAs aborts on PermitCheckUnavailableError instead of per-item retry", async ({
      decryptionService,
      credentialService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
      await credentialService.grantPermit([CONTRACT_A, CONTRACT_B], {
        signer: USER,
        delegator: delegatorAddress,
      });
      vi.mocked(relayer.initPermitVerification)
        .mockClear()
        .mockRejectedValue(new Error("backend offline"));

      await expect(
        decryptionService.delegatedBatchDecryptHandlesAs({
          encryptedInputs: handles([
            [HANDLE_A, CONTRACT_A],
            [HANDLE_B, CONTRACT_B],
          ]),
          delegatorAddress,
          delegateAddress,
          maxConcurrency: 1,
        }),
      ).rejects.toBeInstanceOf(PermitCheckUnavailableError);
      expect(relayer.initPermitVerification).toHaveBeenCalledTimes(1);
      expect(relayer.decryptValues).not.toHaveBeenCalled();
    });

    test("a fatal error in the per-item fallback short-circuits the still-queued items", async ({
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      // 3 handles, concurrency 2: the bulk attempt fails non-fatally (so we fall
      // into the per-item loop), then the first per-item worker hits a fatal
      // RpcRateLimitError. Without the shared abort flag the freed worker would
      // pick up the third item and re-hit the throttled relayer; we assert it
      // does not.
      const CONTRACT_C = getAddress("0x5555555555555555555555555555555555555555") as Address;
      const HANDLE_C = `0x${"cc".repeat(32)}` as EncryptedValue;
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);

      let bulkCalls = 0;
      let resolveAFailed = (): void => {};
      const aFailed = new Promise<void>((r) => {
        resolveAFailed = r;
      });
      vi.mocked(relayer.decryptValues).mockImplementation(
        async ({ encryptedValues }: DecryptValuesParameters) => {
          // Bulk phase: one call per contract, all reject non-fatally.
          if (bulkCalls < 3) {
            bulkCalls++;
            throw new Error("batch failed");
          }
          // Per-item phase.
          const ev = encryptedValues[0];
          if (ev === HANDLE_A) {
            resolveAFailed();
            throw Object.assign(new Error("Too Many Requests"), { code: -32005 });
          }
          if (ev === HANDLE_B) {
            // Let HANDLE_A's fatal classification flip the abort flag first, then
            // a macrotask hop so the freed worker re-enters the loop afterwards.
            await aFailed;
            await new Promise((r) => setTimeout(r, 5));
            return [{ type: "uint64", value: 20n } as TypedValue];
          }
          return [{ type: "uint64", value: 30n } as TypedValue];
        },
      );

      await expect(
        decryptionService.delegatedBatchDecryptHandlesAs({
          encryptedInputs: handles([
            [HANDLE_A, CONTRACT_A],
            [HANDLE_B, CONTRACT_B],
            [HANDLE_C, CONTRACT_C],
          ]),
          delegatorAddress,
          delegateAddress,
          maxConcurrency: 2,
        }),
      ).rejects.toBeInstanceOf(RpcRateLimitError);

      // 3 bulk calls (one per contract) + 2 per-item calls (HANDLE_A fatal,
      // HANDLE_B in-flight). HANDLE_C is short-circuited by the abort flag, so it
      // never reaches the relayer: without the flag this would be 6.
      expect(relayer.decryptValues).toHaveBeenCalledTimes(5);
    });
  });

  describe("V2 permit routing", () => {
    test("routes a V2 permit through decrypt", async ({
      decryptionService,
      relayer,
      userAddress,
    }) => {
      await decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress);

      expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledOnce();
      // The decrypt dispatch itself needs no V1/V2 branching: @fhevm/sdk routes
      // on signedPermit.version internally (v2/v3 user-decrypt) — this just
      // confirms a V2 permit reaches relayer.decryptValues correctly.
      expect(relayer.decryptValues).toHaveBeenCalledWith(
        expect.objectContaining({ signedPermit: expect.objectContaining({ version: 2 }) }),
      );
    });

    test("a direct V2 decrypt resolves ownerAddress to the requester", async ({
      decryptionService,
      relayer,
      userAddress,
    }) => {
      await decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress);

      expect(relayer.decryptValues).toHaveBeenCalledWith(
        expect.objectContaining({
          signedPermit: expect.objectContaining({ encryptedDataOwnerAddress: userAddress }),
        }),
      );
    });

    test("a delegated V2 decrypt resolves ownerAddress to the delegator", async ({
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);

      await decryptionService.delegatedDecryptValues(
        handles([[HANDLE_A, CONTRACT_A]]),
        delegatorAddress,
        delegateAddress,
      );

      expect(relayer.decryptValues).toHaveBeenCalledWith(
        expect.objectContaining({
          signedPermit: expect.objectContaining({
            version: 2,
            encryptedDataOwnerAddress: delegatorAddress,
          }),
        }),
      );
    });

    test("a delegated V2 wildcard decrypt resolves ownerAddress to the delegator", async ({
      credentialService,
      decryptionService,
      provider,
      relayer,
      delegatorAddress,
      delegateAddress,
      userAddress,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
      await credentialService.grantPermit(WILDCARD_PERMIT, {
        signer: userAddress,
        delegator: delegatorAddress,
      });

      await decryptionService.delegatedDecryptValues(
        handles([[HANDLE_A, CONTRACT_A]]),
        delegatorAddress,
        delegateAddress,
      );

      expect(relayer.decryptValues).toHaveBeenCalledWith(
        expect.objectContaining({
          signedPermit: expect.objectContaining({
            version: 2,
            encryptedDataOwnerAddress: delegatorAddress,
          }),
        }),
      );
    });
  });

  describe("cross-contract batching", () => {
    test("a wildcard permit covering 3 contracts still dispatches one relayer call per contract today", async ({
      credentialService,
      decryptionService,
      relayer,
      userAddress,
    }) => {
      const CONTRACT_D = getAddress("0x6666666666666666666666666666666666666666") as Address;
      const HANDLE_D = `0x${"dd".repeat(32)}` as EncryptedValue;
      await credentialService.grantPermit(WILDCARD_PERMIT, { signer: userAddress });

      await decryptionService.decryptValues(
        handles([
          [HANDLE_A, CONTRACT_A],
          [HANDLE_B, CONTRACT_B],
          [HANDLE_D, CONTRACT_D],
        ]),
        userAddress,
      );

      // Decryption groups uncached handles by contract unconditionally, even
      // though a single wildcard permit already covers every contract in this
      // batch — so this is 3 relayer calls, not 1. If a future change adds a
      // fast path for single-permit-covered batches, this assertion is the
      // one to flip to `toHaveBeenCalledTimes(1)`.
      expect(relayer.decryptValues).toHaveBeenCalledTimes(3);
    });
  });

  describe("wallet account switch", () => {
    test("refuses a decrypt when the wallet switches account during the cache lookup", async ({
      cachingService,
      decryptionService,
      relayer,
      signer,
      userAddress,
    }) => {
      vi.spyOn(cachingService, "get").mockImplementationOnce(async () => {
        switchAccount(signer, OTHER_ACCOUNT);
        return null;
      });

      const error = await decryptionService
        .decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(WalletAccountChangedError);
      expect(error).toMatchObject({ expectedAddress: userAddress, actualAddress: OTHER_ACCOUNT });
      expect(relayer.signUnifiedDecryptionPermit).not.toHaveBeenCalled();
      expect(relayer.decryptValues).not.toHaveBeenCalled();
      await expect(cachingService.get(userAddress, CONTRACT_A, HANDLE_A)).resolves.toBeNull();
    });

    test("evicts the decrypting account's key pair, not the new account's, after a switch", async ({
      credentialService,
      decryptionService,
      relayer,
      signer,
      userAddress,
    }) => {
      switchAccount(signer, OTHER_ACCOUNT);
      await credentialService.grantPermit([CONTRACT_A], { signer: OTHER_ACCOUNT });
      switchAccount(signer, userAddress);
      await credentialService.grantPermit([CONTRACT_A], { signer: userAddress });

      // Armed once the permit resolved, so the decrypt's own key pair parse is the one that fails.
      let armed = false;
      const grant = credentialService.grantPermit.bind(credentialService);
      vi.spyOn(credentialService, "grantPermit").mockImplementation(async (...args) => {
        const result = await grant(...args);
        armed = true;
        return result;
      });
      const parse = vi.mocked(relayer.parseTransportKeyPair);
      const parseValid = parse.getMockImplementation()!;
      parse.mockImplementation(async (input) => {
        if (!armed) {
          return parseValid(input);
        }
        switchAccount(signer, OTHER_ACCOUNT);
        throw new Error("invalid TransportKeyPairKeyPair");
      });
      await expect(
        decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
      ).rejects.toBeInstanceOf(InvalidTransportKeyPairError);
      parse.mockImplementation(parseValid);
      vi.mocked(credentialService.grantPermit).mockRestore();

      const generateCalls = vi.mocked(relayer.generateTransportKeyPair).mock.calls.length;
      await credentialService.grantPermit([CONTRACT_B], { signer: OTHER_ACCOUNT });
      expect(relayer.generateTransportKeyPair).toHaveBeenCalledTimes(generateCalls);
      switchAccount(signer, userAddress);
      await credentialService.grantPermit([CONTRACT_B], { signer: userAddress });
      expect(relayer.generateTransportKeyPair).toHaveBeenCalledTimes(generateCalls + 1);
    });

    test("refuses a decrypt when the new account already holds a stored permit", async ({
      cachingService,
      credentialService,
      decryptionService,
      relayer,
      signer,
      userAddress,
    }) => {
      switchAccount(signer, OTHER_ACCOUNT);
      await credentialService.grantPermit([CONTRACT_A], { signer: OTHER_ACCOUNT });
      switchAccount(signer, userAddress);
      vi.mocked(relayer.signUnifiedDecryptionPermit).mockClear();
      vi.spyOn(cachingService, "get").mockImplementationOnce(async () => {
        switchAccount(signer, OTHER_ACCOUNT);
        return null;
      });

      await expect(
        decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
      ).rejects.toBeInstanceOf(WalletAccountChangedError);
      expect(relayer.signUnifiedDecryptionPermit).not.toHaveBeenCalled();
      expect(relayer.decryptValues).not.toHaveBeenCalled();
      await expect(cachingService.get(userAddress, CONTRACT_A, HANDLE_A)).resolves.toBeNull();
    });

    test("refuses a delegated decrypt when the wallet switches account during the cache lookup", async ({
      cachingService,
      decryptionService,
      provider,
      relayer,
      signer,
      delegatorAddress,
      delegateAddress,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
      vi.spyOn(cachingService, "get").mockImplementationOnce(async () => {
        switchAccount(signer, OTHER_ACCOUNT);
        return null;
      });

      await expect(
        decryptionService.delegatedDecryptValues(
          handles([[HANDLE_A, CONTRACT_A]]),
          delegatorAddress,
          delegateAddress,
        ),
      ).rejects.toMatchObject({
        code: "WALLET_ACCOUNT_CHANGED",
        expectedAddress: delegateAddress,
        actualAddress: OTHER_ACCOUNT,
      });
      expect(relayer.signUnifiedDecryptionPermit).not.toHaveBeenCalled();
      expect(relayer.decryptValues).not.toHaveBeenCalled();
      await expect(
        cachingService.get(delegateAddress, CONTRACT_A, HANDLE_A, delegatorAddress),
      ).resolves.toBeNull();
    });

    test("refuses the revoked-context re-grant when the wallet switched account", async ({
      decryptionService,
      relayer,
      signer,
      userAddress,
    }) => {
      vi.mocked(relayer.decryptValues).mockImplementationOnce(async () => {
        switchAccount(signer, OTHER_ACCOUNT);
        throw Object.assign(new Error("execution reverted"), {
          cause: {
            name: "ContractFunctionRevertedError",
            raw: `0x77ddbe81${"22".repeat(32)}`,
            signature: "0x77ddbe81",
          },
        });
      });

      await expect(
        decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
      ).rejects.toBeInstanceOf(WalletAccountChangedError);
      expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledOnce();
      expect(relayer.decryptValues).toHaveBeenCalledOnce();
    });

    test("refuses the revoked-context re-grant when the wallet switches account just before signing", async ({
      decryptionService,
      relayer,
      signer,
      storage,
      userAddress,
    }) => {
      // Armed once the recovery cleared the revoked scope, so the switch lands
      // after the re-grant's entry check and before its signature.
      let scopeCleared = false;
      let revoked = false;
      const remove = storage.delete.bind(storage);
      vi.spyOn(storage, "delete").mockImplementation(async (key) => {
        scopeCleared ||= revoked;
        return remove(key);
      });
      const parse = vi.mocked(relayer.parseTransportKeyPair);
      const parseKeyPair = parse.getMockImplementation()!;
      parse.mockImplementation((...args) => {
        if (scopeCleared) {
          switchAccount(signer, OTHER_ACCOUNT);
        }
        return parseKeyPair(...args);
      });
      vi.mocked(relayer.decryptValues).mockImplementationOnce(async () => {
        revoked = true;
        throw Object.assign(new Error("execution reverted"), {
          cause: {
            name: "ContractFunctionRevertedError",
            raw: `0x77ddbe81${"22".repeat(32)}`,
            signature: "0x77ddbe81",
          },
        });
      });

      await expect(
        decryptionService.decryptValues(handles([[HANDLE_A, CONTRACT_A]]), userAddress),
      ).rejects.toBeInstanceOf(WalletAccountChangedError);
      expect(relayer.signUnifiedDecryptionPermit).toHaveBeenCalledOnce();
      expect(relayer.decryptValues).toHaveBeenCalledOnce();
    });
  });
});
