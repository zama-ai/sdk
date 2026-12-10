import { isAddressEqual, type Address } from "viem";
import {
  ChainMismatchError,
  ConfigurationError,
  SignerNotConfiguredError,
  WalletAccountChangedError,
  WalletAccountNotReadyError,
} from "../errors";
import type { GenericProvider, GenericSigner, WalletAccount } from "../types";

/**
 * @throws if `actualAddress` is not `expectedAddress`. {@link WalletAccountChangedError}
 * @internal
 */
export function requireSameAccount(
  operation: string,
  expectedAddress: Address,
  actualAddress: Address,
): void {
  if (!isAddressEqual(actualAddress, expectedAddress)) {
    throw new WalletAccountChangedError({ operation, expectedAddress, actualAddress });
  }
}

/**
 * The signer's current wallet account, without the chain check, for layers that hold no
 * provider.
 *
 * @throws if no signer is configured. {@link SignerNotConfiguredError}
 * @throws if no wallet is connected. {@link WalletNotConnectedError}
 * @throws if the wallet's account is not ready. {@link WalletAccountNotReadyError}
 * @throws if `expected` is given and the wallet's account is not it.
 *   {@link WalletAccountChangedError}
 * @internal
 */
export function requireSignerAccount(
  operation: string,
  signer: GenericSigner | undefined,
  expected?: Address,
): WalletAccount {
  if (!signer) {
    throw new SignerNotConfiguredError(operation);
  }
  const account = signer.requireWalletAccount(operation);
  if (expected !== undefined) {
    requireSameAccount(operation, expected, account.address);
  }
  return account;
}

/**
 * Pre-flight guard for signer-required operations. Resolves the connected
 * wallet account (refreshing once if the signer reports it isn't ready) and
 * verifies the signer's chain matches the provider's.
 *
 * @throws if no signer is configured. {@link SignerNotConfiguredError}
 * @throws if no wallet is connected. {@link WalletNotConnectedError}
 * @throws if the wallet's account is still not ready after one refresh.
 *   {@link WalletAccountNotReadyError}
 * @throws if signer and provider are on different chains. {@link ChainMismatchError}
 * @throws if `expected` is given and the wallet's account is not it.
 *   {@link WalletAccountChangedError}
 * @internal
 */
export async function requireAlignedWalletAccount(
  operation: string,
  signer: GenericSigner | undefined,
  provider: GenericProvider,
  expected?: Address,
): Promise<WalletAccount> {
  if (!signer) {
    throw new SignerNotConfiguredError(operation);
  }
  let account: WalletAccount;
  try {
    account = signer.requireWalletAccount(operation);
  } catch (error) {
    if (!(error instanceof WalletAccountNotReadyError) || !signer.refreshWalletAccount) {
      throw error;
    }
    await signer.refreshWalletAccount();
    account = signer.requireWalletAccount(operation);
  }
  const providerChainId = await provider.getChainId();
  if (account.chainId !== providerChainId) {
    throw new ChainMismatchError({ operation, signerChainId: account.chainId, providerChainId });
  }
  if (expected !== undefined) {
    requireSameAccount(operation, expected, account.address);
  }
  return account;
}

/**
 * {@link requireAlignedWalletAccount}, plus a check that the wallet is on
 * `targetChainId` when one is given, so a write never lands on another chain.
 *
 * @internal
 */
export async function requireWriteChain(
  operation: string,
  signer: GenericSigner | undefined,
  provider: GenericProvider,
  targetChainId: number | undefined,
): Promise<WalletAccount> {
  const account = await requireAlignedWalletAccount(operation, signer, provider);
  if (targetChainId !== undefined && account.chainId !== targetChainId) {
    throw new ChainMismatchError({
      operation,
      signerChainId: account.chainId,
      // The alignment check above guarantees the signer's chain is the provider's chain.
      providerChainId: account.chainId,
      targetChainId,
    });
  }
  return account;
}

/**
 * Variant of {@link requireAlignedWalletAccount} that returns only the aligned
 * chain ID. Useful when a write path only needs to ensure signer/provider
 * coherence and doesn't otherwise consume the account.
 *
 * @internal
 */
export async function requireChainAlignment(
  operation: string,
  signer: GenericSigner | undefined,
  provider: GenericProvider,
): Promise<number> {
  return (await requireAlignedWalletAccount(operation, signer, provider)).chainId;
}

/**
 * For a provider bound to one chain: throws when a read asks for another, so
 * it never answers from the wrong chain.
 *
 * @internal
 */
export async function requireReadChain(
  adapter: string,
  chainId: number | undefined,
  getChainId: () => Promise<number>,
): Promise<void> {
  if (chainId === undefined) {
    return;
  }
  const current = await getChainId();
  if (current !== chainId) {
    throw new ConfigurationError(
      `${adapter} is bound to chain ${current} and cannot read chain ${chainId}; use a provider for that chain`,
    );
  }
}
