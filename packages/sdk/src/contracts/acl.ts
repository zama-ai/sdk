import type { Address } from "viem";
import { aclAbi } from "../abi/acl.abi";

/**
 * Returns the contract config to delegate user decryption rights.
 *
 * @example
 * ```ts
 * const txHash = await signer.writeContract(
 *   delegateForUserDecryptionContract(aclAddress, delegateAddress, contractAddress, expirationDate),
 * );
 * ```
 */
export function delegateForUserDecryptionContract(
  aclAddress: Address,
  delegateAddress: Address,
  contractAddress: Address,
  expirationDate: bigint,
) {
  return {
    address: aclAddress,
    abi: aclAbi,
    functionName: "delegateForUserDecryption",
    args: [delegateAddress, contractAddress, expirationDate],
  } as const;
}

/**
 * Returns the contract config to revoke a user decryption delegation.
 *
 * @example
 * ```ts
 * const txHash = await signer.writeContract(
 *   revokeDelegationContract(aclAddress, delegateAddress, contractAddress),
 * );
 * ```
 */
export function revokeDelegationContract(
  aclAddress: Address,
  delegateAddress: Address,
  contractAddress: Address,
) {
  return {
    address: aclAddress,
    abi: aclAbi,
    functionName: "revokeDelegationForUserDecryption",
    args: [delegateAddress, contractAddress],
  } as const;
}

/**
 * Returns the contract config to invalidate every decryption signature signed
 * by `msg.sender` before `timestamp` (`0n` resolves to now on-chain).
 *
 * @example
 * ```ts
 * const txHash = await signer.writeContract(
 *   invalidateDecryptionSignaturesBeforeContract(aclAddress, 0n),
 * );
 * ```
 */
export function invalidateDecryptionSignaturesBeforeContract(
  aclAddress: Address,
  timestamp: bigint,
) {
  return {
    address: aclAddress,
    abi: aclAbi,
    functionName: "invalidateDecryptionSignaturesBefore",
    args: [timestamp],
  } as const;
}

/**
 * Returns the contract config to read the delegation expiry date.
 *
 * @example
 * ```ts
 * const expiry = await provider.readContract(
 *   getDelegationExpiryContract(aclAddress, delegatorAddress, delegateAddress, contractAddress),
 * );
 * ```
 */
export function getDelegationExpiryContract(
  aclAddress: Address,
  delegatorAddress: Address,
  delegateAddress: Address,
  contractAddress: Address,
) {
  return {
    address: aclAddress,
    abi: aclAbi,
    functionName: "getUserDecryptionDelegationExpirationDate",
    args: [delegatorAddress, delegateAddress, contractAddress],
  } as const;
}

/**
 * Returns the contract config to check if a specific handle is delegated.
 *
 * @example
 * ```ts
 * const isDelegated = await provider.readContract(
 *   isHandleDelegatedContract(aclAddress, delegatorAddress, delegateAddress, contractAddress, handle),
 * );
 * ```
 */
export function isHandleDelegatedContract(
  aclAddress: Address,
  delegatorAddress: Address,
  delegateAddress: Address,
  contractAddress: Address,
  handle: `0x${string}`,
) {
  return {
    address: aclAddress,
    abi: aclAbi,
    functionName: "isHandleDelegatedForUserDecryption",
    args: [delegatorAddress, delegateAddress, contractAddress, handle],
  } as const;
}

/**
 * Returns the contract config to check if an account holds persistent ACL access to a handle.
 *
 * @example
 * ```ts
 * const allowed = await provider.readContract(
 *   persistAllowedContract(aclAddress, handle, accountAddress),
 * );
 * ```
 */
export function persistAllowedContract(
  aclAddress: Address,
  handle: `0x${string}`,
  account: Address,
) {
  return {
    address: aclAddress,
    abi: aclAbi,
    functionName: "persistAllowed",
    args: [handle, account],
  } as const;
}
