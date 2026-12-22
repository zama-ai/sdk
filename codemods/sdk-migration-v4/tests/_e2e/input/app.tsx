import {
  NoCiphertextError,
  ZamaErrorCode,
  type DecryptPublicValuesResult,
} from "@zama-fhe/sdk";
import {
  useConfidentialBalances,
  useWrapperDiscovery,
  zamaQueryKeys,
} from "@zama-fhe/react-sdk";

export async function check(sdk: any, handle: any, erc20: any, err: any) {
  let result: DecryptPublicValuesResult | undefined;
  const cleared = await sdk.decryption.decryptPublicValues([handle], { proof: false });
  const wrapper = await sdk.registry.getConfidentialTokenAddress(erc20);
  if (err instanceof NoCiphertextError || err?.code === ZamaErrorCode.NoCiphertext) {
    return null;
  }
  return { result, cleared, wrapper };
}

export function View({ tokenAddress, addresses, account }: any) {
  const discovery = useWrapperDiscovery({ tokenAddress });
  const balances = useConfidentialBalances({ addresses, account });
  const key = zamaQueryKeys.wrapperDiscovery.all;
  return { discovery, balances, key };
}
