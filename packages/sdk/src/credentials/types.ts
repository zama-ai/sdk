import type { Address, Hex } from "viem";
import type { ChecksummedAddress } from "../schemas/primitives";
import type { WildcardPermit } from "./utils";

/**
 * Serialized transport key pair: ML-KEM public + private key as hex, the shape
 * we persist and hand to the decrypt path. Mirrors `@fhevm/sdk`'s
 * `serializeTransportKeyPair` output; the private half is plaintext, so treat it
 * as sensitive.
 */
export interface SerializedTransportKeyPair {
  /** ML-KEM public key, hex-encoded. */
  publicKey: Hex;
  /** ML-KEM private key, hex-encoded (plaintext, so treat as sensitive). */
  privateKey: Hex;
  /**
   * The TKMS version the key pair was generated under, passed back to
   * `parseTransportKeyPair` so the private key deserializes under the right
   * version after a KMS/TKMS rotation. Optional, since key pairs serialized before
   * this tag existed carry none.
   */
  tkmsVersion?: string;
}

/**
 * Persisted transport key pair entry with a bounded lifetime.
 *
 * The shape mirrors {@link StoredTransportKeyPairSchema}. A `.test-d.ts` guard
 * asserts the two stay in sync, so the schema can remain an internal detail.
 *
 * @internal
 */
export interface StoredTransportKeyPair {
  publicKey: Hex;
  privateKey: Hex;
  createdAt: number;
  expiresAt: number;
  /** TKMS version the key pair was generated under; see {@link SerializedTransportKeyPair.tkmsVersion}. */
  tkmsVersion?: string;
}

/** EIP-712 typed-data payload carried by a {@link SerializedPermit}. */
export interface SerializedPermitEip712 {
  /** EIP-712 domain separator fields. */
  domain: Record<string, unknown>;
  /** Name of the primary type being signed. */
  primaryType?: string;
  /** EIP-712 type definitions keyed by type name. */
  types: Record<string, { name: string; type: string }[]>;
  /** The typed-data message being signed. */
  message: Record<string, unknown>;
}

/**
 * The reusable serialized `@fhevm/sdk` decryption permit persisted inside a
 * {@link Permission}, passed verbatim to `parseSignedDecryptionPermit`.
 *
 * Mirrors {@link SerializedPermitSchema}; kept in sync by a `.test-d.ts` guard.
 */
export interface SerializedPermit {
  /** Serialization format version. */
  version: number;
  /** The EIP-712 typed data that was signed. */
  eip712: SerializedPermitEip712;
  /** The signer's EIP-712 signature, hex-encoded. */
  signature: Hex;
  /** Address that produced the signature. */
  signerAddress: ChecksummedAddress;
  /**
   * V2 (unified) permits only — delegation is metadata alongside the signed
   * message, not part of it. Absent for V1 (where delegation lives inside
   * `eip712.message`) and for a non-delegated V2 permit.
   */
  delegatorAddress?: ChecksummedAddress;
}

/** Fields shared by every permit version, regardless of shape. */
export interface PermissionBase {
  /** Public key of the transport key pair this permit is bound to, hex-encoded. */
  keypairPublicKey: Hex;
  /**
   * Contract addresses this permit grants decrypt access to. Never empty for
   * a V1 permit; an empty list on a V2 permit is a wildcard — see {@link PermissionV2}.
   */
  contractAddresses: ChecksummedAddress[];
  /** The signed serialized permit. */
  serializedPermit: SerializedPermit;
  /** Unix timestamp (seconds) when the permit becomes valid. */
  startTimestamp: number;
}

/** A V1 ("legacy") permit — always scoped to a specific, non-empty contract list. */
export interface PermissionV1 extends PermissionBase {
  /** Discriminant identifying this as a {@link PermissionV1}. */
  version: 1;
  /** Validity window length in days from {@link PermissionBase.startTimestamp}. */
  durationDays: number;
}

/**
 * A V2 (unified) permit. `contractAddresses: []` is a *wildcard* (permissive)
 * permit — it covers every contract, not zero.
 */
export interface PermissionV2 extends PermissionBase {
  /** Discriminant identifying this as a {@link PermissionV2}. */
  version: 2;
  /** Validity window length in seconds from {@link PermissionBase.startTimestamp}. */
  durationSeconds: number;
}

