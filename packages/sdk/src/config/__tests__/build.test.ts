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
    buildZamaConfig(undefined, provider, params({ singleThread: true }), "custom");

    expect(() =>
      buildZamaConfig(undefined, provider, { ...params(secondRuntime), logger }, "custom"),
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
    const config = buildZamaConfig(undefined, {} as never, params(), "custom");

    expect(config.telemetry).toEqual({ layer: "core", adapter: "custom", mode: "header" });
    expect(relayerConfig.createRelayer).toHaveBeenLastCalledWith(
      hardhat,
      expect.anything(),
      config.telemetry,
    );
  });

  test("core createConfig reports the custom adapter", () => {
    const config = createConfig({ ...params(), signer: {} as never, provider: {} as never });

    expect(config.telemetry?.adapter).toBe("custom");
  });

  test.each(["off", false] as const)("telemetry: %j turns it off", (telemetry) => {
    const config = buildZamaConfig(undefined, {} as never, { ...params(), telemetry }, "custom");

    expect(config.telemetry).toBeUndefined();
  });
});
