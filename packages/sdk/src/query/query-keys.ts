import { getAddress } from "viem";
import type { Address, Hex } from "viem";
import { WILDCARD_PERMIT, type WildcardPermit } from "../credentials/utils";
import type { FheTypeName } from "../relayer/types";
import type { WalletAccount } from "../types";

const normalizeAddresses = (addresses: Address[]): Address[] =>
  addresses.map((address) => getAddress(address));
const normalizeAddress = (address?: Address): Address | undefined =>
  address === undefined ? undefined : getAddress(address);
const walletAccountKey = (walletAccount?: WalletAccount) =>
  walletAccount
    ? { walletAddress: getAddress(walletAccount.address), walletChainId: walletAccount.chainId }
    : {};
const permitContractsKey = (
  contractAddresses: Address[] | WildcardPermit,
): Address[] | WildcardPermit =>
  contractAddresses === WILDCARD_PERMIT
    ? WILDCARD_PERMIT
    : normalizeAddresses(contractAddresses).sort();
// The return type keeps the declaration from spelling out the union, whose member order varies between builds.
const fheTypeKey = (type?: FheTypeName): { fheType?: FheTypeName } =>
  type === undefined ? {} : { fheType: type };

/**
 * Canonical query-key namespace for `@zama-fhe/sdk/query`.
 *
 * @example
 * ```ts
 * queryClient.invalidateQueries({
 *   queryKey: zamaQueryKeys.confidentialBalance.token("0xToken"),
 * });
 * ```
 */
