"use client";

import { useQuery } from "../utils/query";
import type { UseQueryOptions } from "@tanstack/react-query";
import type { Address, WildcardPermit } from "@zama-fhe/sdk";
import { hasDelegationPermitQueryOptions } from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";
import { useWalletAccount } from "../utils/wallet-account";

/** Configuration for {@link useHasDelegationPermit}. */
export interface UseHasDelegationPermitConfig {
  /**
   * Contract addresses to check credentials against, or `WILDCARD_PERMIT` to check for a
   * usable wildcard delegation permit. Contract-scoped permits never satisfy `WILDCARD_PERMIT`.
   */
  contractAddresses: Address[] | WildcardPermit;
  /**
   * The address that delegated decryption rights to the connected signer. The query is
   * disabled while it is `undefined`.
   */
  delegatorAddress?: Address;
}

/**
 * Check whether stored delegation permits from `delegatorAddress` cover the given contract
 * addresses for the connected signer.
 *
 * Checks only the stored permit, not the on-chain delegation: `true` does not mean the
 * delegation is still active. Use {@link useDelegationStatus} for that.
 *
 * @param config - Contract addresses (or `WILDCARD_PERMIT`) and delegator to check. The query
 *   is disabled while the list is empty, the delegator is `undefined`, or no signer is configured.
 * @param options - React Query options (forwarded to `useQuery`).
 * @returns Query result with `data: boolean`. `data` is `false` when the FHE backend rejects
 *   the stored transport key pair, which is evicted so the next grant generates a new one.
 * @throws if the FHE backend cannot check the stored permits. Granting would fail the same
 *   way. {@link PermitCheckUnavailableError}
 *
 * @example
 * ```tsx
 * const { data: hasPermit } = useHasDelegationPermit({
 *   contractAddresses: ["0xToken"],
 *   delegatorAddress: "0xDelegator",
 * });
 * ```
 */
export function useHasDelegationPermit(
  config: UseHasDelegationPermitConfig,
  options?: Omit<UseQueryOptions<boolean>, "queryKey" | "queryFn">,
) {
  const sdk = useZamaSDK();
  const walletAccount = useWalletAccount(sdk);
  const baseOpts = hasDelegationPermitQueryOptions(sdk, config, { walletAccount });

  return useQuery<boolean>({
    ...baseOpts,
    ...options,
    enabled: (baseOpts.enabled ?? true) && (options?.enabled ?? true),
  });
}
