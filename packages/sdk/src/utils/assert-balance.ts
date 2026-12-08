import type { Address } from "viem";
import { getAddress } from "viem";
import {
  BalanceCheckUnavailableError,
  InsufficientConfidentialBalanceError,
  ZamaError,
} from "../errors";

/**
 * Pre-flight for a write that would silently move zero on a short balance:
 * decrypt `account`'s balance on `tokenAddress` and throw if it is below
 * `amount`. Decrypting can
 * prompt for a permit signature when none is cached. A failure that is not
 * already a typed SDK error surfaces as {@link BalanceCheckUnavailableError}.
 *
 * @internal
 */
export async function assertConfidentialBalance(params: {
  tokenAddress: Address;
  amount: bigint;
  account: Address;
  readBalance: (owner: Address) => Promise<bigint>;
}): Promise<void> {
  const { tokenAddress, amount, account, readBalance } = params;
  if (amount === 0n) {
    return;
  }

  let balance: bigint;
  try {
    balance = await readBalance(getAddress(account));
  } catch (error) {
    if (error instanceof ZamaError) {
      throw error;
    }
    throw new BalanceCheckUnavailableError(`Balance validation failed (token: ${tokenAddress})`, {
      cause: error,
    });
  }

  if (balance < amount) {
    throw new InsufficientConfidentialBalanceError(
      `Insufficient confidential balance: requested ${amount}, available ${balance} (token: ${tokenAddress})`,
      { requested: amount, available: balance, token: tokenAddress },
    );
  }
}
