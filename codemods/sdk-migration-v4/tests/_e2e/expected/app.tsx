import {
  RelayerRequestFailedError,
  ZamaErrorCode,
  type DecryptPublicValuesWithProofResult,
} from "@zama-fhe/sdk";
import { useConfidentialBalances, useWrapperDiscovery, zamaQueryKeys } from "@zama-fhe/react-sdk";

export async function check(sdk: any, handle: any, erc20: any, err: any) {
  let result: DecryptPublicValuesWithProofResult | undefined;
  // TODO(zama-v4): decryptPublicValues now returns Record<EncryptedValue, ClearValue> directly. If you need decryptionProof or abiEncodedClearValues, switch to decryptPublicValuesWithProof / useDecryptPublicValuesWithProof.
  const cleared = await sdk.decryption.decryptPublicValues([handle]);
  // TODO(zama-v4): returns Address | null directly instead of { ..., isValid } | null. Remove isValid checks and property access.
  const wrapper = await sdk.registry.getConfidentialToken(erc20);
  if (
    err instanceof RelayerRequestFailedError ||
    err?.code === ZamaErrorCode.RelayerRequestFailed
  ) {
    return null;
  }
  return { result, cleared, wrapper };
}

export function View({ tokenAddress, addresses, account }: any) {
  const discovery = useWrapperDiscovery({ erc20Address: tokenAddress });
  // TODO(zama-v4): batch balance decryption no longer rejects when every token fails. Check errors in addition to catch/isError.
  const balances = useConfidentialBalances({ addresses, account });
  const key = zamaQueryKeys.wrappersRegistry.all;
  return { discovery, balances, key };
}
