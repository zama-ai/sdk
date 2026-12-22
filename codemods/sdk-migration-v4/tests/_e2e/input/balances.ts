import { NoCiphertextError, Token } from "@zama-fhe/sdk";

export async function readBalances(tokens: Token[], sdk: any, handle: any, err: unknown) {
  // 残高を読み取る 🔐
  const balances = await Token.batchBalancesOf(tokens);
  if (err instanceof NoCiphertextError) {
    const cleared = await sdk.decryption.decryptPublicValues([handle]);
    return { balances, cleared };
  }
  return { balances };
}
