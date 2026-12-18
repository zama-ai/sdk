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
 * (token → wrapper), and answers `underlying()` on each listed wrapper. Both versions
 * answer `isConfidentialTokenValid`; only v1 registries answer the enumeration functions.
 */
export function mockRegistry(
  provider: GenericProvider,
  version: 1 | 2,
  listed: Record<Address, Address>,
  { revoked = [], chainId = 1, underlying = {} }: MockRegistryOptions = {},
) {
  const isValid = (wrapper: Address) => wrapper !== zeroAddress && !revoked.includes(wrapper);
  const enumeration = Object.entries(listed).map(([tokenAddress, confidentialTokenAddress]) => ({
    tokenAddress: tokenAddress as Address,
    confidentialTokenAddress,
    isValid: isValid(confidentialTokenAddress),
  }));
  const tokenOf: Record<Address, Address> = { ...underlying };
  for (const pair of enumeration) {
    tokenOf[pair.confidentialTokenAddress] = pair.tokenAddress;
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
    if (version === 2) {
      throw new Error(`execution reverted: ${config.functionName}`);
    }
    switch (config.functionName) {
      case "getTokenConfidentialTokenPairsLength":
        return BigInt(enumeration.length);
      case "getTokenConfidentialTokenPairsSlice":
        return enumeration.slice(Number(config.args[0]), Number(config.args[1]));
      case "getTokenConfidentialTokenPairs":
        return enumeration;
      case "getTokenConfidentialTokenPair":
        return enumeration[Number(config.args[0])];
    }
    throw new Error(`unexpected read ${config.functionName}`);
  });
}
