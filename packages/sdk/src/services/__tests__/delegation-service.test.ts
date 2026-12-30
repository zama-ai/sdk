import { getAddress, type Address } from "viem";
import { MAX_UINT64, WILDCARD_CONTRACT } from "../../contracts";
import {
  DelegationCooldownError,
  InvalidationTimestampInFutureError,
  InvalidationTimestampTooLowError,
  TransactionRevertedError,
  WalletAccountChangedError,
} from "../../errors";
import type { GenericProvider, ReadContractConfig } from "../../types";
import { LoggerService } from "../logger-service";
import { describe, expect, test, vi } from "../../test-fixtures";

const CONTRACT = getAddress("0x3333333333333333333333333333333333333333") as Address;
const OTHER_ACCOUNT = getAddress("0x7777777777777777777777777777777777777777") as Address;

/** Gives `provider` a `multicall` that answers each expiry read by its contract argument. */
function mockExpiryReads(provider: GenericProvider, expiries: ReadonlyMap<Address, bigint>) {
  const multicall = vi.fn(async ({ calls }: { calls: readonly ReadContractConfig[] }) =>
    calls.map((call) => expiries.get((call.args as readonly Address[])[2]!) ?? 0n),
  );
  provider.multicall = multicall as unknown as NonNullable<GenericProvider["multicall"]>;
  return multicall;
}

