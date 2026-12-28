import type { Address } from "viem";
import { WILDCARD_PERMIT, type WildcardPermit } from "../credentials/utils";
import type { ZamaSDK } from "../zama-sdk";
import type { QueryFactoryOptions } from "./factory-types";
import { zamaQueryKeys } from "./query-keys";
import type { SignerQueryContext } from "./signer-query-context";
import { filterQueryOptions } from "./utils";

/** Configuration for {@link hasPermitQueryOptions}. */
export interface HasPermitQueryConfig {
  /**
   * Contract addresses to check credentials against, or {@link WILDCARD_PERMIT} to check
   * for a usable wildcard permit. The query is disabled while the list is empty.
   */
  contractAddresses: Address[] | WildcardPermit;
  /**
   * Standard TanStack query options. `hasPermit` intentionally overrides cache
   * timing because permit state is wallet-local, not server state: every fetch
   * should read the SDK credential service directly.
   */
  query?: Record<string, unknown>;
}

/** Builds TanStack Query options for reading whether the connected wallet holds a valid decryption permit for the given contracts. */
export function hasPermitQueryOptions(
  sdk: ZamaSDK,
  config: HasPermitQueryConfig,
  signerContext: SignerQueryContext = {},
): QueryFactoryOptions<boolean, Error, boolean, ReturnType<typeof zamaQueryKeys.hasPermit.scope>> {
  const callerEnabled = config.query?.enabled !== false;
  return {
    ...filterQueryOptions(config?.query ?? {}),
    queryKey: zamaQueryKeys.hasPermit.scope(config.contractAddresses, signerContext.walletAccount),
    queryFn: (context) => {
      const [, { contractAddresses }] = context.queryKey;
      return sdk.permits.hasPermit(contractAddresses);
    },
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    enabled:
      callerEnabled &&
      signerContext.walletAccount !== undefined &&
      (config.contractAddresses === WILDCARD_PERMIT || config.contractAddresses.length > 0),
  } as const;
}
