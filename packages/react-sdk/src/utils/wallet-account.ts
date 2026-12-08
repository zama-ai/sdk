"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { WalletAccount, ZamaSDK } from "@zama-fhe/sdk";
import { useZamaSDK } from "../provider";

export function useWalletAccount(sdk: ZamaSDK): WalletAccount | undefined {
  return useSyncExternalStore(
    (listener) => sdk.onWalletAccountChange(listener),
    () => sdk.signer?.walletAccount.getSnapshot(),
    () => undefined,
  );
}

export function useResetOnWalletAccountChange(reset: () => void): void {
  const sdk = useZamaSDK();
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
