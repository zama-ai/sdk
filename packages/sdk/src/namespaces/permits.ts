import { getAddress, type Address, type Hex } from "viem";
import type { CredentialService } from "../credentials/credential-service";
import type { PreparedPermit, SignedPreparedPermit } from "../credentials/types";
import type { WildcardPermit } from "../credentials/utils";
import { requireConfigured } from "../errors";
import type { PermitOperation, ZamaSDKEventInput } from "../events/sdk-events";
import { ZamaSDKEvents } from "../events/sdk-events";
import { checksum } from "../schemas/primitives";
import type { CachingService } from "../services/caching-service";
import type { DelegationService } from "../services/delegation-service";
import type { GenericLogger, GenericProvider, GenericSigner, TransactionResult } from "../types";
import { swallow } from "../utils";
import { requireAlignedWalletAccount } from "../utils/alignment";

/**
 * Public namespace for permit and transport-key-pair management.
 *
 * Exposed as `sdk.permits`. Owns the SDK-level guards (chain alignment, empty-array
 * short-circuit, decrypt-cache invalidation) and delegates the actual work to the
 * internal {@link CredentialService}.
 *
 * The namespace is named `permits` because the user-facing concept is the signed-permit
 * store. The transport key pair is invisible plumbing: there is no `getTransportKeyPair()`
 * surfaced; the key pair exists to sign permits and is created automatically when needed.
 * {@link clear} wipes both the permit store and the transport key pair (permits
 * cascade-delete with the key pair).
 *
 * When `transportKeyPairScope` is configured (opt-in shared-tenant scope for B2B2C/WaaS
 * operators), {@link clear} and {@link revokePermits} stay signer-level only: they never
 * touch the shared key pair. {@link revokeTransportKeyPair} is the distinct,
 * operator-level operation for that.
 */
export class Permits {
  readonly #signer: GenericSigner | undefined;
  readonly #provider: GenericProvider;
  readonly #cachingService: CachingService;
  readonly #credentialService: CredentialService | undefined;
  readonly #delegationService: DelegationService;
  readonly #logger: GenericLogger;
  readonly #emitEvent: (input: ZamaSDKEventInput) => void;

  /** @internal */
  constructor(opts: {
    signer: GenericSigner | undefined;
    provider: GenericProvider;
    cachingService: CachingService;
    credentialService: CredentialService | undefined;
    delegationService: DelegationService;
    logger: GenericLogger;
    emitEvent: (input: ZamaSDKEventInput) => void;
  }) {
    this.#signer = opts.signer;
    this.#provider = opts.provider;
    this.#cachingService = opts.cachingService;
    this.#credentialService = opts.credentialService;
    this.#delegationService = opts.delegationService;
    this.#logger = opts.logger;
    this.#emitEvent = opts.emitEvent;
  }

  #requireSigner(operation: string): GenericSigner {
    return requireConfigured(this.#signer, operation);
  }

  #requireCredentialService(operation: string): CredentialService {
    return requireConfigured(this.#credentialService, operation);
  }

