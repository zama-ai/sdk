import { type Address, getAddress } from "viem";
import { ConfigurationError } from "../errors/relayer";

/** Part of the `ConfidentialTokenWrappersRegistry` v2 ABI. */
export const wrappersRegistryAbi = [
  {
    inputs: [{ internalType: "address", name: "tokenAddress", type: "address" }],
    name: "getConfidentialTokenAddress",
    outputs: [{ internalType: "address", name: "", type: "address" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [{ internalType: "address", name: "confidentialTokenAddress", type: "address" }],
    name: "isConfidentialTokenValid",
    outputs: [{ internalType: "bool", name: "", type: "bool" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [{ internalType: "address", name: "initialOwner", type: "address" }],
    name: "initialize",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
  {
    inputs: [{ internalType: "address", name: "confidentialTokenAddress", type: "address" }],
    name: "registerConfidentialToken",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
  {
    inputs: [{ internalType: "address", name: "tokenAddress", type: "address" }],
    name: "revokeConfidentialToken",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
] as const;

/** `getConfidentialTokenAddress` as v1 registries return it: `(isValid, confidentialToken)`. */
const wrappersRegistryV1LookupAbi = [
  {
    inputs: [{ internalType: "address", name: "tokenAddress", type: "address" }],
    name: "getConfidentialTokenAddress",
    outputs: [
      { internalType: "bool", name: "", type: "bool" },
      { internalType: "address", name: "", type: "address" },
    ],
    stateMutability: "view",
    type: "function",
  },
] as const;

/** A registered plain-token / confidential-token pairing. */
export interface TokenWrapperPair {
  /** Address of the underlying public ERC-20 token. */
  readonly tokenAddress: Address;
  /** Address of the paired confidential (ERC-7984) token. */
  readonly confidentialTokenAddress: Address;
}

/** Extended pair with on-chain metadata for both tokens. */
export interface TokenWrapperPairWithMetadata extends TokenWrapperPair {
  /** On-chain metadata of the underlying public ERC-20 token. */
  readonly underlying: {
    readonly name: string;
    readonly symbol: string;
    readonly decimals: number;
    readonly totalSupply: bigint;
  };
  /** On-chain metadata of the confidential token. */
  readonly confidential: {
    readonly name: string;
    readonly symbol: string;
    readonly decimals: number;
  };
  /** Set when the metadata could not be read; `underlying` and `confidential` then hold placeholders. */
  readonly metadataFailed?: true;
}

/** Paginated result set modeled after standard API pagination. */
export interface PaginatedResult<T> {
  /** Items on the current page. */
  readonly items: readonly T[];
  /** Total number of items across all pages. */
  readonly total: number;
  /** One-based index of the current page. */
  readonly page: number;
  /** Maximum number of items per page. */
  readonly pageSize: number;
}

/**
 * Returns the contract config to look up the confidential token registered for a plain token.
 *
 * @remarks
 * On a registry not upgraded yet, the answer decodes to its valid flag (`0x…01` when the pair
 * is valid, the zero address otherwise) instead of an address. Use `WrappersRegistry.getConfidentialToken`, which reads
 * both registries, or the viem or ethers `readConfidentialTokenAddressContract`, which refuse the flag.
 *
 * @example
 * ```ts
 * const confidentialToken = await client.readContract(
 *   getConfidentialTokenAddressContract(registryAddress, tokenAddress),
 * );
 * // zeroAddress → not registered, or revoked
 * ```
 */
export function getConfidentialTokenAddressContract(registry: Address, tokenAddress: Address) {
  return {
    address: registry,
    abi: wrappersRegistryAbi,
    functionName: "getConfidentialTokenAddress",
    args: [tokenAddress],
  } as const;
}

/** What a v1 registry's `(bool, address)` answer reads as when decoded as a v2 `address`. */
export const V1_VALID_FLAG_AS_ADDRESS = getAddress("0x0000000000000000000000000000000000000001");

/**
 * Checks a {@link getConfidentialTokenAddressContract} answer, which a v1 registry gives
 * as its valid flag.
 *
 * @throws if the registry answered in the v1 form. {@link ConfigurationError}
 */
export function checkV2ConfidentialTokenAddress(registry: Address, address: Address): Address {
  if (getAddress(address) === V1_VALID_FLAG_AS_ADDRESS) {
    throw new ConfigurationError(
      `Registry ${registry} is not upgraded yet. Use WrappersRegistry.getConfidentialToken, which reads it.`,
    );
  }
  return address;
}

/** The v1 form of {@link getConfidentialTokenAddressContract}, for registries not upgraded yet. */
export function getConfidentialTokenAddressV1Contract(registry: Address, tokenAddress: Address) {
  return {
    address: registry,
    abi: wrappersRegistryV1LookupAbi,
    functionName: "getConfidentialTokenAddress",
    args: [tokenAddress],
  } as const;
}

/**
 * Returns the contract config to check if a confidential token is registered.
 *
 * @example
 * ```ts
 * const isValid = await client.readContract(
 *   isConfidentialTokenValidContract(registryAddress, confidentialTokenAddress),
 * );
 * ```
 */
export function isConfidentialTokenValidContract(
  registry: Address,
  confidentialTokenAddress: Address,
) {
  return {
    address: registry,
    abi: wrappersRegistryAbi,
    functionName: "isConfidentialTokenValid",
    args: [confidentialTokenAddress],
  } as const;
}
