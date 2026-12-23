import { NoCiphertextError, Token, ZamaErrorCode, matchZamaError } from "@zama-fhe/sdk";
// TODO(zama-v4): batch balance decryption no longer rejects when every token fails. Check errors in addition to catch/isError.
import {
  useConfidentialBalances as useBalances,
  useDecryptPublicValues,
} from "@zama-fhe/react-sdk";
import { confidentialBalancesQueryOptions } from "@zama-fhe/sdk/query";

// TODO(zama-v4): batch balance decryption no longer rejects when every token fails. Check errors in addition to catch/isError.
export const options = confidentialBalancesQueryOptions(sdk, config);

// TODO(zama-v4): decryptPublicValues now returns Record<EncryptedValue, ClearValue> directly. If you need decryptionProof or abiEncodedClearValues, switch to decryptPublicValuesWithProof / useDecryptPublicValuesWithProof. The proof option was removed.
// TODO(zama-v4): batch balance decryption no longer rejects when every token fails. Check errors in addition to catch/isError.
const both = [sdk.decryption.decryptPublicValues([handle]), Token.batchBalancesOf(tokens)];
// TODO(zama-v4): batch balance decryption no longer rejects when every token fails. Check errors in addition to catch/isError.
const { batchBalancesOf } = Token;
// TODO(zama-v4): NoCiphertextError was removed in v4. Replace with RelayerRequestFailedError / ZamaErrorCode.RelayerRequestFailed and check statusCode === 400 so you do not match every relayer failure.
let missing: NoCiphertextError;

class Reader {
  // TODO(zama-v4): decryptPublicValues now returns Record<EncryptedValue, ClearValue> directly. If you need decryptionProof or abiEncodedClearValues, switch to decryptPublicValuesWithProof / useDecryptPublicValuesWithProof. The proof option was removed.
  pending = sdk.decryption.decryptPublicValues([handle]);
}

async function total(tokens: Token[]) {
  // 残高を合計する 🔐
  // TODO(zama-v4): batch balance decryption no longer rejects when every token fails. Check errors in addition to catch/isError.
  for (const value of (await Token.batchBalancesOf(tokens)).results.values()) {
    add(value);
  }
}

function Panel() {
  // TODO(zama-v4): decryptPublicValues now returns Record<EncryptedValue, ClearValue> directly. If you need decryptionProof or abiEncodedClearValues, switch to decryptPublicValuesWithProof / useDecryptPublicValuesWithProof. The proof option was removed.
  return useDecryptPublicValues({
    onSuccess: async () => {
      // TODO(zama-v4): removed in v4. Migrate to WrappersRegistry.listPairs / useListPairs / listPairsQueryOptions (or chain preset registryAddress for DefaultRegistryAddresses).
      const pairs = await sdk.registry.getTokenPairs();
      show(pairs);
    },
  });
}

function explain(error: any) {
  switch (error.code) {
    // TODO(zama-v4): NoCiphertextError was removed in v4. Replace with RelayerRequestFailedError / ZamaErrorCode.RelayerRequestFailed and check statusCode === 400 so you do not match every relayer failure.
    case ZamaErrorCode.NoCiphertext:
      // TODO(zama-v4): NoCiphertextError was removed in v4. Replace with RelayerRequestFailedError / ZamaErrorCode.RelayerRequestFailed and check statusCode === 400 so you do not match every relayer failure.
      throw new NoCiphertextError("none");
    default:
      // TODO(zama-v4): NoCiphertextError was removed in v4. Replace with RelayerRequestFailedError / ZamaErrorCode.RelayerRequestFailed and check statusCode === 400 so you do not match every relayer failure.
      return matchZamaError(error, { NO_CIPHERTEXT: () => "none" });
  }
}

// TODO(zama-v4): NoCiphertextError was removed in v4. Replace with RelayerRequestFailedError / ZamaErrorCode.RelayerRequestFailed and check statusCode === 400 so you do not match every relayer failure.
const isMissing = (error: any) => error.code === "NO_CIPHERTEXT";
