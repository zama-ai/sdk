"use client";

import { useQuery } from "../utils/query";
import type { UseQueryOptions } from "@tanstack/react-query";
import type { Address, WildcardPermit } from "@zama-fhe/sdk";
import { hasPermitQueryOptions } from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";
import { useWalletAccount } from "../utils/wallet-account";

/** Configuration for {@link useHasPermit}. */
export interface UseHasPermitConfig {
  /**
   * Contract addresses to check credentials against, or `WILDCARD_PERMIT` to check for a
   * usable wildcard permit. Contract-scoped permits never satisfy `WILDCARD_PERMIT`.
   */
  contractAddresses: Address[] | WildcardPermit;
}

/**
 * Check whether stored permits cover the given contract addresses for the
 * connected signer.
 *
 * @param config - Contract addresses to check credentials against, or `WILDCARD_PERMIT`.
 *   The query is disabled while the list is empty or no signer is configured.
 * @param options - React Query options (forwarded to `useQuery`).
 * @returns Query result with `data: boolean`. `data` is `false` when the FHE backend rejects
 *   the stored transport key pair, which is evicted so the next grant generates a new one.
 * @throws if the FHE backend cannot check the stored permits. Granting would fail the same
 *   way. {@link PermitCheckUnavailableError}
 *
 * @example
 * ```tsx
 * const { data: hasPermit } = useHasPermit({ contractAddresses: ["0xToken"] });
 * const { data: hasWildcard } = useHasPermit({ contractAddresses: WILDCARD_PERMIT });
 * ```
 */
export function useHasPermit(
  config: UseHasPermitConfig,
  options?: Omit<UseQueryOptions<boolean>, "queryKey" | "queryFn">,
) {
  const sdk = useZamaSDK();
  const walletAccount = useWalletAccount(sdk);
  const baseOpts = hasPermitQueryOptions(sdk, config, { walletAccount });

  return useQuery<boolean>({
    ...baseOpts,
    ...options,
    enabled: (baseOpts.enabled ?? true) && (options?.enabled ?? true),
  });
}
