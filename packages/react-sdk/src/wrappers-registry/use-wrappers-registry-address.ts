"use client";

import { type Address, ConfigurationError, type ZamaSDK } from "@zama-fhe/sdk";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";
import { useQuery, useSuspenseQuery } from "../utils/query";
import { useWalletAccount } from "../utils/wallet-account";

function chainIdQueryOptions(sdk: ZamaSDK, walletChainId: number | undefined) {
  return {
    // Keyed by the wallet's chain: the wallet-lifecycle invalidation skips a first connect, so
    // without the key a wallet connecting on another chain would wait out staleTime.
    queryKey: zamaQueryKeys.wrappersRegistry.chainId(walletChainId),
    queryFn: () => sdk.provider.getChainId(),
    staleTime: 30_000,
  };
}

/**
 * Registry address for the provider's chain, or `undefined` until the chain ID
 * is known or when no registry is configured for that chain.
 */
export function useWrappersRegistryAddress(): Address | undefined {
  const sdk = useZamaSDK();
  const walletChainId = useWalletAccount(sdk)?.chainId;

  const { data: chainId } = useQuery<number>(chainIdQueryOptions(sdk, walletChainId));

  return chainId !== undefined ? sdk.registry.getAddress(chainId) : undefined;
}

/**
 * Registry address for the provider's chain, suspending until the chain ID is known.
 *
 * @throws if no registry address is configured for the chain. {@link ConfigurationError}
 */
export function useWrappersRegistryAddressSuspense(): Address {
  const sdk = useZamaSDK();
  const walletChainId = useWalletAccount(sdk)?.chainId;

  const { data: chainId } = useSuspenseQuery<number>(chainIdQueryOptions(sdk, walletChainId));

  const registryAddress = sdk.registry.getAddress(chainId);
  if (registryAddress === undefined) {
    throw new ConfigurationError(
      `No wrappers registry address configured for chain ${chainId}.\n` +
        `Pass a registryAddresses entry for this chain.`,
    );
  }
  return registryAddress;
}
