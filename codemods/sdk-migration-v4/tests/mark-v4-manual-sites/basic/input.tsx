import { Token } from "@zama-fhe/sdk";
import { useConfidentialBalances, useDecryptPublicValues } from "@zama-fhe/react-sdk";

export async function run(sdk: any, tokens: any[], delegatorAddress: any, handle: any) {
  const pub = await sdk.decryption.decryptPublicValues([handle]);
  const delegated = await Token.batchDecryptBalancesAs(sdk, tokens, { delegatorAddress });
  return { pub, delegated };
}

export function Panel({ addresses, account }: { addresses: any[]; account: any }) {
  const { data } = useConfidentialBalances({ addresses, account });
  const { mutate } = useDecryptPublicValues();
  return { data, mutate };
}
