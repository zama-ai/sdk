import type { Address } from "viem";
import type {
  ClearValueOf,
  DecryptTypeOptions,
  EncryptedValue,
  FheTypeName,
} from "../relayer/types";
import type { ZamaSDK } from "../zama-sdk";
import type { QueryFactoryOptions } from "./factory-types";
import { zamaQueryKeys } from "./query-keys";
import type { SignerQueryContext } from "./signer-query-context";

/** A single encrypted value to decrypt, paired with the contract that owns it. */
export interface EncryptedInput {
  /** Encrypted handle to decrypt. */
  encryptedValue: EncryptedValue;
  /** Address of the contract the encrypted value belongs to. */
  contractAddress: Address;
}

/** Decrypted clear values keyed by encrypted handle, typed by the FHE type `T` the call stated. */
export type DecryptResult<T extends FheTypeName | undefined = undefined> = Readonly<
  Record<EncryptedValue, ClearValueOf<T>>
>;

/**
 * Builds TanStack Query options for decrypting a batch of encrypted handles into their clear values.
 * `type` is part of the query key, so a mismatch is never served from another call's cached success.
 */
export function decryptValuesQueryOptions<T extends FheTypeName | undefined = undefined>(
  sdk: ZamaSDK,
  encryptedInputs: EncryptedInput[],
  signerContext: SignerQueryContext = {},
  options: DecryptTypeOptions<T> = {},
): QueryFactoryOptions<
  DecryptResult<T>,
  Error,
  DecryptResult<T>,
  ReturnType<typeof zamaQueryKeys.decryption.encryptedInputs>
> {
  const { type } = options;
  return {
    queryKey: zamaQueryKeys.decryption.encryptedInputs(
      encryptedInputs,
      signerContext.walletAccount,
      type,
    ),
    queryFn: (context) => {
      const [, { encryptedInputs: keyedInputs, walletAddress, fheType }] = context.queryKey;
      // Decrypt for the keyed account so another account's values are never cached under its key.
      return walletAddress === undefined
        ? sdk.decryption.decryptValues(keyedInputs, { type: fheType as T })
        : sdk.decryption.decryptValuesForAccount(keyedInputs, walletAddress, {
            type: fheType as T,
          });
    },
    staleTime: Infinity,
    enabled: encryptedInputs.length > 0 && signerContext.walletAccount !== undefined,
  };
}
