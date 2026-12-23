import {
  NoCiphertextError,
  ZamaErrorCode,
  type DecryptPublicValuesWithProofResult,
} from "@zama-fhe/sdk";
import { useConfidentialBalances, useWrapperDiscovery, zamaQueryKeys } from "@zama-fhe/react-sdk";

export async function check(sdk: any, handle: any, erc20: any, err: any) {
  let result: DecryptPublicValuesWithProofResult | undefined;
  // TODO(zama-v4): decryptPublicValues now returns Record<EncryptedValue, ClearValue> directly. If you need decryptionProof or abiEncodedClearValues, switch to decryptPublicValuesWithProof / useDecryptPublicValuesWithProof. The proof option was removed.
  const cleared = await sdk.decryption.decryptPublicValues([handle]);
  // TODO(zama-v4): getConfidentialToken / getUnderlyingToken return Address | null directly, and replace getConfidentialTokenAddress / getTokenAddress, which returned [isValid, Address]. Remove tuple destructuring, isValid checks and property access.
  const wrapper = await sdk.registry.getConfidentialToken(erc20);
  // TODO(zama-v4): NoCiphertextError was removed in v4. Replace with RelayerRequestFailedError / ZamaErrorCode.RelayerRequestFailed and check statusCode === 400 so you do not match every relayer failure.
  if (err instanceof NoCiphertextError || err?.code === ZamaErrorCode.NoCiphertext) {
    return null;
  }
  return { result, cleared, wrapper };
}

export function View({ tokenAddress, erc20Address, addresses, account }: any) {
  const discovery = useWrapperDiscovery({ erc20Address });
  // TODO(zama-v4): batch balance decryption no longer rejects when every token fails. Check errors in addition to catch/isError.
  const balances = useConfidentialBalances({ addresses, account });
  const key = zamaQueryKeys.wrappersRegistry.all;
  return { discovery, balances, key };
}
