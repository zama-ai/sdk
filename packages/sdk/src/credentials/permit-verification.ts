import type {
  ParseSignedDecryptionPermitReturnType,
  ParseTransportKeyPairReturnType,
} from "@fhevm/sdk/actions/chain";
import type { RelayerSDK } from "../relayer/types";
import { ConfigurationError } from "../errors/relayer";
import { checksum } from "../schemas/primitives";
import type { PermissionScope } from "./storage-keys";
import type { Permission, SerializedPermit } from "./types";
import { normalizeAddresses } from "./utils";

/** A permit whose signature the FHE backend checked, with everything read from its signed message. */
export interface VerifiedSignedPermit {
  signedPermit: Extract<ParseSignedDecryptionPermitReturnType, { version: 1 }>;
  scope: PermissionScope;
  coverage: Omit<Permission, "serializedPermit">;
}

/**
 * Check the signature of `serializedPermit` for `transportKeyPair` through the FHE backend.
 * The check is local once the backend has initialized.
 *
 * @throws if the permit is not V1. {@link ConfigurationError}
 * @throws if the permit is malformed, is bound to another transport key, or its signature
 *   does not verify.
 */
export async function verifySignedPermit(
  relayer: RelayerSDK,
  serializedPermit: SerializedPermit,
  transportKeyPair: ParseTransportKeyPairReturnType,
): Promise<VerifiedSignedPermit> {
  const signedPermit = await relayer.parseSignedDecryptionPermit({
    serializedPermit,
    transportKeyPair,
  });
  if (signedPermit.version !== 1) {
    throw new ConfigurationError(
      `Expected a V1 signed permit, got version ${signedPermit.version}.`,
    );
  }
  const { message } = signedPermit.eip712;
  return {
    signedPermit,
    scope: {
      signerAddress: checksum(signedPermit.signerAddress),
      // The backend checks the signature against its own chain's EIP-712 domain.
      chainId: relayer.chain.id,
      delegatorAddress: checksum(signedPermit.encryptedDataOwnerAddress),
    },
    coverage: {
      keypairPublicKey: message.publicKey,
      contractAddresses: normalizeAddresses(message.contractAddresses),
      startTimestamp: Number(message.startTimestamp),
      durationDays: Number(message.durationDays),
    },
  };
}

export function sameScope(a: PermissionScope, b: PermissionScope): boolean {
  return (
    a.signerAddress === b.signerAddress &&
    a.chainId === b.chainId &&
    a.delegatorAddress === b.delegatorAddress
  );
}
