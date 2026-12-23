import { NoCiphertextError, Token } from "@zama-fhe/sdk";

export async function readBalances(tokens: Token[], sdk: any, handle: any, err: unknown) {
  // 残高を読み取る 🔐
  // TODO(zama-v4): batch balance decryption no longer rejects when every token fails. Check errors in addition to catch/isError.
  const balances = await Token.batchBalancesOf(tokens);
  // TODO(zama-v4): NoCiphertextError was removed in v4. Replace with RelayerRequestFailedError / ZamaErrorCode.RelayerRequestFailed and check statusCode === 400 so you do not match every relayer failure.
  if (err instanceof NoCiphertextError) {
    // TODO(zama-v4): decryptPublicValues now returns Record<EncryptedValue, ClearValue> directly. If you need decryptionProof or abiEncodedClearValues, switch to decryptPublicValuesWithProof / useDecryptPublicValuesWithProof. The proof option was removed.
    const cleared = await sdk.decryption.decryptPublicValues([handle]);
    return { balances, cleared };
  }
  return { balances };
}
