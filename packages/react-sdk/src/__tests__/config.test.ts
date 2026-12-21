import { createConfig as createCoreConfig } from "@zama-fhe/sdk";
import { web } from "@zama-fhe/sdk/web";
import { sepolia } from "@zama-fhe/sdk/chains";
import { createConfig as createEthersConfig, EthersSigner } from "@zama-fhe/sdk/ethers";
import { createConfig as createViemConfig, ViemSigner } from "@zama-fhe/sdk/viem";
import { beforeEach, vi } from "vitest";
import { FhevmRelayer } from "../../../sdk/src/relayer/fhevm-relayer";
import { telemetryRequestOptions } from "../../../sdk/src/telemetry";
import { describe, expect, makeLogger, test } from "../test-fixtures";
import { createConfig as createWagmiConfig } from "../wagmi/config";
import { WagmiProvider } from "../wagmi/wagmi-provider";
import { WagmiSigner } from "../wagmi/wagmi-signer";

vi.mock(import("../wagmi/wagmi-signer"), async (importOriginal) => {
  const actual = await importOriginal();
  const WagmiSigner = vi.fn();
  Object.setPrototypeOf(WagmiSigner.prototype, actual.WagmiSigner.prototype);
  return { ...actual, WagmiSigner };
});

vi.mock(import("../../../sdk/src/viem/viem-signer"), async (importOriginal) => {
  const actual = await importOriginal();
  const ViemSigner = vi.fn();
  Object.setPrototypeOf(ViemSigner.prototype, actual.ViemSigner.prototype);
  return { ...actual, ViemSigner };
});

vi.mock(import("../../../sdk/src/ethers/ethers-signer"), async (importOriginal) => {
  const actual = await importOriginal();
  const EthersSigner = vi.fn();
  Object.setPrototypeOf(EthersSigner.prototype, actual.EthersSigner.prototype);
  return { ...actual, EthersSigner };
});

// These tests only assert config wiring (router/storage/options), never relayer
// behavior. Stub the backend so `web().createRelayer` doesn't construct a real
// `@fhevm/sdk` client — that would touch the SDK's global runtime config, which
// flakes when these tests share a worker with others that set it.
vi.mock(import("../../../sdk/src/relayer/fhevm-relayer"), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, FhevmRelayer: vi.fn() };
});

const MockWagmiSigner = vi.mocked(WagmiSigner);
const MockViemSigner = vi.mocked(ViemSigner);
const MockEthersSigner = vi.mocked(EthersSigner);

