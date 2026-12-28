import type { Address } from "viem";
import { WILDCARD_PERMIT, type WildcardPermit } from "../credentials/utils";
import { assertNonNullable } from "../utils/assertions";
import type { ZamaSDK } from "../zama-sdk";
import type { QueryFactoryOptions } from "./factory-types";
import { zamaQueryKeys } from "./query-keys";
import type { SignerQueryContext } from "./signer-query-context";
import { filterQueryOptions } from "./utils";

/** Configuration for {@link hasDelegationPermitQueryOptions}. */
export interface HasDelegationPermitQueryConfig {
  /**
   * Contract addresses to check credentials against, or {@link WILDCARD_PERMIT} to check
   * for a usable wildcard delegation permit. The query is disabled while the list is empty.
   */
  contractAddresses: Address[] | WildcardPermit;
  /**
   * The address that delegated decryption rights to the connected signer. The query is
   * disabled while it is `undefined`.
   */
  delegatorAddress?: Address;
  /**
   * Standard TanStack query options. Cache timing is overridden because permit state is
   * wallet-local: every fetch reads the stored permits directly.
   */
  query?: Record<string, unknown>;
}

/**
 * Builds TanStack Query options for reading whether the connected wallet holds a valid
 * delegation permit from `delegatorAddress` for the given contracts. Checks only the stored
 * permit, not the on-chain delegation.
 */
export function hasDelegationPermitQueryOptions(
  sdk: ZamaSDK,
  config: HasDelegationPermitQueryConfig,
  signerContext: SignerQueryContext = {},
): QueryFactoryOptions<
  boolean,
  Error,
  boolean,
  ReturnType<typeof zamaQueryKeys.hasPermit.delegationScope>
> {
  const callerEnabled = config.query?.enabled !== false;
  return {
    ...filterQueryOptions(config?.query ?? {}),
    queryKey: zamaQueryKeys.hasPermit.delegationScope(
      config.contractAddresses,
      config.delegatorAddress,
      signerContext.walletAccount,
    ),
    queryFn: (context) => {
      const [, { contractAddresses, delegatorAddress }] = context.queryKey;
      assertNonNullable(delegatorAddress, "hasDelegationPermitQueryOptions: delegatorAddress");
      return sdk.permits.hasDelegationPermit(delegatorAddress, contractAddresses);
    },
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    enabled:
      callerEnabled &&
      signerContext.walletAccount !== undefined &&
      config.delegatorAddress !== undefined &&
      (config.contractAddresses === WILDCARD_PERMIT || config.contractAddresses.length > 0),
  } as const;
}
