import { describe, expect, test, vi } from "../../test-fixtures";
import { VaultClient } from "../../vaults/client";
import type { Batch, PreparedJoin } from "../../vaults/types";
import { createStakingClient } from "../client";
import { defineStakingPool, defineStakingPoolGroup } from "../config";

const STAKE = "0xAaaAaAAaAaAAaAaAAaaAaaAaAaAAaAaAaAAAAaaA";
const UNSTAKE = "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB";
const TOKEN = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC";
const ACCOUNT = "0x6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a";
const NOW = 1_000n;

const ALPHA = defineStakingPool({
  id: "alpha",
  chainId: 1,
  batchers: { stake: STAKE, unstake: [UNSTAKE] },
});
const BETA = defineStakingPool({
  id: "beta",
  chainId: 1,
  batchers: { stake: UNSTAKE, unstake: STAKE },
});
const GAMMA = defineStakingPool({
  id: "gamma",
  chainId: 1,
  batchers: { stake: TOKEN, unstake: STAKE },
});
const POOLS = defineStakingPoolGroup({ id: "pools", pools: [ALPHA, BETA, GAMMA] });

const ALPHA_VAULT = { id: "alpha", chainId: 1, batchers: { deposit: STAKE, redeem: [UNSTAKE] } };
const BETA_VAULT = { id: "beta", chainId: 1, batchers: { deposit: UNSTAKE, redeem: STAKE } };
const GAMMA_VAULT = { id: "gamma", chainId: 1, batchers: { deposit: TOKEN, redeem: STAKE } };

const REF = { chainId: 1, batcher: STAKE, batchId: 4n } as const;
const BASE = {
  ...REF,
  createdAt: 900n,
  dispatchableAt: 950n,
  paused: false,
  deposit: null,
  actions: [],
  observedAt: NOW,
  nextChangeAt: null,
} as const;
const TIMES = { dispatchedAt: 960n, cancelsAt: 1_500n };

describe("joins", () => {
  test.for([
    ["stake", "deposit"],
    ["unstake", "redeem"],
  ] as const)("%s joins the pool's own batchers", async ([direction, join], { sdk }) => {
    const send = vi
      .spyOn(VaultClient.prototype, join)
      .mockResolvedValue({ batches: [{ ...REF, vaultId: "alpha" }], txHashes: ["0x01"] });
    const options = { skipBalanceCheck: true };
    expect(await createStakingClient(sdk)[direction](ALPHA, { amount: 5n }, options)).toEqual({
      batches: [{ ...REF, poolId: "alpha" }],
      txHashes: ["0x01"],
    });
    expect(send).toHaveBeenCalledWith(ALPHA_VAULT, { amount: 5n }, options);
  });

  test("a group stake names the chosen pool and joins every pool", async ({ sdk }) => {
    const send = vi
      .spyOn(VaultClient.prototype, "deposit")
      .mockResolvedValue({ batches: [], txHashes: [] });
    await createStakingClient(sdk).stake(POOLS, { poolId: "beta", amount: 5n });
    expect(send).toHaveBeenCalledWith(
      { id: "pools", vaults: [ALPHA_VAULT, BETA_VAULT, GAMMA_VAULT] },
      { vaultId: "beta", amount: 5n },
      undefined,
    );
  });

  test("a prepared unstake names pools in every leg and call", async ({ sdk }) => {
    const call = { to: TOKEN, data: "0x", value: 0n } as const;
    const leg = { batcher: UNSTAKE, token: TOKEN, amount: 5n } as const;
    const prepared: PreparedJoin = {
      direction: "redeem",
      chainId: 1,
      groupId: "pools",
      vaultId: "alpha",
      account: ACCOUNT,
      amount: 5n,
      route: "router",
      legs: [
        { ...leg, vaultId: "alpha" },
        { ...leg, batcher: STAKE, amount: 0n, vaultId: "beta" },
      ],
      calls: [
        { ...call, kind: "operatorApproval", vaultId: "alpha", operator: STAKE, until: 9n },
        { ...call, kind: "join", leg: { ...leg, vaultId: "alpha" } },
      ],
    };
    const build = vi.spyOn(VaultClient.prototype, "prepareRedeem").mockResolvedValue(prepared);
    const options = { route: "router", skipBalanceCheck: true } as const;
    expect(
      await createStakingClient(sdk).prepareUnstake(
        POOLS,
        { poolId: "alpha", account: ACCOUNT, amount: 5n },
        options,
      ),
    ).toEqual({
      direction: "unstake",
      chainId: 1,
      groupId: "pools",
      poolId: "alpha",
      account: ACCOUNT,
      amount: 5n,
      route: "router",
      legs: [
        { ...leg, poolId: "alpha" },
        { ...leg, batcher: STAKE, amount: 0n, poolId: "beta" },
      ],
      calls: [
        { ...call, kind: "operatorApproval", poolId: "alpha", operator: STAKE, until: 9n },
        { ...call, kind: "join", leg: { ...leg, poolId: "alpha" } },
      ],
    });
    expect(build).toHaveBeenCalledWith(
      { id: "pools", vaults: [ALPHA_VAULT, BETA_VAULT, GAMMA_VAULT] },
      { vaultId: "alpha", account: ACCOUNT, amount: 5n },
      options,
    );
  });

  test("a prepared stake into one pool builds a deposit for the account", async ({ sdk }) => {
    const leg = { vaultId: "alpha", batcher: STAKE, token: TOKEN, amount: 5n } as const;
    const build = vi
      .spyOn(VaultClient.prototype, "prepareDeposit")
      .mockResolvedValue({
        direction: "deposit",
        chainId: 1,
        groupId: undefined,
        vaultId: "alpha",
        account: ACCOUNT,
        amount: 5n,
        route: "direct",
        legs: [leg],
        calls: [{ kind: "join", to: TOKEN, data: "0x", value: 0n, leg }],
      });
    const input = { account: ACCOUNT, amount: 5n } as const;
    const options = { skipBalanceCheck: true };
    const prepared = await createStakingClient(sdk).prepareStake(ALPHA, input, options);
    expect(prepared).toMatchObject({ direction: "stake", poolId: "alpha" });
    expect(build).toHaveBeenCalledWith(ALPHA_VAULT, input, options);
  });
});

