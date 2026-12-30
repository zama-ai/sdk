import { QueryClient } from "@tanstack/react-query";
import type { Address } from "@zama-fhe/sdk";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { describe, expect, test, vi } from "../../test-fixtures";
import {
  applyOptimisticBalanceDelta,
  optimisticBalanceCallbacks,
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

// ---------------------------------------------------------------------------
// optimisticBalanceCallbacks — try/finally resilience
// ---------------------------------------------------------------------------

describe("optimisticBalanceCallbacks", () => {
  test("onError calls caller onError even when rollback throws", async () => {
    const qc = new QueryClient();
    qc.setQueryData(
      zamaQueryKeys.confidentialBalance.owner(tokenAddress, userAddress, WALLET_ACCOUNT),
      1000n,
    );

    const callerOnError = vi.fn();
    const callbacks = optimisticBalanceCallbacks<{ amount: bigint }, unknown>({
      optimistic: true,
      mode: "add",
      invalidate: vi.fn(),
      tokenAddress: tokenAddress,
      queryClient: qc,
      options: { onError: callerOnError },
    });

    const callerContext = { requestId: "test" };
    const fakeError = new Error("tx failed");
    const fakeContext = { client: qc } as Parameters<NonNullable<typeof callbacks.onError>>[3];

    await callbacks.onMutate!({ amount: 100n }, fakeContext);
    // Sabotage setQueryData to simulate a rollback failure
    vi.spyOn(qc, "setQueryData").mockImplementation(() => {
      throw new Error("rollback boom");
    });

    // The rollback will throw, but onError should still be called via try/finally
    expect(() =>
      callbacks.onError!(fakeError, { amount: 100n }, callerContext, fakeContext),
    ).toThrow("rollback boom");
    expect(callerOnError).toHaveBeenCalledOnce();
    expect(callerOnError).toHaveBeenCalledWith(
      fakeError,
      { amount: 100n },
      callerContext,
      fakeContext,
    );
  });

  test("onMutate applies optimistic delta and calls caller onMutate", async () => {
    const qc = new QueryClient();
    const balanceKey = zamaQueryKeys.confidentialBalance.owner(
      tokenAddress,
      userAddress,
      WALLET_ACCOUNT,
    );
    qc.setQueryData(balanceKey, 1000n);

    const callerOnMutate = vi.fn().mockReturnValue({ requestId: "abc" });
    const callbacks = optimisticBalanceCallbacks<{ amount: bigint }, unknown>({
      optimistic: true,
      mode: "add",
      invalidate: vi.fn(),
      tokenAddress: tokenAddress,
      queryClient: qc,
      options: { onMutate: callerOnMutate },
    });

    const result = await callbacks.onMutate!({ amount: 200n }, { client: qc, meta: undefined });

    expect(qc.getQueryData(balanceKey)).toBe(1200n);
    expect(callerOnMutate).toHaveBeenCalledOnce();
    expect(result).toEqual({ requestId: "abc" });
  });

  test("onMutate passes through when optimistic is false", () => {
    const qc = new QueryClient();
    const callerOnMutate = vi.fn().mockReturnValue({ requestId: "abc" });
    const callbacks = optimisticBalanceCallbacks<{ amount: bigint }, unknown>({
      optimistic: false,
      mode: "add",
      invalidate: vi.fn(),
      tokenAddress: tokenAddress,
      queryClient: qc,
      options: { onMutate: callerOnMutate },
    });

    expect(callbacks.onMutate).toBe(callerOnMutate);
  });

  test("onError does not rollback when optimistic is false", () => {
    const qc = new QueryClient();
    const setQueryDataSpy = vi.spyOn(qc, "setQueryData");
    const callerOnError = vi.fn();

    const callbacks = optimisticBalanceCallbacks<{ amount: bigint }, unknown>({
      optimistic: false,
      mode: "add",
      invalidate: vi.fn(),
      tokenAddress: tokenAddress,
      queryClient: qc,
      options: { onError: callerOnError },
    });

    const rawContext = { requestId: "test" };
    const fakeError = new Error("tx failed");
    const fakeContext = { client: qc } as Parameters<NonNullable<typeof callbacks.onError>>[3];

    callbacks.onError!(fakeError, { amount: 100n }, rawContext, fakeContext);

    expect(setQueryDataSpy).not.toHaveBeenCalled();
    expect(callerOnError).toHaveBeenCalledOnce();
    expect(callerOnError).toHaveBeenCalledWith(
      fakeError,
      { amount: 100n },
      rawContext,
      fakeContext,
    );
  });
});
