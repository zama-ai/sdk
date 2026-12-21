import type { Address } from "viem";
import type {
  ClearValueOf,
  DecryptTypeOptions,
  EncryptedValue,
  FheTypeName,
} from "../relayer/types";
import type { EncryptedInput } from "./user-decrypt";
import type { ZamaSDK } from "../zama-sdk";
import type { MutationFactoryOptions } from "./factory-types";

/** Variables for {@link delegatedDecryptValuesMutationOptions}. */
export interface DelegatedDecryptValuesMutationParams {
  /** Encrypted values (with their contract addresses) to decrypt. */
  encryptedInputs: EncryptedInput[];
  /** Address of the account that delegated decryption rights to the connected wallet. */
  delegatorAddress: Address;
}

/**
 * Builds TanStack Query mutation options for {@link Decryption.delegatedDecryptValues | decrypting}
 * encrypted values via delegated decryption credentials. `type` applies to every mutation run
 * with these options. @see {@link DelegatedDecryptValuesMutationParams}
 */
export function delegatedDecryptValuesMutationOptions<
  T extends FheTypeName | undefined = undefined,
>(
  sdk: ZamaSDK,
  options: DecryptTypeOptions<T> = {},
): MutationFactoryOptions<
  readonly ["zama.delegatedDecryptValues"],
  DelegatedDecryptValuesMutationParams,
  Readonly<Record<EncryptedValue, ClearValueOf<T>>>
> {
  const { type } = options;
  return {
    mutationKey: ["zama.delegatedDecryptValues"],
    mutationFn: async (params) =>
      sdk.decryption.delegatedDecryptValues(params.encryptedInputs, params.delegatorAddress, {
        type,
      }),
  };
}
