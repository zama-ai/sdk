import { describe, expect, test, vi } from "../../test-fixtures";

import type { Address } from "viem";
import { WILDCARD_PERMIT } from "../../credentials/utils";
import { grantPermitMutationOptions } from "../grant-permit";
import { hasDelegationPermitQueryOptions } from "../has-delegation-permit";
import { hasPermitQueryOptions } from "../has-permit";
import { zamaQueryKeys } from "../query-keys";
import { revokePermitsMutationOptions } from "../revoke-permits";

describe("grantPermitMutationOptions", () => {
  test("calls sdk.permits.grantPermit with provided addresses", async ({ sdk }) => {
    const allowSpy = vi.spyOn(sdk.permits, "grantPermit").mockResolvedValue();

    const options = grantPermitMutationOptions(sdk);
    expect(options.mutationKey).toEqual(["zama.grantPermit"]);

    const addresses = [
      "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a",
      "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B",
    ] as Address[];
    await options.mutationFn(addresses);

    expect(allowSpy).toHaveBeenCalledWith(addresses);
  });
});

describe("revokePermitsMutationOptions", () => {
  test("calls sdk.permits.revokePermits with no arguments", async ({ sdk }) => {
    const revokeSpy = vi.spyOn(sdk.permits, "revokePermits").mockResolvedValue(undefined);

    const options = revokePermitsMutationOptions(sdk);
    expect(options.mutationKey).toEqual(["zama.revokePermits"]);

    await options.mutationFn(undefined as void);

    expect(revokeSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith();
  });
});

describe("hasPermitQueryOptions", () => {
  test("is disabled when the contract list is empty", ({ sdk }) => {
    const options = hasPermitQueryOptions(sdk, { contractAddresses: [] });

    expect(options.enabled).toBe(false);
  });

  test("is disabled when signer is absent", ({ createSDK }) => {
    const sdk = createSDK({ signer: undefined });
    const options = hasPermitQueryOptions(sdk, {
      contractAddresses: ["0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B"],
    });

    expect(options.enabled).toBe(false);
    expect(options.queryKey).toEqual([
      "zama.hasPermit",
      { contractAddresses: ["0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B"] },
    ]);
  });

  test("manual fetch without signer returns false (pure store lookup)", async ({ createSDK }) => {
    const sdk = createSDK({ signer: undefined });

    const options = hasPermitQueryOptions(sdk, {
      contractAddresses: ["0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B"],
    });

    const result = await options.queryFn({ queryKey: options.queryKey } as Parameters<
      typeof options.queryFn
    >[0]);
    expect(result).toBe(false);
  });

  test("contract addresses and wallet account scope the query key", ({ sdk, signer }) => {
    const walletAccount = signer.walletAccount.getSnapshot();

    const optionsA = hasPermitQueryOptions(
      sdk,
      { contractAddresses: ["0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B"] },
      { walletAccount },
    );
    const optionsB = hasPermitQueryOptions(
      sdk,
      { contractAddresses: ["0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a"] },
      { walletAccount },
    );

    expect(optionsA.enabled).toBe(true);
    expect(optionsA.queryKey).not.toEqual(optionsB.queryKey);
    expect(optionsA.queryKey[1]).toEqual({
      walletAddress: walletAccount!.address,
      walletChainId: walletAccount!.chainId,
      contractAddresses: ["0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B"],
    });
  });

  test("WILDCARD_PERMIT is enabled, keyed apart from an empty list, and passed to hasPermit", async ({
    sdk,
    signer,
  }) => {
    const walletAccount = signer.walletAccount.getSnapshot();
    const hasPermitSpy = vi.spyOn(sdk.permits, "hasPermit").mockResolvedValue(true);

    const wildcard = hasPermitQueryOptions(
      sdk,
      { contractAddresses: WILDCARD_PERMIT },
      { walletAccount },
    );
    const empty = hasPermitQueryOptions(sdk, { contractAddresses: [] }, { walletAccount });

    expect(wildcard.enabled).toBe(true);
    expect(wildcard.queryKey).not.toEqual(empty.queryKey);
    await wildcard.queryFn({ queryKey: wildcard.queryKey } as Parameters<
      typeof wildcard.queryFn
    >[0]);
    expect(hasPermitSpy).toHaveBeenCalledWith(WILDCARD_PERMIT);
  });
});

describe("hasDelegationPermitQueryOptions", () => {
  const CONTRACT = "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B" as Address;
  const DELEGATOR = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as Address;

  test("is disabled without a delegator, without a wallet account, or for an empty list", ({
    sdk,
    signer,
  }) => {
    const walletAccount = signer.walletAccount.getSnapshot();

    expect(
      hasDelegationPermitQueryOptions(sdk, { contractAddresses: [CONTRACT] }, { walletAccount })
        .enabled,
    ).toBe(false);
    expect(
      hasDelegationPermitQueryOptions(sdk, {
        contractAddresses: [CONTRACT],
        delegatorAddress: DELEGATOR,
      }).enabled,
    ).toBe(false);
    expect(
      hasDelegationPermitQueryOptions(
        sdk,
        { contractAddresses: [], delegatorAddress: DELEGATOR },
        { walletAccount },
      ).enabled,
    ).toBe(false);
  });

  test("is enabled for a contract list and for WILDCARD_PERMIT", ({ sdk, signer }) => {
    const walletAccount = signer.walletAccount.getSnapshot();

    const cases: (Address[] | typeof WILDCARD_PERMIT)[] = [[CONTRACT], WILDCARD_PERMIT];
    for (const contractAddresses of cases) {
      const options = hasDelegationPermitQueryOptions(
        sdk,
        { contractAddresses, delegatorAddress: DELEGATOR },
        { walletAccount },
      );
      expect(options.enabled).toBe(true);
    }
  });

  test("its key is under zama.hasPermit and never equals the direct scope key", ({
    sdk,
    signer,
  }) => {
    const walletAccount = signer.walletAccount.getSnapshot();
    const scopeKey = zamaQueryKeys.hasPermit.scope([CONTRACT], walletAccount);

    const withDelegator = hasDelegationPermitQueryOptions(
      sdk,
      { contractAddresses: [CONTRACT], delegatorAddress: DELEGATOR },
      { walletAccount },
    );
    const withoutDelegator = hasDelegationPermitQueryOptions(
      sdk,
      { contractAddresses: [CONTRACT] },
      { walletAccount },
    );

    expect(withDelegator.queryKey[0]).toBe(zamaQueryKeys.hasPermit.all[0]);
    expect(withDelegator.queryKey).not.toEqual(scopeKey);
    expect(withoutDelegator.queryKey).not.toEqual(scopeKey);
  });

  test("calls sdk.permits.hasDelegationPermit with the delegator and contracts", async ({
    sdk,
    signer,
  }) => {
    const walletAccount = signer.walletAccount.getSnapshot();
    const spy = vi.spyOn(sdk.permits, "hasDelegationPermit").mockResolvedValue(true);
    const options = hasDelegationPermitQueryOptions(
      sdk,
      { contractAddresses: [CONTRACT], delegatorAddress: DELEGATOR },
      { walletAccount },
    );

    await options.queryFn({ queryKey: options.queryKey } as Parameters<typeof options.queryFn>[0]);

    expect(spy).toHaveBeenCalledWith(DELEGATOR, [CONTRACT]);
  });
});
