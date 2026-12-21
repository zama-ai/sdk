import { beforeEach, describe, expect, test, vi } from "vitest";
import { hardhat } from "../../chains";
import type { FhevmRuntimeConfig } from "../../relayer/types";
import type { RelayerConfig, ZamaConfigBase } from "../types";

const fhevmRuntime = vi.hoisted(() => ({
  configured: false,
  setFhevmRuntimeConfig: vi.fn((_config: FhevmRuntimeConfig) => {
    fhevmRuntime.configured = true;
  }),
}));

vi.mock("@fhevm/sdk/viem", () => ({
  hasFhevmRuntimeConfig: () => fhevmRuntime.configured,
  setFhevmRuntimeConfig: fhevmRuntime.setFhevmRuntimeConfig,
}));

import { buildZamaConfig } from "../build";
import { createConfig } from "../create";
import { EthersProvider } from "../../ethers/ethers-provider";
import { ViemProvider } from "../../viem/viem-provider";
import { ViemSigner } from "../../viem/viem-signer";

const relayerConfig = {
  type: "test",
  createRelayer: vi.fn(() => ({})),
} as unknown as RelayerConfig;

function params(runtime?: ZamaConfigBase["runtime"]): ZamaConfigBase {
  return {
    chains: [hardhat],
    relayers: { [hardhat.id]: relayerConfig },
    ...(runtime !== undefined && { runtime }),
  };
}

beforeEach(() => {
  fhevmRuntime.configured = false;
  fhevmRuntime.setFhevmRuntimeConfig.mockClear();
});

describe("buildZamaConfig FHEVM runtime configuration", () => {
  // Once the runtime is set, no later config re-applies it: only one carrying its own
  // `runtime` options loses something, so only that one warns.
  test.each([
    { label: "warns", secondRuntime: { singleThread: false }, level: "warn" as const },
    { label: "logs at debug", secondRuntime: undefined, level: "debug" as const },
  ])("$label on a later config, without throwing", ({ secondRuntime, level }) => {
    const provider = {} as never;
    const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() };
    buildZamaConfig(undefined, provider, params({ singleThread: true }));

    expect(() =>
      buildZamaConfig(undefined, provider, { ...params(secondRuntime), logger }),
    ).not.toThrow();
    // LoggerService forwards `(prefixedMessage, data?)`, so assert the message
    // arg rather than an exact call shape.
    expect(logger[level].mock.calls[0]?.[0]).toBe(
      "[zama-sdk] runtime configuration is already set and cannot be changed.",
    );
    expect(logger[level === "warn" ? "debug" : "warn"]).not.toHaveBeenCalled();
    expect(fhevmRuntime.setFhevmRuntimeConfig).toHaveBeenCalledOnce();
  });
});

describe("buildZamaConfig telemetry", () => {
  test("is on by default and hands the context to every relayer", () => {
    const config = buildZamaConfig(undefined, {} as never, params());

    expect(config.telemetry).toEqual({ layer: "core", adapter: "custom", mode: "header" });
    expect(relayerConfig.createRelayer).toHaveBeenLastCalledWith(
      hardhat,
      expect.anything(),
      config.telemetry,
    );
  });

  test.each([
    {
      name: "read-only ViemProvider",
      signer: undefined,
      provider: () => new ViemProvider({ publicClient: {} as never }),
      expected: "viem",
    },
    {
      name: "read-only EthersProvider",
      signer: undefined,
      provider: () => new EthersProvider({ provider: {} as never }),
      expected: "ethers",
    },
    {
      name: "matching ViemSigner and ViemProvider",
      signer: () => new ViemSigner({ walletClient: {} as never }),
      provider: () => new ViemProvider({ publicClient: {} as never }),
      expected: "viem",
    },
    {
      name: "custom signer with ViemProvider",
      signer: () => ({}) as never,
      provider: () => new ViemProvider({ publicClient: {} as never }),
      expected: "custom",
    },
    {
      name: "mixed ViemSigner and EthersProvider",
      signer: () => new ViemSigner({ walletClient: {} as never }),
      provider: () => new EthersProvider({ provider: {} as never }),
      expected: "custom",
    },
    {
      name: "custom signer and provider",
      signer: () => ({}) as never,
      provider: () => ({}) as never,
      expected: "custom",
    },
  ] as const)("core createConfig resolves $name to $expected", ({ signer, provider, expected }) => {
    const config = createConfig({
      ...params(),
      ...(signer && { signer: signer() }),
      provider: provider(),
    });

    expect(config.telemetry?.adapter).toBe(expected);
  });

  test.each(["off", false] as const)("telemetry: %j turns it off", (telemetry) => {
    const config = buildZamaConfig(undefined, {} as never, { ...params(), telemetry });

    expect(config.telemetry).toBeUndefined();
  });
});
