import type {
  ClearValueOf,
  DecryptTypeOptions,
  EncryptedValue,
  DecryptPublicValuesWithProofResult,
  FheTypeName,
} from "../relayer/types";
import type { ZamaSDK } from "../zama-sdk";
import type { QueryClient } from "@tanstack/query-core";
import type { MutationFactoryOptions } from "./factory-types";
import { isEncryptedValueZero } from "../utils/handles";
import { zamaQueryKeys } from "./query-keys";

function setClearValues(
  client: QueryClient,
  clearValues: Readonly<Record<EncryptedValue, unknown>>,
) {
  for (const [handle, value] of Object.entries(clearValues)) {
    // The zero handle's key is shared by every type, so a typed zero must not land there.
    if (!isEncryptedValueZero(handle as EncryptedValue)) {
      client.setQueryData(zamaQueryKeys.decryption.encryptedValue(handle), value);
    }
  }
}

/**
 * Builds TanStack Query mutation options for {@link Decryption.decryptPublicValues | publicly decrypting}
 * encrypted values, writing each clear value to the query cache. `type` applies to every mutation
 * run with these options.
 */
export function decryptPublicValuesMutationOptions<T extends FheTypeName | undefined = undefined>(
  sdk: ZamaSDK,
  options: DecryptTypeOptions<T> = {},
): MutationFactoryOptions<
  readonly ["zama.decryptPublicValues"],
  EncryptedValue[],
  Record<EncryptedValue, ClearValueOf<T>>
> {
  const { type } = options;
  return {
    mutationKey: ["zama.decryptPublicValues"],
    mutationFn: async (handles) => sdk.decryption.decryptPublicValues(handles, { type }),
    onSuccess: (data, _variables, _onMutateResult, context) => {
      setClearValues(context.client, data);
    },
  };
}

/** Builds TanStack Query mutation options for {@link Decryption.decryptPublicValuesWithProof | decrypting encrypted values with the proof}, writing each clear value to the query cache. */
export function decryptPublicValuesWithProofMutationOptions(
  sdk: ZamaSDK,
): MutationFactoryOptions<
  readonly ["zama.decryptPublicValuesWithProof"],
  EncryptedValue[],
  DecryptPublicValuesWithProofResult
> {
  return {
    mutationKey: ["zama.decryptPublicValuesWithProof"],
    mutationFn: async (handles) => sdk.decryption.decryptPublicValuesWithProof(handles),
    onSuccess: (data, _variables, _onMutateResult, context) => {
      setClearValues(context.client, data.clearValues);
    },
  };
}
