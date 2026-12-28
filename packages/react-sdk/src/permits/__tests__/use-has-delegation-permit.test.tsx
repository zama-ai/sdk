import { useQuery } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react";
import type { Address, GenericSigner } from "@zama-fhe/sdk";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { vi } from "vitest";
import { describe, expect, test } from "../../test-fixtures";

import { useHasDelegationPermit } from "../use-has-delegation-permit";

const CONTRACT_A = "0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa" as Address;
const DELEGATOR = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as Address;
const SIGNER_ADDRESS = "0x1111111111111111111111111111111111111111" as Address;
const CHAIN_ID = 31337;

vi.mock(import("@tanstack/react-query"), async () => {
  // oxlint-disable-next-line typescript/consistent-type-imports
  type ReactQuery = typeof import("@tanstack/react-query");
  const actual = await vi.importActual<ReactQuery>("@tanstack/react-query"); // oxlint-disable-line typescript-eslint/consistent-type-imports
  return { ...actual, useQuery: vi.fn() };
});

function makeSigner(): GenericSigner {
  const walletAccount = { address: SIGNER_ADDRESS, chainId: CHAIN_ID };
  return {
    walletAccount: {
      getSnapshot: vi.fn().mockReturnValue(walletAccount),
      subscribe: vi.fn((listener) => {
        listener({ previous: undefined, next: walletAccount });
        return () => {};
      }),
    },
    requireWalletAccount: vi.fn().mockReturnValue(walletAccount),
    signTypedData: vi.fn(),
    writeContract: vi.fn(),
  } as unknown as GenericSigner;
}

describe("useHasDelegationPermit", () => {
  test("keys the query by the delegator and the contracts", async ({ renderWithProviders }) => {
    vi.mocked(useQuery).mockReturnValue({ data: true } as never);
    const signer = makeSigner();

    renderWithProviders(
      () =>
        useHasDelegationPermit({ contractAddresses: [CONTRACT_A], delegatorAddress: DELEGATOR }),
      { signer },
    );

    await waitFor(() => {
      expect(vi.mocked(useQuery)).toHaveBeenCalledWith(
        expect.objectContaining({
          queryKey: zamaQueryKeys.hasPermit.delegationScope(
            [CONTRACT_A],
            DELEGATOR,
            signer.walletAccount.getSnapshot(),
          ),
          enabled: true,
        }),
      );
    });
  });

  test("is disabled when options.enabled is false", async ({ renderWithProviders }) => {
    vi.mocked(useQuery).mockReturnValue({ data: undefined } as never);
    const signer = makeSigner();

    renderWithProviders(
      () =>
        useHasDelegationPermit(
          { contractAddresses: [CONTRACT_A], delegatorAddress: DELEGATOR },
          { enabled: false },
        ),
      { signer },
    );

    await waitFor(() => {
      expect(vi.mocked(useQuery)).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
    });
  });
});
