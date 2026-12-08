import type {
  ParseSignedDecryptionPermitReturnType,
  ParseTransportKeyPairReturnType,
} from "@fhevm/sdk/actions/chain";
import { InvalidTransportKeyPairError, PermitCheckUnavailableError } from "../errors/credential";
import type { RelayerSDK } from "../relayer/types";
import { checksum } from "../schemas/primitives";
import { isInvalidTransportKeyPairMessage } from "../utils/error";
import type { PermissionScope } from "./storage-keys";
import type {
  Permission,
  PermissionV1,
  PermissionV2,
  SerializedPermit,
  StoredTransportKeyPair,
} from "./types";
import { normalizeAddresses } from "./utils";

/** A permit whose signature the FHE backend checked, with everything read from its signed message. */
export interface VerifiedSignedPermit {
  signedPermit: ParseSignedDecryptionPermitReturnType;
  scope: PermissionScope;
  coverage: Omit<PermissionV1, "serializedPermit"> | Omit<PermissionV2, "serializedPermit">;
}

/**
 * Check the signature of `serializedPermit` for `transportKeyPair` through the FHE backend.
 * The check is local once the backend has initialized.
 *
 * A V2 permit does not sign its delegator: the backend takes it from
 * `serializedPermit.delegatorAddress`, so the returned scope's delegator is unsigned for V2.
 *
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
  const scope: PermissionScope = {
    signerAddress: checksum(signedPermit.signerAddress),
    // The backend checks the signature against its own chain's EIP-712 domain.
    chainId: relayer.chain.id,
    delegatorAddress: checksum(signedPermit.encryptedDataOwnerAddress),
  };
  if (signedPermit.version === 1) {
    const { message } = signedPermit.eip712;
    return {
      signedPermit,
      scope,
      coverage: {
        version: 1,
        keypairPublicKey: message.publicKey,
        contractAddresses: normalizeAddresses(message.contractAddresses),
        startTimestamp: Number(message.startTimestamp),
        durationDays: Number(message.durationDays),
      },
    };
  }
  const { message } = signedPermit.eip712;
  return {
    signedPermit,
    scope,
    coverage: {
      version: 2,
      keypairPublicKey: message.publicKey,
      contractAddresses: normalizeAddresses(message.allowedContracts),
      startTimestamp: Number(message.startTimestamp),
      durationSeconds: Number(message.durationSeconds),
    },
  };
}

function sameScope(a: PermissionScope, b: PermissionScope): boolean {
  return (
    a.signerAddress === b.signerAddress &&
    a.chainId === b.chainId &&
    a.delegatorAddress === b.delegatorAddress
  );
}

/**
 * Parse `keypair` through the FHE backend, typing a rejection of the key pair itself.
 *
 * @throws if the FHE backend rejects `keypair`. {@link InvalidTransportKeyPairError}
 */
export async function parseStoredTransportKeyPair(
  relayer: RelayerSDK,
  keypair: StoredTransportKeyPair,
): Promise<ParseTransportKeyPairReturnType> {
  try {
    return await relayer.parseTransportKeyPair(keypair);
  } catch (error) {
    if (error instanceof Error && isInvalidTransportKeyPairMessage(error.message)) {
      throw new InvalidTransportKeyPairError(error.message, { cause: error });
    }
    throw error;
  }
}

/**
 * Stored permits of `scope` whose signature checks out for `keypair` and whose signed message
 * names `scope`, with coverage read from that message. Permits that fail are left out.
 *
 * @throws if the FHE backend rejects `keypair`. {@link InvalidTransportKeyPairError}
 * @throws if the FHE backend cannot run the check. {@link PermitCheckUnavailableError}
 */
export async function checkStoredPermits(
  relayer: RelayerSDK,
  scope: PermissionScope,
  keypair: StoredTransportKeyPair,
  permissions: readonly Permission[],
): Promise<Permission[]> {
  if (permissions.length === 0) {
    return [];
  }
  if (relayer.chain.id !== scope.chainId) {
    throw new PermitCheckUnavailableError(
      `Stored permits for chain ${scope.chainId} cannot be checked with the FHE backend of ` +
        `chain ${relayer.chain.id}. Nothing was signed or removed.`,
    );
  }
  let transportKeyPair: ParseTransportKeyPairReturnType;
  try {
    // Init must settle before the checks below, so a rejection from one is about its permit.
    [, transportKeyPair] = await Promise.all([
      relayer.initPermitVerification(),
      relayer.parseTransportKeyPair(keypair),
    ]);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (isInvalidTransportKeyPairMessage(reason)) {
      throw new InvalidTransportKeyPairError(reason, { cause: error });
    }
    throw new PermitCheckUnavailableError(
      `Stored permits cannot be checked, so nothing was signed or removed: ${reason}`,
      { cause: error },
    );
  }
  const results = await Promise.all(
    permissions.map(async ({ serializedPermit }): Promise<Permission | null> => {
      try {
        const signed = await verifySignedPermit(relayer, serializedPermit, transportKeyPair);
        return sameScope(signed.scope, scope) ? { serializedPermit, ...signed.coverage } : null;
      } catch {
        return null;
      }
    }),
  );
  return results.filter((p) => p !== null);
}