export const zamaQueryKeys = {
  confidentialBalance: {
    all: ["zama.confidentialBalance"] as const,
    token: (tokenAddress: Address) =>
      ["zama.confidentialBalance", { tokenAddress: getAddress(tokenAddress) }] as const,
    owner: (tokenAddress: Address, owner?: Address, walletAccount?: WalletAccount) =>
      [
        "zama.confidentialBalance",
        {
          tokenAddress: getAddress(tokenAddress),
          ...walletAccountKey(walletAccount),
          ...(owner ? { owner: getAddress(owner) } : {}),
        },
      ] as const,
  },

  confidentialBalances: {
    all: ["zama.confidentialBalances"] as const,
    tokens: (tokenAddresses: Address[], owner?: Address, walletAccount?: WalletAccount) =>
      [
        "zama.confidentialBalances",
        {
          tokenAddresses: normalizeAddresses(tokenAddresses),
          ...walletAccountKey(walletAccount),
          ...(owner ? { owner: getAddress(owner) } : {}),
        },
      ] as const,
  },

  tokenMetadata: {
    all: ["zama.tokenMetadata"] as const,
    token: (tokenAddress: Address) =>
      ["zama.tokenMetadata", { tokenAddress: getAddress(tokenAddress) }] as const,
  },

  isConfidential: {
    all: ["zama.isConfidential"] as const,
    token: (tokenAddress: Address) =>
      ["zama.isConfidential", { tokenAddress: getAddress(tokenAddress) }] as const,
  },

  isWrapper: {
    all: ["zama.isWrapper"] as const,
    token: (tokenAddress: Address) =>
      ["zama.isWrapper", { tokenAddress: getAddress(tokenAddress) }] as const,
  },

  underlyingAllowance: {
    all: ["zama.underlyingAllowance"] as const,
    token: (tokenAddress: Address) =>
      ["zama.underlyingAllowance", { tokenAddress: getAddress(tokenAddress) }] as const,
    scope: (tokenAddress: Address, owner?: Address) =>
      [
        "zama.underlyingAllowance",
        { tokenAddress: getAddress(tokenAddress), ...(owner ? { owner: getAddress(owner) } : {}) },
      ] as const,
  },

  confidentialIsOperator: {
    all: ["zama.confidentialIsOperator"] as const,
    token: (tokenAddress?: Address) => {
      const t = normalizeAddress(tokenAddress);
      // Annotated so the declaration keeps `{ ...?: undefined }` instead of collapsing the empty branch to `{}`.
      const params: { tokenAddress: Address } | { tokenAddress?: undefined } = t
        ? { tokenAddress: t }
        : {};
      return ["zama.confidentialIsOperator", params] as const;
    },
    scope: (tokenAddress?: Address, holder?: Address, spender?: Address) => {
      const t = normalizeAddress(tokenAddress);
      const h = normalizeAddress(holder);
      const s = normalizeAddress(spender);
      return [
        "zama.confidentialIsOperator",
        {
          ...(t ? { tokenAddress: t } : {}),
          ...(h ? { holder: h } : {}),
          ...(s ? { spender: s } : {}),
        },
      ] as const;
    },
  },

  totalSupply: {
    all: ["zama.totalSupply"] as const,
    token: (tokenAddress: Address) =>
      ["zama.totalSupply", { tokenAddress: getAddress(tokenAddress) }] as const,
  },

  pendingUnshield: {
    all: ["zama.pendingUnshield"] as const,
    token: (tokenAddress: Address) =>
      ["zama.pendingUnshield", { tokenAddress: getAddress(tokenAddress) }] as const,
  },

  hasPermit: {
    all: ["zama.hasPermit"] as const,
    scope: (contractAddresses: Address[] | WildcardPermit, walletAccount?: WalletAccount) =>
      [
        "zama.hasPermit",
        {
          ...walletAccountKey(walletAccount),
          contractAddresses: permitContractsKey(contractAddresses),
        },
      ] as const,
    delegationScope: (
      contractAddresses: Address[] | WildcardPermit,
      delegatorAddress?: Address,
      walletAccount?: WalletAccount,
    ) =>
      [
        "zama.hasPermit",
        {
          ...walletAccountKey(walletAccount),
          contractAddresses: permitContractsKey(contractAddresses),
          // `null`, not `undefined`: key hashing drops `undefined`, which would give a missing
          // delegator the same cache entry as the direct-permit key.
          delegatorAddress: normalizeAddress(delegatorAddress) ?? null,
        },
      ] as const,
  },

  delegationStatus: {
    all: ["zama.delegationStatus"] as const,
    contract: (contractAddress?: Address) => {
      const t = normalizeAddress(contractAddress);
      // Annotated so the declaration keeps `{ ...?: undefined }` instead of collapsing the empty branch to `{}`.
      const params: { contractAddress: Address } | { contractAddress?: undefined } = t
        ? { contractAddress: t }
        : {};
      return ["zama.delegationStatus", params] as const;
    },
    scope: (contractAddress?: Address, delegator?: Address, delegate?: Address) => {
      const t = normalizeAddress(contractAddress);
      const dr = normalizeAddress(delegator);
      const de = normalizeAddress(delegate);
      return [
        "zama.delegationStatus",
        {
          ...(t ? { contractAddress: t } : {}),
          ...(dr ? { delegatorAddress: dr } : {}),
          ...(de ? { delegateAddress: de } : {}),
        },
      ] as const;
    },
  },

  decryption: {
    all: ["zama.decryption"] as const,
    encryptedValue: (encryptedValue: string, contractAddress?: Address) =>
      [
        "zama.decryption",
        {
          encryptedValue,
          ...(contractAddress === undefined
            ? {}
            : { contractAddress: getAddress(contractAddress) }),
        },
      ] as const,
    encryptedInputs: (
      encryptedInputs: readonly { encryptedValue: string; contractAddress: Address }[],
      walletAccount?: WalletAccount,
      type?: FheTypeName,
    ) =>
      [
        "zama.decryption",
        {
          ...walletAccountKey(walletAccount),
          ...fheTypeKey(type),
          encryptedInputs: [...encryptedInputs]
            .sort((a, b) => a.encryptedValue.localeCompare(b.encryptedValue))
            .map((h) => ({
              encryptedValue: h.encryptedValue as Hex,
              contractAddress: getAddress(h.contractAddress),
            })),
        },
      ] as const,
  },

  wrappersRegistry: {
    all: ["zama.wrappersRegistry"] as const,
    chainId: (walletChainId?: number) =>
      [
        "zama.wrappersRegistry",
        { type: "chainId", ...(walletChainId === undefined ? {} : { walletChainId }) },
      ] as const,
    confidentialTokenAddress: (registryAddress: Address, tokenAddress: Address) =>
      [
        "zama.wrappersRegistry",
        {
          type: "confidentialTokenAddress",
          registryAddress: getAddress(registryAddress),
          tokenAddress: getAddress(tokenAddress),
        },
      ] as const,
    tokenAddress: (registryAddress: Address, confidentialTokenAddress: Address) =>
      [
        "zama.wrappersRegistry",
        {
          type: "tokenAddress",
          registryAddress: getAddress(registryAddress),
          confidentialTokenAddress: getAddress(confidentialTokenAddress),
        },
      ] as const,
    isConfidentialTokenValid: (registryAddress: Address, confidentialTokenAddress: Address) =>
      [
        "zama.wrappersRegistry",
        {
          type: "isConfidentialTokenValid",
          registryAddress: getAddress(registryAddress),
          confidentialTokenAddress: getAddress(confidentialTokenAddress),
        },
      ] as const,
    listPairs: (registryAddress: Address, page: number, pageSize: number, metadata: boolean) =>
      [
        "zama.wrappersRegistry",
        {
          type: "listPairs",
          registryAddress: getAddress(registryAddress),
          page,
          pageSize,
          metadata,
        },
      ] as const,
  },
} as const;
