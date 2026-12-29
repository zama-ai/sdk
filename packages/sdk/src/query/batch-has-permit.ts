import type { Address } from "viem";
import type { ZamaSDK } from "../zama-sdk";
import type { QueryFactoryOptions } from "./factory-types";
import { zamaQueryKeys } from "./query-keys";
import type { SignerQueryContext } from "./signer-query-context";
import { filterQueryOptions } from "./utils";

/** Configuration for {@link batchHasPermitQueryOptions}. */
export interface BatchHasPermitQueryConfig {
  /** Contract addresses to check credentials against. */
  contractAddresses: Address[];
  /**
   * Standard TanStack query options. `batchHasPermit` intentionally overrides cache
   * timing because permit state is wallet-local, not server state: every fetch
   * should read the SDK credential service directly.
   */
  query?: Record<string, unknown>;
}

/**
 * Builds TanStack Query options for reading which of the given contracts a stored decryption
 * permit of the connected wallet covers. The data maps each checksummed contract address to
 * `true` when covered.
 */
export function batchHasPermitQueryOptions(
  sdk: ZamaSDK,
  config: BatchHasPermitQueryConfig,
  signerContext: SignerQueryContext = {},
): QueryFactoryOptions<
  Map<Address, boolean>,
  Error,
  Map<Address, boolean>,
  ReturnType<typeof zamaQueryKeys.hasPermit.batchScope>
> {
  const callerEnabled = config.query?.enabled !== false;
  return {
    ...filterQueryOptions(config?.query ?? {}),
    queryKey: zamaQueryKeys.hasPermit.batchScope(
      config.contractAddresses,
      signerContext.walletAccount,
    ),
    queryFn: (context) => {
      const [, { contractAddresses }] = context.queryKey;
      return sdk.permits.batchHasPermit(contractAddresses as Address[]);
    },
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    enabled:
      callerEnabled &&
      signerContext.walletAccount !== undefined &&
      config.contractAddresses.length > 0,
  } as const;
}
