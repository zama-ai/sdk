import { QueryClient } from "@tanstack/react-query";
import type { Address } from "@zama-fhe/sdk";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { describe, expect, test, vi } from "../../test-fixtures";
import {
  applyOptimisticBalanceDelta,
  rollbackOptimisticBalanceDelta,
  type OptimisticBalanceSnapshot,
} from "../optimistic-balance-update";

const tokenAddress = "0x1111111111111111111111111111111111111111" as Address;
const userAddress = "0x2222222222222222222222222222222222222222" as Address;
const WALLET_ACCOUNT = { address: userAddress, chainId: 31337 };

// ---------------------------------------------------------------------------
// applyOptimisticBalanceDelta
// ---------------------------------------------------------------------------

describe("applyOptimisticBalanceDelta", () => {
  test("adds amount in add mode", async () => {
    const qc = new QueryClient();
    const balanceKey = zamaQueryKeys.confidentialBalance.owner(
      tokenAddress,
      userAddress,
      WALLET_ACCOUNT,
    );
    qc.setQueryData(balanceKey, 1000n);

    const snapshot = await applyOptimisticBalanceDelta({
      queryClient: qc,
      tokenAddress: tokenAddress,
      amount: 250n,
      mode: "add",
    });

    expect(qc.getQueryData(balanceKey)).toBe(1250n);
    expect(snapshot).toEqual([[balanceKey, 1000n]]);
  });

  test("subtracts amount in subtract mode", async () => {
    const qc = new QueryClient();
    const balanceKey = zamaQueryKeys.confidentialBalance.owner(
      tokenAddress,
      userAddress,
      WALLET_ACCOUNT,
    );
    qc.setQueryData(balanceKey, 1000n);

    const snapshot = await applyOptimisticBalanceDelta({
      queryClient: qc,
      tokenAddress: tokenAddress,
      amount: 250n,
      mode: "subtract",
    });

    expect(qc.getQueryData(balanceKey)).toBe(750n);
    expect(snapshot).toEqual([[balanceKey, 1000n]]);
  });

  test("returns empty snapshot when no balance is cached", async () => {
    const qc = new QueryClient();

    const snapshot = await applyOptimisticBalanceDelta({
      queryClient: qc,
      tokenAddress: tokenAddress,
      amount: 250n,
      mode: "add",
    });

    expect(snapshot).toEqual([]);
  });

  test("cancels in-flight queries before applying delta", async () => {
    const qc = new QueryClient();
    const balanceKey = zamaQueryKeys.confidentialBalance.owner(
      tokenAddress,
      userAddress,
      WALLET_ACCOUNT,
    );
    qc.setQueryData(balanceKey, 1000n);
    const cancelSpy = vi.spyOn(qc, "cancelQueries");

    await applyOptimisticBalanceDelta({
      queryClient: qc,
      tokenAddress: tokenAddress,
      amount: 100n,
      mode: "add",
    });

    expect(cancelSpy).toHaveBeenCalledWith({
      queryKey: zamaQueryKeys.confidentialBalance.token(tokenAddress),
    });
  });
});

// ---------------------------------------------------------------------------
// rollbackOptimisticBalanceDelta
// ---------------------------------------------------------------------------

describe("rollbackOptimisticBalanceDelta", () => {
  test("restores snapshot values", () => {
    const qc = new QueryClient();
    const balanceKey = zamaQueryKeys.confidentialBalance.owner(
      tokenAddress,
      userAddress,
      WALLET_ACCOUNT,
    );
    qc.setQueryData(balanceKey, 9999n);

    const snapshot: OptimisticBalanceSnapshot = [[balanceKey, 1000n]];
    rollbackOptimisticBalanceDelta(qc, snapshot);

    expect(qc.getQueryData(balanceKey)).toBe(1000n);
  });
});
