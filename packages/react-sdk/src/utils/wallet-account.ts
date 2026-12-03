"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { WalletAccount, ZamaSDK } from "@zama-fhe/sdk";

export function useWalletAccount(sdk: ZamaSDK): WalletAccount | undefined {
  return useSyncExternalStore(
    (listener) => sdk.onWalletAccountChange(listener),
    () => sdk.signer?.walletAccount.getSnapshot(),
    () => undefined,
  );
}

export function useResetOnWalletAccountChange(sdk: ZamaSDK, reset: () => void): void {
  useEffect(
    () =>
      sdk.onWalletAccountChange(({ previous }) => {
        if (previous) {
          reset();
        }
      }),
    [sdk, reset],
  );
}