/**
 * A signed EIP-712 permit binding a signer (and optional delegator) to a set of
 * contract addresses for a bounded time window. Wraps the serialized `@fhevm/sdk`
 * permit ({@link SerializedPermit}) alongside the scope/coverage metadata the
 * permission store indexes on.
 *
 * Discriminated by `version`: {@link PermissionV1} or {@link PermissionV2}.
 * Mirrors {@link PermissionSchema}; kept in sync by a `.test-d.ts` guard.
 */
export type Permission = PermissionV1 | PermissionV2;

/**
 * Credentials resolved for a decrypt operation: the transport key pair plus the
 * permits covering the requested contracts. A live, in-memory bundle, not a
 * storage record. {@link resolvePermit} extracts one {@link ResolvedPermit} from
 * it per contract.
 */
export interface SerializedTransportKeyPairWithPermissions {
  readonly keypair: SerializedTransportKeyPair;
  readonly permissions: readonly Permission[];
}

/**
 * Offline `preparePermit` / `batchPreparePermits` request: `grantPermit`'s
 * parameters split around the wallet signature. `signer` and `delegator` are
 * explicit addresses, not read from a connected wallet: preparing works
 * without a configured signer, which is the point of the offline flow.
 */
export interface PreparePermitRequest {
  /** Address that will sign the returned EIP-712 typed data. */
  signer: Address;
  /**
   * Contract addresses to authorize, or {@link WildcardPermit} to request a
   * V2 permit covering every contract. `preparePermit` caps this at
   * {@link MAX_CONTRACTS_PER_PERMIT}; `batchPreparePermits` chunks past it.
   * Ignored (and unchecked) when requesting a wildcard.
   */
  contracts: readonly Address[] | WildcardPermit;
  /** Delegator address, for a delegated permit. Omit for a self permit. */
  delegator?: Address;
  /** Permit validity window in days. Defaults to the SDK's configured `permitTTL`. */
  durationDays?: number;
}

/**
 * Offline permit flow, phase 1 output: the unsigned EIP-712 typed data
 * {@link registerPermit} needs to verify and persist the signature an
 * out-of-process signer returns for it.
 *
 * Deliberately minimal: `chainId`, `contracts`, `startTimestamp`,
 * `durationDays`/`durationSeconds`, and the transport public key are all
 * readable off {@link PreparedPermitBase.eip712}'s `domain`/`message` directly
 * (and, once registered, off the signature-verified payload). Carrying
 * separate top-level copies would only create two sources of truth that could
 * disagree. Read them from `eip712` for display/logging use.
 *
 * Discriminated by `version`: {@link PreparedPermitV1} (protocol ≤0.13) or
 * {@link PreparedPermitV2} (protocol ≥0.14, unified/wildcard). JSON-safe, so it
 * ships across a process boundary as-is.
 */
export type PreparedPermit = PreparedPermitV1 | PreparedPermitV2;

/** Fields shared by every prepared-permit version. */
export interface PreparedPermitBase {
  /** The EIP-712 typed data to sign with `eth_signTypedData_v4`. */
  eip712: SerializedPermitEip712;
  /** Address expected to sign {@link eip712}. */
  signerAddress: ChecksummedAddress;
}

/** A V1 ("legacy") prepared permit. Delegation, if any, lives inside `eip712.message`. */
export interface PreparedPermitV1 extends PreparedPermitBase {
  /** Discriminant identifying this as a {@link PreparedPermitV1}. */
  version: 1;
}

/**
 * A V2 (unified) prepared permit. V2 delegation is post-sign metadata, not
 * part of the signed message, so a delegated request carries it here instead
 * of inside `eip712.message`.
 */
export interface PreparedPermitV2 extends PreparedPermitBase {
  /** Discriminant identifying this as a {@link PreparedPermitV2}. */
  version: 2;
  /** Delegator address, for a delegated permit. Absent for a self permit. */
  delegatorAddress?: ChecksummedAddress;
}

/** A {@link PreparedPermit} together with the signature to register it with. */
export interface SignedPreparedPermit {
  /** Payload from `sdk.offline.preparePermit` or `batchPreparePermits`. */
  prepared: PreparedPermit;
  /** `eth_signTypedData_v4` signature over `prepared.eip712`. */
  signature: Hex;
}

export interface GrantPermitOptions {
  /** The wallet account the caller resolved; permits are granted only while the wallet is on it. */
  signer: Address;
  /** Grant a delegated permit to decrypt this account's values instead of the signer's own. */
  delegator?: Address;
}

export interface RecoverPermitsOptions extends GrantPermitOptions {
  /**
   * Signatures of the permits the failed decrypt used. Omitted or empty makes recovery
   * unconditional.
   */
  staleSignatures?: readonly Hex[];
}
