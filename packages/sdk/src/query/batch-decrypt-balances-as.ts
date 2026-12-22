import { Token, type BatchBalancesResult, type BatchDecryptAsOptions } from "../token/token";
import type { Address } from "viem";
import type { MutationFactoryOptions } from "./factory-types";

/** Variables for {@link batchDecryptBalancesAsMutationOptions}. */
export type BatchDecryptBalancesAsParams = BatchDecryptAsOptions;

/** Builds TanStack Query mutation options for {@link Token.batchDecryptBalancesAs | decrypting} multiple token balances via delegated decryption credentials. @see {@link BatchDecryptBalancesAsParams} */
export function batchDecryptBalancesAsMutationOptions(
  tokens: Token[],
): MutationFactoryOptions<
  readonly ["zama.batchDecryptBalancesAs", ...Address[]],
  BatchDecryptBalancesAsParams,
  BatchBalancesResult
> {
  return {
    mutationKey: ["zama.batchDecryptBalancesAs", ...tokens.map((t) => t.address)] as const,
    mutationFn: async (params) => Token.batchDecryptBalancesAs(tokens, params),
  };
}