describe("DelegationService", () => {
  test("reports active delegation for permanent and future expiries", async ({
    delegationService,
    provider,
    delegatorAddress,
    delegateAddress,
  }) => {
    // Each isDelegated call reads the target contract row and the wildcard row.
    vi.mocked(provider.readContract)
      .mockResolvedValueOnce(MAX_UINT64)
      .mockResolvedValueOnce(0n)
      .mockResolvedValueOnce(20n)
      .mockResolvedValueOnce(0n);
    vi.mocked(provider.getBlockTimestamp).mockResolvedValue(10n);

    await expect(
      delegationService.isDelegated({
        contractAddress: CONTRACT,
        delegatorAddress,
        delegateAddress,
      }),
    ).resolves.toBe(true);
    await expect(
      delegationService.isDelegated({
        contractAddress: CONTRACT,
        delegatorAddress,
        delegateAddress,
      }),
    ).resolves.toBe(true);
  });

  test("reports inactive delegation for missing and expired expiries", async ({
    delegationService,
    provider,
    delegatorAddress,
    delegateAddress,
  }) => {
    // Each isDelegated call reads the target contract row and the wildcard row.
    vi.mocked(provider.readContract)
      .mockResolvedValueOnce(0n)
      .mockResolvedValueOnce(0n)
      .mockResolvedValueOnce(10n)
      .mockResolvedValueOnce(0n);
    vi.mocked(provider.getBlockTimestamp).mockResolvedValue(20n);

    await expect(
      delegationService.isDelegated({
        contractAddress: CONTRACT,
        delegatorAddress,
        delegateAddress,
      }),
    ).resolves.toBe(false);
    await expect(
      delegationService.isDelegated({
        contractAddress: CONTRACT,
        delegatorAddress,
        delegateAddress,
      }),
    ).resolves.toBe(false);
  });

  test("getStatus reads the target and wildcard rows and reports inactive when both are empty", async ({
    delegationService,
    provider,
    delegatorAddress,
    delegateAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(0n);

    await expect(
      delegationService.getStatus({ contractAddress: CONTRACT, delegatorAddress, delegateAddress }),
    ).resolves.toEqual({ isActive: false, expiryTimestamp: 0n });
    expect(provider.readContract).toHaveBeenCalledTimes(2);
    expect(provider.getBlockTimestamp).not.toHaveBeenCalled();
  });

  test("getStatus skips getBlockTimestamp for a permanent delegation", async ({
    delegationService,
    provider,
    delegatorAddress,
    delegateAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);

    await expect(
      delegationService.getStatus({ contractAddress: CONTRACT, delegatorAddress, delegateAddress }),
    ).resolves.toEqual({ isActive: true, expiryTimestamp: MAX_UINT64 });
    expect(provider.getBlockTimestamp).not.toHaveBeenCalled();
  });

  test("getStatus falls back to an active wildcard grant when the contract row is empty", async ({
    delegationService,
    provider,
    delegatorAddress,
    delegateAddress,
  }) => {
    vi.mocked(provider.readContract).mockImplementation(
      async (config: { args: readonly unknown[] }) =>
        config.args[2] === WILDCARD_CONTRACT ? MAX_UINT64 : 0n,
    );

    await expect(
      delegationService.getStatus({ contractAddress: CONTRACT, delegatorAddress, delegateAddress }),
    ).resolves.toEqual({ isActive: true, expiryTimestamp: MAX_UINT64 });
  });

  test("getStatus does not double-read the wildcard row when queried directly", async ({
    delegationService,
    provider,
    delegatorAddress,
    delegateAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);

    await expect(
      delegationService.getStatus({
        contractAddress: WILDCARD_CONTRACT,
        delegatorAddress,
        delegateAddress,
      }),
    ).resolves.toEqual({ isActive: true, expiryTimestamp: MAX_UINT64 });
    expect(provider.readContract).toHaveBeenCalledTimes(1);
  });

  test("finds missing and expired delegations by contract", async ({
    delegationService,
    provider,
    delegatorAddress,
    delegateAddress,
  }) => {
    const activeContract = getAddress("0x1111111111111111111111111111111111111111") as Address;
    const missingContract = getAddress("0x2222222222222222222222222222222222222222") as Address;
    const expiredContract = getAddress("0x4444444444444444444444444444444444444444") as Address;
    const futureContract = getAddress("0x5555555555555555555555555555555555555555") as Address;
    const expiries = new Map<Address, bigint>([
      [activeContract, MAX_UINT64],
      [missingContract, 0n],
      [expiredContract, 10n],
      [futureContract, 30n],
      [WILDCARD_CONTRACT, 0n],
    ]);
    const multicall = mockExpiryReads(provider, expiries);
    vi.mocked(provider.getBlockTimestamp).mockResolvedValue(20n);

    const inactive = await delegationService.findInactiveDelegations(
      [activeContract, missingContract, expiredContract.toLowerCase() as Address, futureContract],
      delegatorAddress,
      delegateAddress,
    );

    expect(inactive.get(missingContract)).toMatchObject({ code: "DELEGATION_NOT_FOUND" });
    expect(inactive.get(expiredContract)).toMatchObject({ code: "DELEGATION_EXPIRED" });
    expect(inactive.has(activeContract)).toBe(false);
    expect(inactive.has(futureContract)).toBe(false);
    expect(multicall).toHaveBeenCalledOnce();
    const readContracts = vi
      .mocked(multicall)
      .mock.calls[0]![0].calls.map((call) => (call.args as readonly Address[])[2]);
    expect(readContracts).toHaveLength(5);
    expect(readContracts.filter((contract) => contract === WILDCARD_CONTRACT)).toHaveLength(1);
    expect(provider.readContract).not.toHaveBeenCalled();
    expect(provider.getBlockTimestamp).toHaveBeenCalledOnce();
  });

  test("finds no inactive delegation when the wildcard delegation is active", async ({
    delegationService,
    provider,
    delegatorAddress,
    delegateAddress,
  }) => {
    const missingContract = getAddress("0x2222222222222222222222222222222222222222") as Address;
    const expiredContract = getAddress("0x4444444444444444444444444444444444444444") as Address;
    mockExpiryReads(
      provider,
      new Map<Address, bigint>([
        [missingContract, 0n],
        [expiredContract, 10n],
        [WILDCARD_CONTRACT, MAX_UINT64],
      ]),
    );
    vi.mocked(provider.getBlockTimestamp).mockResolvedValue(20n);

    const inactive = await delegationService.findInactiveDelegations(
      [missingContract, expiredContract],
      delegatorAddress,
      delegateAddress,
    );

    expect(inactive.size).toBe(0);
  });

  test("findInactiveDelegations reads no block timestamp when no expiry is finite", async ({
    delegationService,
    provider,
    delegatorAddress,
    delegateAddress,
  }) => {
    const missingContract = getAddress("0x2222222222222222222222222222222222222222") as Address;
    mockExpiryReads(
      provider,
      new Map<Address, bigint>([
        [CONTRACT, MAX_UINT64],
        [missingContract, 0n],
        [WILDCARD_CONTRACT, 0n],
      ]),
    );

    const inactive = await delegationService.findInactiveDelegations(
      [CONTRACT, missingContract],
      delegatorAddress,
      delegateAddress,
    );

    expect([...inactive.keys()]).toEqual([missingContract]);
    expect(provider.getBlockTimestamp).not.toHaveBeenCalled();
  });

  test("findInactiveDelegations rejects with the error of a failed read", async ({
    delegationService,
    provider,
    delegatorAddress,
    delegateAddress,
  }) => {
    const failure = Object.assign(new Error("limit exceeded"), { code: -32005 });
    provider.multicall = vi.fn().mockRejectedValue(failure);

    await expect(
      delegationService.findInactiveDelegations(
        [CONTRACT, getAddress("0x2222222222222222222222222222222222222222")],
        delegatorAddress,
        delegateAddress,
      ),
    ).rejects.toBe(failure);
    expect(provider.multicall).toHaveBeenCalledOnce();
    expect(provider.readContract).not.toHaveBeenCalled();
  });

  test("findInactiveDelegations reads nothing for no contracts", async ({
    delegationService,
    provider,
    delegatorAddress,
    delegateAddress,
  }) => {
    provider.multicall = vi.fn();

    const inactive = await delegationService.findInactiveDelegations(
      [],
      delegatorAddress,
      delegateAddress,
    );

    expect(inactive.size).toBe(0);
    expect(provider.multicall).not.toHaveBeenCalled();
    expect(provider.readContract).not.toHaveBeenCalled();
    expect(provider.getBlockTimestamp).not.toHaveBeenCalled();
  });

  test("delegateDecryption validates input before writing to ACL", async ({
    delegationService,
    signer,
    userAddress,
  }) => {
    await expect(
      delegationService.delegateDecryption(signer, {
        contractAddress: CONTRACT,
        delegator: { address: userAddress, chainId: 31337 },
        delegateAddress: userAddress,
      }),
    ).rejects.toMatchObject({ code: "DELEGATION_SELF_NOT_ALLOWED" });
    expect(signer.writeContract).not.toHaveBeenCalled();
  });

  test("delegateDecryption rejects the wildcard address as delegateAddress", async ({
    delegationService,
    signer,
    userAddress,
  }) => {
    await expect(
      delegationService.delegateDecryption(signer, {
        contractAddress: CONTRACT,
        delegator: { address: userAddress, chainId: 31337 },
        delegateAddress: WILDCARD_CONTRACT,
      }),
    ).rejects.toMatchObject({ code: "DELEGATION_DELEGATE_CANNOT_BE_WILDCARD" });
    expect(signer.writeContract).not.toHaveBeenCalled();
  });

  test("delegateDecryption submits ACL transaction when the requested expiry changes", async ({
    delegationService,
    provider,
    signer,
    userAddress,
    delegateAddress,
  }) => {
    const expirationDate = new Date("2030-01-01T00:00:00Z");
    vi.mocked(provider.readContract).mockResolvedValue(0n);

    const result = await delegationService.delegateDecryption(signer, {
      contractAddress: CONTRACT,
      delegator: { address: userAddress, chainId: 31337 },
      delegateAddress,
      expirationDate,
    });

    expect(result).toEqual({ txHash: "0xtxhash", receipt: { logs: [] } });
    expect(signer.writeContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: "delegateForUserDecryption",
        args: [delegateAddress, CONTRACT, BigInt(Math.floor(expirationDate.getTime() / 1000))],
      }),
    );
  });

  test("delegateDecryption does not send once the wallet is on another account", async ({
    delegationService,
    provider,
    signer,
    delegateAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(0n);

    await expect(
      delegationService.delegateDecryption(signer, {
        contractAddress: CONTRACT,
        delegator: { address: OTHER_ACCOUNT, chainId: 31337 },
        delegateAddress,
      }),
    ).rejects.toBeInstanceOf(WalletAccountChangedError);
    expect(signer.writeContract).not.toHaveBeenCalled();
  });

  test("delegateDecryption emits submitted event after broadcast before receipt wait", async ({
    createDelegationService,
    provider,
    signer,
    userAddress,
    delegateAddress,
    events,
  }) => {
    const emitEvent = vi.fn();
    const service = createDelegationService({ emitEvent });
    vi.mocked(provider.readContract).mockResolvedValue(0n);
    vi.mocked(provider.waitForTransactionReceipt).mockRejectedValue(new Error("receipt timeout"));

    await expect(
      service.delegateDecryption(signer, {
        contractAddress: CONTRACT,
        delegator: { address: userAddress, chainId: 31337 },
        delegateAddress,
      }),
    ).rejects.toMatchObject({ code: "TRANSACTION_OUTCOME_UNKNOWN", txHash: "0xtxhash" });

    expect(emitEvent).toHaveBeenCalledWith(
      { type: events.DelegationSubmitted, txHash: "0xtxhash" },
      CONTRACT,
    );
  });

  test("delegateDecryption accepts the wildcard address as contractAddress", async ({
    delegationService,
    provider,
    signer,
    userAddress,
    delegateAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(0n);

    const result = await delegationService.delegateDecryption(signer, {
      contractAddress: WILDCARD_CONTRACT,
      delegator: { address: userAddress, chainId: 31337 },
      delegateAddress,
    });

    expect(result).toEqual({ txHash: "0xtxhash", receipt: { logs: [] } });
    expect(signer.writeContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: "delegateForUserDecryption",
        args: [delegateAddress, getAddress(WILDCARD_CONTRACT), MAX_UINT64],
      }),
    );
  });

  test("delegateDecryption warns but still submits when the delegate already holds an active wildcard grant", async ({
    createDelegationService,
    provider,
    signer,
    userAddress,
    delegateAddress,
  }) => {
    const warn = vi.fn();
    const service = createDelegationService({
      logger: new LoggerService({ info: vi.fn(), debug: vi.fn(), warn, error: vi.fn() }),
    });
    // Target-contract row is empty (no prior delegation); the wildcard row is permanent.
    vi.mocked(provider.readContract).mockImplementation(async (config: unknown) => {
      const args = (config as { args: readonly unknown[] }).args;
      return args[2] === getAddress(WILDCARD_CONTRACT) ? MAX_UINT64 : 0n;
    });

    const result = await service.delegateDecryption(signer, {
      contractAddress: CONTRACT,
      delegator: { address: userAddress, chainId: 31337 },
      delegateAddress,
    });

    expect(result).toEqual({ txHash: "0xtxhash", receipt: { logs: [] } });
    expect(signer.writeContract).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("already holds an active wildcard"),
      undefined,
    );
  });

  test("revokeDelegation rejects missing delegations before writing", async ({
    delegationService,
    provider,
    signer,
    userAddress,
    delegateAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(0n);

    await expect(
      delegationService.revokeDelegation(signer, {
        contractAddress: CONTRACT,
        delegator: { address: userAddress, chainId: 31337 },
        delegateAddress,
      }),
    ).rejects.toMatchObject({ code: "DELEGATION_NOT_FOUND" });
    expect(signer.writeContract).not.toHaveBeenCalled();
  });

  test("revokeDelegation emits submitted event after broadcast before receipt wait", async ({
    createDelegationService,
    provider,
    signer,
    userAddress,
    delegateAddress,
    events,
  }) => {
    const emitEvent = vi.fn();
    const service = createDelegationService({ emitEvent });
    vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
    vi.mocked(provider.waitForTransactionReceipt).mockRejectedValue(new Error("receipt timeout"));

    await expect(
      service.revokeDelegation(signer, {
        contractAddress: CONTRACT,
        delegator: { address: userAddress, chainId: 31337 },
        delegateAddress,
      }),
    ).rejects.toMatchObject({ code: "TRANSACTION_OUTCOME_UNKNOWN", txHash: "0xtxhash" });

    expect(emitEvent).toHaveBeenCalledWith(
      { type: events.RevokeDelegationSubmitted, txHash: "0xtxhash" },
      CONTRACT,
    );
  });

  test("transaction failures are mapped to SDK errors", async ({
    delegationService,
    provider,
    signer,
    userAddress,
    delegateAddress,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
    const rootCause = new Error("AlreadyDelegatedOrRevokedInSameBlock");
    vi.mocked(signer.writeContract).mockRejectedValue(rootCause);

    const thrown = await delegationService
      .revokeDelegation(signer, {
        contractAddress: CONTRACT,
        delegator: { address: userAddress, chainId: 31337 },
        delegateAddress,
      })
      .catch((error: Error) => error);

    expect(thrown).toBeInstanceOf(DelegationCooldownError);
    expect(thrown).toMatchObject({ code: "DELEGATION_COOLDOWN" });
    expect((thrown as Error).cause).toBeInstanceOf(TransactionRevertedError);
    expect(((thrown as Error).cause as Error).cause).toBe(rootCause);
  });

  describe("invalidateDecryptionSignaturesBefore", () => {
    test("defaults to timestamp 0, letting the ACL resolve the cutoff on-chain", async ({
      chain,
      delegationService,
      signer,
      userAddress,
    }) => {
      const result = await delegationService.invalidateDecryptionSignaturesBefore(signer, {
        address: userAddress,
        chainId: 31337,
      });

      expect(result).toEqual({ txHash: "0xtxhash", receipt: { logs: [] } });
      expect(signer.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({
          address: chain.aclContractAddress,
          functionName: "invalidateDecryptionSignaturesBefore",
          args: [0n],
        }),
      );
    });

    test("converts an explicit timestamp to unix seconds", async ({
      delegationService,
      signer,
      userAddress,
    }) => {
      const timestamp = new Date("2026-01-01T00:00:00Z");

      await delegationService.invalidateDecryptionSignaturesBefore(
        signer,
        { address: userAddress, chainId: 31337 },
        timestamp,
      );

      expect(signer.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({
          functionName: "invalidateDecryptionSignaturesBefore",
          args: [BigInt(Math.floor(timestamp.getTime() / 1000))],
        }),
      );
    });

    test("emits the submitted event without a contract address (the write is account-wide)", async ({
      createDelegationService,
      signer,
      userAddress,
    }) => {
      const emitEvent = vi.fn();
      const service = createDelegationService({ emitEvent });

      await service.invalidateDecryptionSignaturesBefore(signer, {
        address: userAddress,
        chainId: 31337,
      });

      expect(emitEvent).toHaveBeenCalledWith(
        expect.objectContaining({ txHash: "0xtxhash" }),
        undefined,
      );
    });

    test("maps a non-increasing cutoff to InvalidationTimestampTooLowError", async ({
      delegationService,
      signer,
      userAddress,
    }) => {
      const rootCause = new Error("execution reverted: InvalidationTimestampTooLow()");
      vi.mocked(signer.writeContract).mockRejectedValue(rootCause);

      const thrown = await delegationService
        .invalidateDecryptionSignaturesBefore(signer, { address: userAddress, chainId: 31337 })
        .catch((error: Error) => error);

      expect(thrown).toBeInstanceOf(InvalidationTimestampTooLowError);
      expect(thrown).toMatchObject({ code: "INVALIDATION_TIMESTAMP_TOO_LOW" });
      expect((thrown as Error).cause).toBeInstanceOf(TransactionRevertedError);
    });

    test("maps a future cutoff to InvalidationTimestampInFutureError", async ({
      delegationService,
      signer,
      userAddress,
    }) => {
      vi.mocked(signer.writeContract).mockRejectedValue(
        new Error("execution reverted: InvalidationTimestampInTheFuture()"),
      );

      const thrown = await delegationService
        .invalidateDecryptionSignaturesBefore(signer, { address: userAddress, chainId: 31337 })
        .catch((error: Error) => error);

      expect(thrown).toBeInstanceOf(InvalidationTimestampInFutureError);
      expect(thrown).toMatchObject({ code: "INVALIDATION_TIMESTAMP_IN_FUTURE" });
    });

    test("an unrecognized revert still surfaces as TransactionRevertedError", async ({
      delegationService,
      signer,
      userAddress,
    }) => {
      vi.mocked(signer.writeContract).mockRejectedValue(
        new Error("execution reverted: Whatever()"),
      );

      await expect(
        delegationService.invalidateDecryptionSignaturesBefore(signer, {
          address: userAddress,
          chainId: 31337,
        }),
      ).rejects.toBeInstanceOf(TransactionRevertedError);
    });
  });
});