  /**
   * Emit a {@link ZamaSDKEvents.PermitError} event for a pre-flight guard
   * failure (no signer/CredentialService configured, chain mismatch) and
   * rethrow the same error unchanged. These guards run in this namespace
   * layer, before {@link CredentialService} (and its own equivalent choke
   * point) is ever reached, so without this they'd be invisible to `onEvent`
   * regardless of what CredentialService itself emits.
   *
   * Only for the pre-flight guards below: never wrap a delegated
   * `CredentialService` call in this, since that call already emits
   * internally on failure; doing it here too would double-emit.
   */
  #failPermit(operation: PermitOperation, error: unknown): never {
    this.#emitEvent({
      type: ZamaSDKEvents.PermitError,
      operation,
      error: error instanceof Error ? error : new Error(String(error)),
    });
    throw error;
  }

  /**
   * Sign and store an EIP-712 permit authorizing direct decryption for the
   * given contract addresses.
   *
   * Idempotent: if a permit covering the requested set already exists, no
   * wallet prompt occurs. Otherwise the SDK chunks the uncovered subset into
   * groups of ≤10 contracts and prompts once per chunk; partial mid-flight
   * rejection is preserved (already-signed chunks are persisted before the
   * next prompt).
   *
   * Pass {@link WILDCARD_PERMIT} instead of an address list to request a V2
   * permissive permit covering every contract, present and future. It is an
   * explicit opt-in, not something a large address list implies. A stolen
   * wildcard permit decrypts anything the signer owns until it expires, so
   * prefer a specific contract list unless the caller genuinely needs
   * unbounded coverage.
   *
   * Stored permits are checked like in {@link hasPermit}. When that check cannot run,
   * the call throws instead of prompting for a new signature.
   *
   * @param contracts - Contract addresses to authorize, or {@link WILDCARD_PERMIT}.
   * @throws if `transportKeyPairDerivationSecret` is configured and the keypair fails to wrap or
   *   unwrap. {@link KeyWrappingError}
   * @throws if the stored permits cannot be checked, for example when the FHE backend fails to
   *   initialize. Nothing is signed. {@link PermitCheckUnavailableError}
   * @throws if the FHE backend rejects the transport key pair. The key pair is evicted, so the
   *   next call generates a new one. {@link InvalidTransportKeyPairError}
   * @throws if the wallet switches account before a permit is signed.
   *   {@link WalletAccountChangedError}
   */
  async grantPermit(contracts: Address[] | WildcardPermit): Promise<void> {
    return this.#grantPermit(contracts);
  }

  /**
   * {@link grantPermit} for `account`, the wallet account the caller resolved earlier.
   *
   * @throws if the wallet's account is not `account`. {@link WalletAccountChangedError}
   * @internal
   */
  async grantPermitForAccount(contracts: Address[], account: Address): Promise<void> {
    return this.#grantPermit(contracts, account);
  }

  async #grantPermit(contracts: Address[] | WildcardPermit, expected?: Address): Promise<void> {
    if (Array.isArray(contracts) && contracts.length === 0) {
      return;
    }
    const { service, walletAddress } = await this.#prepareGrant("grantPermit", expected);
    await service.grantPermit(contracts, { signer: walletAddress });
  }

  /**
   * Sign and store an EIP-712 delegation permit authorizing decryption on
   * behalf of `delegator`. Same idempotence/chunking/wildcard semantics as
   * {@link grantPermit}.
   *
   * @param delegator - The address that delegated decryption rights to the connected signer.
   * @param contracts - Contract addresses to authorize, or {@link WILDCARD_PERMIT}.
   * @throws if `transportKeyPairDerivationSecret` is configured and the keypair fails to wrap or
   *   unwrap. {@link KeyWrappingError}
   * @throws if the stored permits cannot be checked, for example when the FHE backend fails to
   *   initialize. Nothing is signed. {@link PermitCheckUnavailableError}
   * @throws if the FHE backend rejects the transport key pair. The key pair is evicted, so the
   *   next call generates a new one. {@link InvalidTransportKeyPairError}
   * @throws if the wallet switches account before a permit is signed.
   *   {@link WalletAccountChangedError}
   */
  async grantDelegationPermit(
    delegator: Address,
    contracts: Address[] | WildcardPermit,
  ): Promise<void> {
    if (Array.isArray(contracts) && contracts.length === 0) {
      return;
    }
    const { service, walletAddress } = await this.#prepareGrant("grantDelegationPermit");
    await service.grantPermit(contracts, { signer: walletAddress, delegator });
  }

  async #prepareGrant(
    operation: PermitOperation,
    expected?: Address,
  ): Promise<{ service: CredentialService; walletAddress: Address }> {
    try {
      const service = this.#requireCredentialService(operation);
      const account = await requireAlignedWalletAccount(
        operation,
        this.#signer,
        this.#provider,
        expected,
      );
      return { service, walletAddress: account.address };
    } catch (error) {
      return this.#failPermit(operation, error);
    }
  }

  /**
   * Is there a stored permit covering `contracts`? No wallet prompt, no transport key pair
   * generation.
   *
   * @remarks
   * The FHE backend checks each stored permit's signature. The first check initializes the
   * backend, which reads the chain's protocol context and loads the decryption WASM module;
   * later checks run locally. Stored permits that are expired, bound to another key pair, or
   * fail the check are removed.
   *
   * Returns `false` when no signer is configured, when `transportKeyPairDerivationSecret`
   * is configured and the stored keypair fails to unwrap, or when the FHE backend rejects the
   * stored transport key pair. A rejected key pair is evicted, so the next grant generates a
   * new one.
   *
   * @param contracts - Contract addresses to check, or {@link WILDCARD_PERMIT} to ask whether a
   *   usable wildcard permit is stored. Contract-scoped permits never satisfy
   *   {@link WILDCARD_PERMIT}, however many contracts they cover.
   * @throws if the FHE backend cannot check the stored permits. Nothing is removed.
   *   {@link PermitCheckUnavailableError}
   * @throws if the backing storage fails.
   */
  async hasPermit(contracts: Address[] | WildcardPermit): Promise<boolean> {
    if (!this.#credentialService) {
      return false;
    }
    return this.#credentialService.hasPermit(contracts);
  }

  /**
   * Same check as {@link hasPermit}, for a delegation permit. Reports no permit when the stored
   * keypair fails to unwrap or the FHE backend rejects it, in which case it is evicted.
   *
   * Checks only the stored permit, not the on-chain delegation: a `true` result does not mean
   * `delegator` still delegates to the connected signer.
   *
   * @param delegator - The address that delegated decryption rights to the connected signer.
   * @param contracts - Contract addresses to check, or {@link WILDCARD_PERMIT} to ask whether a
   *   usable wildcard delegation permit for `delegator` is stored.
   * @returns `true` if stored delegation permits for `delegator` cover all requested contracts,
   *   or, for {@link WILDCARD_PERMIT}, if one of them is a wildcard permit.
   * @throws if the FHE backend cannot check the stored permits. Nothing is removed.
   *   {@link PermitCheckUnavailableError}
   * @throws if the backing storage fails.
   */
  async hasDelegationPermit(
    delegator: Address,
    contracts: Address[] | WildcardPermit,
  ): Promise<boolean> {
    if (!this.#credentialService) {
      return false;
    }
    return this.#credentialService.hasPermit(contracts, delegator);
  }

  /**
   * Best-effort transport-key-pair prefetch for the connected signer.
   *
   * Optional latency optimization: decrypt and permit flows remain correct
   * without it because they lazily create the transport key pair when needed.
   *
   * Silent no-op when no signer is configured or no wallet account is
   * available. The transport key pair is generated through the relayer dispatcher's
   * currently active chain: see {@link LifecycleService}, which calls
   * `switchChain` before fanning the wallet-account change out to listeners,
   * so any downstream caller (including React adapters) observes the
   * dispatcher on the wallet chain by the time it invokes warmup.
   *
   * Not for pre-warming a shared `transportKeyPairScope`: this call's wallet-account
   * precondition doesn't conceptually apply to a scope-wide key, and would silently
   * no-op precisely when an operator is most likely to be calling it (no end-user
   * connected yet). Use {@link warmTransportKeyPairScope} instead.
   *
   * @throws if `transportKeyPairDerivationSecret` is configured and the keypair fails to wrap or
   *   unwrap. {@link KeyWrappingError}
   */
  async warmTransportKeyPair(): Promise<void> {
    const service = this.#credentialService;
    if (!service) {
      return;
    }
    const account = this.#signer?.walletAccount.getSnapshot();
    if (!account) {
      return;
    }
    await service.warmTransportKeyPair(account.address);
  }

  /**
   * Single-permit form of {@link batchRegisterPermits}.
   *
   * @param prepared - The payload `sdk.offline.preparePermit` returned.
   * @param signature - The `eth_signTypedData_v4` signature over `prepared.eip712`.
   *   V2 permits also accept a variable-length ERC-1271 (smart-wallet) blob.
   * @throws everything {@link batchRegisterPermits} throws, for this one permit.
   */
  registerPermit(prepared: PreparedPermit, signature: Hex): Promise<void> {
    return this.batchRegisterPermits([{ prepared, signature }]);
  }

  /**
   * Offline permit flow, phase 2: verify and persist the signatures an
   * out-of-process signer produced for `sdk.offline.batchPreparePermits`
   * payloads. Every permit is verified before any is persisted, so a permit
   * that fails verification leaves the store untouched. Persisting is
   * best-effort: a failed store write is logged, not thrown.
   *
   * No wallet account required: each permit is scoped by `prepared.signerAddress`
   * (and `prepared.delegatorAddress`, if present), not a connected signer.
   *
   * Stops at the first permit that fails verification. With more than one
   * permit, the error message is prefixed with that permit's position
   * (`permits[i]: …`).
   *
   * @param permits - Each `sdk.offline.batchPreparePermits` payload paired with the
   *   `eth_signTypedData_v4` signature over its `eip712` (V2 permits also accept a
   *   variable-length ERC-1271 smart-wallet blob).
   * @throws if `permits` is empty, or a `prepared` doesn't match the `PreparedPermit`
   *   shape (e.g. it crossed a process boundary and was corrupted). {@link ConfigurationError}
   * @throws if the chain embedded in `prepared.eip712` doesn't match the active chain. {@link PreparedPermitChainMismatchError}
   * @throws if the permit's validity window has already elapsed. {@link PreparedPermitExpiredError}
   * @throws if the transport key pair changed since prepare. {@link TransportKeyPairChangedError}
   * @throws if the signature is invalid or malformed. {@link SigningFailedError}
   */
  async batchRegisterPermits(permits: readonly SignedPreparedPermit[]): Promise<void> {
    let service: CredentialService;
    try {
      service = this.#requireCredentialService("registerPermit");
    } catch (error) {
      this.#failPermit("registerPermit", error);
    }
    await service.batchRegisterPermits(permits);
    await Promise.all(
      [...new Set(permits.map((p) => p.prepared.signerAddress))].map((signerAddress) =>
        this.#clearDecryptCacheForRequester(signerAddress),
      ),
    );
  }

  /**
   * Wipe FHE permits for the current signer.
   *
   * - With no argument: every permit referencing this signer is removed across
   *   all chains and delegators. The transport key pair survives: use {@link clear} to
   *   also wipe the transport key pair.
   * - With a contract list: every signed permit in the direct-decrypt scope
   *   (current chain) whose immutable payload touches any listed address is
   *   removed. Delegation permits are not touched in this mode.
   *
   * @throws if no signer is configured. {@link SignerNotConfiguredError}
   */
  async revokePermits(contracts?: Address[]): Promise<void> {
    const service = this.#requireCredentialService("revokePermits");
    const account = await requireAlignedWalletAccount(
      "revokePermits",
      this.#signer,
      this.#provider,
    );
    const signerAddress = getAddress(account.address);
    try {
      await service.revokePermits(contracts);
    } finally {
      await this.#clearDecryptCacheForRequester(signerAddress);
    }
  }

  /**
   * Wipe the transport key pair for the current signer and cascade-delete every permit
   * (across chains and delegators) referencing it.
   *
   * @throws if no signer is configured. {@link SignerNotConfiguredError}
   */
  async clear(): Promise<void> {
    const service = this.#requireCredentialService("clear");
    const account = await requireAlignedWalletAccount("clear", this.#signer, this.#provider);
    const signerAddress = getAddress(account.address);
    try {
      await service.clearCredentials();
    } finally {
      await this.#clearDecryptCacheForRequester(signerAddress);
    }
  }

  async #clearDecryptCacheForRequester(signerAddress: Address): Promise<void> {
    await swallow(
      "clear decrypt cache",
      () => this.#cachingService.clearForRequester(signerAddress),
      this.#logger,
    );
  }

  /**
   * Revoke the shared transport key pair for `transportKeyPairScope`. Storage-only,
   * operator-level action: no wallet account or signer needs to be connected.
   *
   * Deletes the shared key pair; every permit in the scope embeds its public key, so
   * they're all treated as stale on next access. Signer-level {@link clear} never does
   * this: it only ever wipes the calling signer's own permits.
   *
   * Not best-effort, unlike most credential-store writes: a storage failure rejects
   * instead of being logged and swallowed. This is the primitive an operator reaches
   * for on suspected key compromise: a resolved promise must mean the key pair is
   * actually gone.
   *
   * Stops the SDK from reissuing or reusing the deleted key, but does not revoke any
   * permit already issued under it. A permit is a self-contained, bearer-style EIP-712
   * signature the relayer accepts independently of this SDK; one exfiltrated alongside
   * the key remains usable until its own `permitTTL` expiry regardless of this call.
   *
   * @param scopeId - Must match the configured `transportKeyPairScope`, as a guard
   *   against revoking the wrong scope by mistake.
   * @throws if no scope is configured, or `scopeId` doesn't match it. {@link ConfigurationError}
   * @throws if the underlying storage delete fails.
   */
  async revokeTransportKeyPair(scopeId: string): Promise<void> {
    const service = this.#requireCredentialService("revokeTransportKeyPair");
    await service.revokeTransportKeyPair(scopeId);
  }

  /**
   * Warm the shared transport key pair for `transportKeyPairScope`: the pre-warm
   * counterpart to {@link revokeTransportKeyPair}. Storage-only, operator-level action:
   * no wallet account or signer needs to be connected. Prefer this over
   * {@link warmTransportKeyPair} for a scoped key pair: unlike that method, this never
   * silently no-ops for lack of a connected wallet, because a scope-wide key was never
   * tied to one in the first place.
   *
   * @param scopeId - Must match the configured `transportKeyPairScope`, as a guard
   *   against warming the wrong scope by mistake.
   * @throws if no scope is configured, or `scopeId` doesn't match it. {@link ConfigurationError}
   * @throws if `transportKeyPairDerivationSecret` is configured and the keypair fails to wrap or
   *   unwrap. {@link KeyWrappingError}
   */
  async warmTransportKeyPairScope(scopeId: string): Promise<void> {
    const service = this.#requireCredentialService("warmTransportKeyPairScope");
    await service.warmTransportKeyPairScope(scopeId);
  }

  /**
   * Invalidate every decryption signature signed before `timestamp`, via
   * `ACL.invalidateDecryptionSignaturesBefore`. The KMS Connector rejects
   * any decryption request whose permit predates the new cutoff — the
   * recourse when a permissive/wildcard permit or its signing key is
   * compromised, or on a multisig (ERC-1271/Safe) owner rotation. Call this
   * on every multisig signer rotation and on suspected signing-key compromise.
   *
   * On success, this signer's locally-stored permits for the current chain
   * are cleared automatically — they would now only fail against the KMS
   * Connector.
   *
   * @param timestamp - Oldest timestamp that remains valid. Omit to invalidate
   *   everything up to now.
   * @throws if no signer is configured. {@link SignerNotConfiguredError}
   * @throws if signer and provider are on different chains. {@link ChainMismatchError}
   * @throws if `timestamp` is not strictly later than the account's current
   *   cutoff. {@link InvalidationTimestampTooLowError}
   * @throws if `timestamp` is in the future. {@link InvalidationTimestampInFutureError}
   * @throws if the invalidation transaction reverts for any other reason. {@link TransactionRevertedError}
   * @throws if the wallet switches to another account after the checks ran. {@link WalletAccountChangedError}
   */
  async invalidateDecryptionSignatures(timestamp?: Date): Promise<TransactionResult> {
    const service = this.#requireCredentialService("invalidateDecryptionSignatures");
    const signer = this.#requireSigner("invalidateDecryptionSignatures");
    const account = await requireAlignedWalletAccount(
      "invalidateDecryptionSignatures",
      this.#signer,
      this.#provider,
    );
    const signerAddress = checksum(account.address);
    const result = await this.#delegationService.invalidateDecryptionSignaturesBefore(
      signer,
      account,
      timestamp,
    );
    // Only after the write lands: local permits stay usable if it reverted.
    await service.clearPermitsAfterInvalidation(signerAddress);
    await this.#clearDecryptCacheForRequester(getAddress(account.address));
    return result;
  }
}
