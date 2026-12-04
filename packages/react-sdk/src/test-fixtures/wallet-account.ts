import { act } from "@testing-library/react";
import { vi } from "vitest";
import type { SDKTestFixtures } from "../../../sdk/src/test-fixtures";
import type { ReactAddressFixtures } from "./addresses";
import type { FixturesOf } from "./types";

export interface WalletAccountFixtures {
  /** Switches the signer's wallet account to the recipient on the same chain. */
  switchWalletAccount: () => void;
}

export const walletAccountFixtures: FixturesOf<
  WalletAccountFixtures,
  SDKTestFixtures & ReactAddressFixtures
> = {
  switchWalletAccount: async ({ signer, recipientAddress }, use) => {
    await use(() => {
      const previous = signer.walletAccount.getSnapshot()!;
      const next = { ...previous, address: recipientAddress };
      vi.mocked(signer.walletAccount.getSnapshot).mockReturnValue(next);
      act(() => {
        for (const [listener] of vi.mocked(signer.walletAccount.subscribe).mock.calls) {
          listener({ previous, next });
        }
      });
    });
  },
};
