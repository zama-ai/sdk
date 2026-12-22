import { Token } from "@zama-fhe/sdk";
import { useConfidentialBalances, useDecryptPublicValues } from "@zama-fhe/react-sdk";

export async function run(sdk: any, tokens: any[], delegatorAddress: any, handle: any) {
  // TODO(zama-v4): decryptPublicValues now returns Record<EncryptedValue, ClearValue> directly. If you need decryptionProof or abiEncodedClearValues, switch to decryptPublicValuesWithProof / useDecryptPublicValuesWithProof. The proof option was removed.
  const pub = await sdk.decryption.decryptPublicValues([handle]);
  // TODO(zama-v4): batchDecryptBalancesAs now returns { results, errors } instead of a Map (onError removed) and no longer rejects when a token fails. Check errors instead of catch/isError.
  const delegated = await Token.batchDecryptBalancesAs(tokens, { delegatorAddress });
  return { pub, delegated };
}

export function Panel({ addresses, account }: { addresses: any[]; account: any }) {
  // TODO(zama-v4): batch balance decryption no longer rejects when every token fails. Check errors in addition to catch/isError.
  const { data } = useConfidentialBalances({ addresses, account });
  // TODO(zama-v4): decryptPublicValues now returns Record<EncryptedValue, ClearValue> directly. If you need decryptionProof or abiEncodedClearValues, switch to decryptPublicValuesWithProof / useDecryptPublicValuesWithProof. The proof option was removed.
  const { mutate } = useDecryptPublicValues();
  return { data, mutate };
}
