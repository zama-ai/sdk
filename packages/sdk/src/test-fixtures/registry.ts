import { type Address, getAddress, zeroAddress } from "viem";
import { vi } from "vitest";
import type { GenericProvider } from "../types";

interface MockRegistryOptions {
  /** Wrappers whose pair the registry revoked. */
  revoked?: Address[];
  /** Chain the provider reports. Default: `1`. */
  chainId?: number;
  /** Extra `underlying()` answers (wrapper → token) for wrappers the registry does not list. */
  underlying?: Record<Address, Address>;
}

/**
 * Answers registry reads like a deployed registry of `version` that lists `listed`
 * (token → wrapper), and answers `underlying()` on each listed wrapper and `isConfidentialTokenValid`.
 */
export function mockRegistry(
  provider: GenericProvider,
  version: 1 | 2,
  listed: Record<Address, Address>,
  { revoked = [], chainId = 1, underlying = {} }: MockRegistryOptions = {},
) {
  const isValid = (wrapper: Address) => wrapper !== zeroAddress && !revoked.includes(wrapper);
  const tokenOf: Record<Address, Address> = {};
  for (const [wrapper, token] of Object.entries(underlying)) {
    tokenOf[getAddress(wrapper)] = token;
  }
  for (const [token, wrapper] of Object.entries(listed)) {
    tokenOf[getAddress(wrapper)] = token as Address;
  }

  vi.mocked(provider.getChainId).mockResolvedValue(chainId);
  vi.mocked(provider.readContract).mockImplementation(async (config: any) => {
    switch (config.functionName) {
      case "getConfidentialTokenAddress": {
        const wrapper = listed[getAddress(config.args[0])] ?? zeroAddress;
        const v1Call =
          config.abi.find((f: any) => f.name === "getConfidentialTokenAddress").outputs.length ===
          2;
        if (version === 1) {
          if (v1Call) {
            return [isValid(wrapper), wrapper];
          }
          // A v1 answer decoded as v2 reads the valid flag as an address.
          return isValid(wrapper) ? `0x${"0".repeat(39)}1` : zeroAddress;
        }
        if (v1Call) {
          throw new Error("Data size of 32 bytes is too small for given parameters");
        }
        return isValid(wrapper) ? wrapper : zeroAddress;
      }
      case "isConfidentialTokenValid": {
        const wrapper = getAddress(config.args[0]);
        const token = tokenOf[wrapper];
        return token !== undefined && listed[token] === wrapper && isValid(wrapper);
      }
      case "underlying": {
        const token = tokenOf[getAddress(config.address)];
        if (!token) {
          throw new Error("execution reverted");
        }
        return token;
      }
    }
    throw new Error(`unexpected read ${config.functionName}`);
  });
}
