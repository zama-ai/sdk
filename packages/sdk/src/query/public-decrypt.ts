import type {
  ClearValue,
  EncryptedValue,
  DecryptPublicValuesWithProofResult,
} from "../relayer/types";
import type { ZamaSDK } from "../zama-sdk";
import type { QueryClient } from "@tanstack/query-core";
import type { MutationFactoryOptions } from "./factory-types";
import { zamaQueryKeys } from "./query-keys";

function setClearValues(client: QueryClient, clearValues: Record<EncryptedValue, ClearValue>) {
  for (const [handle, value] of Object.entries(clearValues) as [EncryptedValue, ClearValue][]) {
    client.setQueryData(zamaQueryKeys.decryption.encryptedValue(handle), value);
  }
}

/** Builds TanStack Query mutation options for {@link Decryption.decryptPublicValues | publicly decrypting} encrypted values, writing each clear value to the query cache. */
export function decryptPublicValuesMutationOptions(
  sdk: ZamaSDK,
): MutationFactoryOptions<
  readonly ["zama.decryptPublicValues"],
  EncryptedValue[],
  Record<EncryptedValue, ClearValue>
> {
  return {
    mutationKey: ["zama.decryptPublicValues"],
    mutationFn: async (handles) => sdk.decryption.decryptPublicValues(handles),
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
