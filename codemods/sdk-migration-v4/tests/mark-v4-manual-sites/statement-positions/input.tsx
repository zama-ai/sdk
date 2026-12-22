import { NoCiphertextError, Token, ZamaErrorCode, matchZamaError } from "@zama-fhe/sdk";
import {
  useConfidentialBalances as useBalances,
  useDecryptPublicValues,
} from "@zama-fhe/react-sdk";
import { confidentialBalancesQueryOptions } from "@zama-fhe/sdk/query";

export const options = confidentialBalancesQueryOptions(sdk, config);

const both = [sdk.decryption.decryptPublicValues([handle]), Token.batchBalancesOf(tokens)];
const { batchBalancesOf } = Token;
let missing: NoCiphertextError;

class Reader {
  pending = sdk.decryption.decryptPublicValues([handle]);
}

async function total(tokens: Token[]) {
  // 残高を合計する 🔐
  for (const value of (await Token.batchBalancesOf(tokens)).results.values()) {
    add(value);
  }
}

function Panel() {
  return useDecryptPublicValues({
    onSuccess: async () => {
      const pairs = await sdk.registry.getTokenPairs();
      show(pairs);
    },
  });
}

function explain(error: any) {
  switch (error.code) {
    case ZamaErrorCode.NoCiphertext:
      throw new NoCiphertextError("none");
    default:
      return matchZamaError(error, { NO_CIPHERTEXT: () => "none" });
  }
}

const isMissing = (error: any) => error.code === "NO_CIPHERTEXT";