function mockWagmiConfig(chainIds: number[] = [11155111]) {
  return { chains: chainIds.map((id) => ({ id, name: `Chain ${id}` })) } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("createConfig", () => {
  describe("signer resolution", () => {
    test("creates WagmiSigner from wagmiConfig", () => {
      const wagmiConfig = mockWagmiConfig();
      createWagmiConfig({ chains: [sepolia], wagmiConfig, relayers: { [11155111]: web() } });
      expect(MockWagmiSigner).toHaveBeenCalledWith({ config: wagmiConfig });
    });

    test("creates ViemSigner from viem clients", () => {
      const publicClient = {} as any;
      const walletClient = {} as any;
      createViemConfig({
        chains: [sepolia],
        publicClient,
        walletClient,
        relayers: { [11155111]: web() },
      });
      expect(MockViemSigner).toHaveBeenCalledWith({ walletClient, ethereum: undefined });
    });

    test("creates EthersSigner from ethers config", () => {
      const ethereum = { request: vi.fn() } as any;
      createEthersConfig({ chains: [sepolia], ethereum, relayers: { [11155111]: web() } });
      expect(MockEthersSigner).toHaveBeenCalledWith(expect.objectContaining({ ethereum }));
    });
  });

  describe("relayer resolution", () => {
    test("resolves explicit relayers from wagmi chains", () => {
      const config = createWagmiConfig({
        chains: [sepolia],
        wagmiConfig: mockWagmiConfig([11155111]),
        relayers: { [11155111]: web() },
      });
      expect(config.router).toBeDefined();
    });

    test("resolves relayers with default web()", () => {
      const config = createWagmiConfig({
        chains: [sepolia],
        wagmiConfig: mockWagmiConfig([11155111]),
        relayers: { [11155111]: web() },
      });
      expect(config.router).toBeDefined();
    });

    test("throws when a chain has no relayer configured", () => {
      expect(() =>
        createWagmiConfig({
          chains: [sepolia],
          wagmiConfig: mockWagmiConfig([11155111]),
          //@ts-expect-error: throws when there's no configured relayer
          relayers: {},
        }),
      ).toThrow(/Chain 11155111/);
    });

    test("warns and ignores orphaned relayer entries with no matching chain", () => {
      const logger = makeLogger();
      const config = createWagmiConfig({
        chains: [sepolia],
        wagmiConfig: mockWagmiConfig([11155111]),
        //@ts-expect-error: extra relayer key not in chains
        relayers: { [11155111]: web(), [999999]: web() },
        logger,
      });
      expect(config.router.chains.map((c) => c.id)).toEqual([11155111]);
      expect(logger.warn.mock.calls[0]?.[0]).toMatch(/999999/);
    });

    test("uses explicit relayers for non-wagmi paths", () => {
      const config = createViemConfig({
        chains: [sepolia],
        publicClient: {} as any,
        walletClient: {} as any,
        relayers: { [11155111]: web() },
      });
      expect(config.router).toBeDefined();
    });
  });

  describe("telemetry adapter", () => {
    const base = { chains: [sepolia] as [typeof sepolia], relayers: { [11155111]: web() } };

    test.each([
      {
        name: "viem",
        adapter: "viem",
        create: () =>
          createViemConfig({ ...base, publicClient: {} as any, walletClient: {} as any }),
      },
      {
        name: "ethers (ethereum)",
        adapter: "ethers",
        create: () => createEthersConfig({ ...base, ethereum: { request: vi.fn() } as any }),
      },
      {
        name: "ethers (signer)",
        adapter: "ethers",
        create: () => createEthersConfig({ ...base, signer: { provider: {} } as any }),
      },
      {
        name: "wagmi",
        adapter: "wagmi",
        create: () => createWagmiConfig({ ...base, wagmiConfig: mockWagmiConfig([11155111]) }),
      },
      {
        name: "read-only WagmiProvider via core createConfig",
        adapter: "wagmi",
        create: () =>
          createCoreConfig({
            ...base,
            provider: new WagmiProvider({ config: mockWagmiConfig([11155111]) }),
          }),
      },
    ] as const)("$name config sends its adapter on relayer requests", ({ adapter, create }) => {
      create();
      const { telemetry } = vi.mocked(FhevmRelayer).mock.lastCall![0];

      expect(telemetryRequestOptions(telemetry!, undefined).headers).toMatchObject({
        "x-zama-sdk-adapter": adapter,
      });
    });
  });

  describe("storage resolution", () => {
    test("uses user-provided storage", ({ createMockStorage }) => {
      const storage = createMockStorage();
      const permitStorage = createMockStorage();
      const config = createViemConfig({
        chains: [sepolia],
        publicClient: {} as any,
        walletClient: {} as any,
        relayers: { [11155111]: web() },
        storage,
        permitStorage,
      });
      expect(config.storage).toBe(storage);
      expect(config.permitStorage).toBe(permitStorage);
    });

    test("accepts the same storage instance for both storage and permitStorage", ({
      createMockStorage,
    }) => {
      const sharedStorage = createMockStorage();
      const config = createViemConfig({
        chains: [sepolia],
        publicClient: {} as any,
        walletClient: {} as any,
        relayers: { [11155111]: web() },
        storage: sharedStorage,
        permitStorage: sharedStorage,
      });
      expect(config.storage).toBe(sharedStorage);
      expect(config.permitStorage).toBe(sharedStorage);
    });
  });

  describe("web() helper", () => {
    test("returns tagged config when called with no args", () => {
      const result = web();
      expect(result.type).toBe("web");
      expect(result.createRelayer).toBeTypeOf("function");
    });

    test("returns tagged config when called with no args (options test)", () => {
      const result = web();
      expect(result.type).toBe("web");
      expect(result.createRelayer).toBeTypeOf("function");
    });
  });

  describe("options passthrough", () => {
    test("passes transportKeyPairTTL, permitTTL, clearCredentialsOnWalletChange, registryTTL, onEvent through", () => {
      const onEvent = vi.fn();
      const config = createViemConfig({
        chains: [sepolia],
        publicClient: {} as any,
        walletClient: {} as any,
        relayers: { [11155111]: web() },
        transportKeyPairTTL: 86400,
        permitTTL: 7,
        clearCredentialsOnWalletChange: false,
        registryTTL: 3600,
        onEvent,
      });
      expect(config.transportKeyPairTTL).toBe(86400);
      expect(config.permitTTL).toBe(7);
      expect(config.clearCredentialsOnWalletChange).toBe(false);
      expect(config.registryTTL).toBe(3600);
      expect(config.onEvent).toBe(onEvent);
    });
  });
});