describe("readBatch", () => {
  const exchangeRate = { rate: 2n, decimals: 0 };
  test.for<[string, Batch, object]>([
    ["queued", { ...BASE, state: "pending" }, { status: "queued" }],
    [
      "processing, with the time a late settlement cancels it",
      { ...BASE, ...TIMES, state: "dispatched", phase: "processing", asyncRequest: null },
      { status: "processing", dispatchedAt: 960n, cancelsAt: 1_500n },
    ],
    [
      "cooldown, before the release",
      {
        ...BASE,
        ...TIMES,
        state: "dispatched",
        phase: "cooldown",
        asyncRequest: { releasesAt: NOW + 1n },
      },
      { status: "cooldown", dispatchedAt: 960n, releasesAt: NOW + 1n },
    ],
    [
      "processing, once released",
      {
        ...BASE,
        ...TIMES,
        state: "dispatched",
        phase: "processing",
        asyncRequest: { releasesAt: NOW },
      },
      { status: "processing", dispatchedAt: 960n, cancelsAt: null },
    ],
    [
      "processing, without a release time",
      {
        ...BASE,
        ...TIMES,
        state: "dispatched",
        phase: "processing",
        asyncRequest: { releasesAt: null },
      },
      { status: "processing", dispatchedAt: 960n, cancelsAt: null },
    ],
    [
      "ready",
      { ...BASE, ...TIMES, state: "finalized", exchangeRate },
      { status: "ready", dispatchedAt: 960n, exchangeRate },
    ],
    [
      "canceled",
      { ...BASE, ...TIMES, state: "canceled" },
      { status: "canceled", dispatchedAt: 960n },
    ],
  ])("%s", async ([, batch, expected], { sdk }) => {
    const read = vi.spyOn(VaultClient.prototype, "readBatch").mockResolvedValue(batch);
    // Strict: neither the vault's `state` and `phase` nor a deadline that does not apply may leak through.
    expect(await createStakingClient(sdk).readBatch(REF, ACCOUNT)).toStrictEqual({
      ...BASE,
      ...expected,
    });
    expect(read).toHaveBeenCalledWith(REF, ACCOUNT);
  });
});

test("readOpenBatches reads the unstake batchers and names each pool", async ({ sdk }) => {
  const open = { ...REF, dispatchableAt: 1_100n, paused: false, observedAt: NOW };
  const read = vi
    .spyOn(VaultClient.prototype, "readOpenBatches")
    .mockResolvedValue([{ ...open, vaultId: "alpha" }]);
  expect(await createStakingClient(sdk).readOpenBatches(ALPHA, "unstake")).toEqual([
    { ...open, poolId: "alpha" },
  ]);
  expect(read).toHaveBeenCalledWith(ALPHA_VAULT, "redeem");
});
