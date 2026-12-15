import type { Address } from "viem";
import type { ChainRouter } from "../chains/router";
import type { RelayerSDK } from "../relayer/types";
import { ZamaError } from "../errors/base";
import {
  InvalidTransportKeyPairError,
  KeyWrappingError,
  toUnifiedPermitNotSupportedError,
  wildcardPermitNotSupportedError,
} from "../errors/credential";
import { ConfigurationError } from "../errors/relayer";
import { SignerNotConfiguredError } from "../errors/signer";
import { wrapSigningError } from "../errors/signing";
import type { PermitOperation, ZamaSDKEventInput } from "../events/sdk-events";
import { ZamaSDKEvents } from "../events/sdk-events";
import type { ChecksummedAddress } from "../schemas/primitives";
import { checksum } from "../schemas/primitives";
import type { GenericLogger, GenericSigner, GenericStorage } from "../types";
import { requireSignerAccount } from "../utils/alignment";
import { swallow } from "../utils/swallow";
import { parseSchema } from "../validation";
import { TransportKeyPairVault } from "./keypair-vault";
import type { DerivationSecretHolder } from "./keypair-wrapping";
import { OfflinePermits, permitVersion } from "./offline-permits";
import { PermissionStore } from "./permission-store";
import { checkStoredPermits, parseStoredTransportKeyPair } from "./permit-verification";
import {
  buildPermission,
  chunkContracts,
  findPermitToWiden,
  isWildcardPermission,
  permissionCoversAny,
  pruneUnusable,
  sortedUnion,
  uncoveredContracts,
} from "./permissions";
import { SerializedPermitSchema } from "./schemas";
import { permissionScopeKey, type PermissionScope } from "./storage-keys";
import type {
  GrantPermitOptions,
  Permission,
  PreparedPermit,
  PreparePermitRequest,
  RecoverPermitsOptions,
  SerializedTransportKeyPairWithPermissions,
  SignedPreparedPermit,
  StoredTransportKeyPair,
} from "./types";
import {
  normalizeAddresses,
  nowSeconds,
  SECONDS_PER_DAY,
  WILDCARD_PERMIT,
  type WildcardPermit,
} from "./utils";

export const DEFAULT_TRANSPORT_KEY_PAIR_TTL_SECONDS = 30 * SECONDS_PER_DAY;
export const DEFAULT_PERMIT_DURATION_DAYS = 30;

/** Configuration for {@link CredentialService}. TTLs are pre-validated by the caller. */
export interface CredentialServiceConfig {
  router: ChainRouter;
  /**
   * Optional signer. Required for {@link CredentialService.grantPermit},
   * {@link CredentialService.revokePermits}, and
   * {@link CredentialService.clearCredentials}: each throws
   * {@link SignerNotConfiguredError} without one. Omitted for signer-less
   * usage (public decryption / encryption, or construction before a wallet
   * connects). Deferred/custody signing is served by passing an
   * out-of-process signer here, not by a separate signer-less code path.
   */
  signer?: GenericSigner;
  /** Transport key pair lifetime in seconds. Pre-validated. */
  transportKeyPairTTL: number;
  /** Permit lifetime in days. Pre-validated. */
  permitTTL: number;
  /** Backing storage for transport key pairs (and permits if `permitStorage` is omitted). */
  storage: GenericStorage;
  /** Optional dedicated storage for permits; defaults to `storage`. */
  permitStorage?: GenericStorage;
  /** SDK-wide logger for credential-path diagnostics. */
  logger: GenericLogger;
  /**
   * Publishes structured SDK events (e.g. {@link ZamaSDKEvents.PermitError}) into
   * the unified `onEvent` stream: the same callback every other `*Service` receives.
   */
  emitEvent: (input: ZamaSDKEventInput, tokenAddress?: Address) => void;
  /**
   * Opt-in shared-tenant scope (B2B2C/WaaS operators). When set, every signer
   * configured with the same scope shares one transport key pair instead of one
   * per signer address. Permits stay per-signer regardless: see
   * {@link revokeTransportKeyPair} for the operator-level counterpart to
   * signer-level revocation.
   */
  scope?: string;
  /**
   * Opt-in at-rest wrapping of the transport key pair's private half, for headless
   * contexts with no secure storage backend to delegate to. See
   * {@link TransportKeyPairVault}.
   */
  derivationSecret?: DerivationSecretHolder;
}

/**
 * Single facade coordinating the keypair vault and the permission store.
 *
 * `CredentialService` is the only credentials object held by {@link ZamaSDK}.
 *
 * Two distinct revocation tiers exist and must not be conflated: {@link clearCredentials}
 * (signer-level, e.g. an end-user "disconnect") only ever removes that signer's own
 * key-pair slot and permits: when a scope is configured, the shared key pair was never
 * stored there, so it's untouched. {@link revokeTransportKeyPair} (operator-level) is
 * the only way to invalidate a scope's shared key pair, and it does so for every signer
 * in the scope at once.
 *
 * @internal
 */
export class CredentialService {
  readonly #vault: TransportKeyPairVault;
  readonly #store: PermissionStore;
  readonly #router: ChainRouter;
  readonly #signer: GenericSigner | undefined;
  readonly #permitTTL: number;
  readonly #logger: GenericLogger;
  readonly #emitEvent: (input: ZamaSDKEventInput, tokenAddress?: Address) => void;
  readonly #scope: string | undefined;
  readonly #offline: OfflinePermits;
  /** In-flight revoked-context recoveries, one per permission scope. */
  readonly #permitRecoveries = new Map<string, Promise<void>>();

  constructor(config: CredentialServiceConfig) {
    this.#vault = new TransportKeyPairVault({
      generator: async () => {
        const relayer = config.router.relayer;
        const transportKeyPair = await relayer.generateTransportKeyPair();
        return relayer.serializeTransportKeyPair({ transportKeyPair });
      },
      storage: config.storage,
      ttl: config.transportKeyPairTTL,
      logger: config.logger,
      scope: config.scope,
      derivationSecret: config.derivationSecret,
    });
    this.#store = new PermissionStore({
      storage: config.permitStorage ?? config.storage,
      logger: config.logger,
    });
    this.#router = config.router;
    this.#signer = config.signer;
    this.#permitTTL = config.permitTTL;
    this.#logger = config.logger;
    this.#emitEvent = config.emitEvent;
    this.#scope = config.scope;
    this.#offline = new OfflinePermits({
      router: this.#router,
      vault: this.#vault,
      store: this.#store,
      logger: this.#logger,
      permitTTL: this.#permitTTL,
      failPermit: (operation, error, prefix) => this.#failPermit(operation, error, prefix),
    });
  }

  #requireSigner(operation: string): GenericSigner {
    if (!this.#signer) {
      throw new SignerNotConfiguredError(operation);
    }
    return this.#signer;
  }

  #walletAddress(operation: string): ChecksummedAddress {
    return checksum(requireSignerAccount(operation, this.#signer).address);
  }

  /**
   * Every failure emits PermitError.
   *
   * @throws if no signer is configured. {@link SignerNotConfiguredError}
   * @throws if no wallet is connected. {@link WalletNotConnectedError}
   * @throws if the wallet's account is not `signer`. {@link WalletAccountChangedError}
   */
  #startGrant(
    contracts: readonly Address[],
    { signer, delegator }: GrantPermitOptions,
  ): {
    operation: "grantPermit" | "grantDelegationPermit";
    scope: PermissionScope;
    requested: ChecksummedAddress[];
  } {
    const operation = delegator === undefined ? "grantPermit" : "grantDelegationPermit";
    try {
      const scope = this.#permissionScope(checksum(signer), delegator);
      requireSignerAccount(operation, this.#signer, scope.signerAddress);
      return { operation, scope, requested: normalizeAddresses(contracts) };
    } catch (error) {
      throw this.#failPermit(operation, error);
    }
  }

  /**
   * Emit the corresponding {@link ZamaSDKEvents.PermitError} event for a raw
   * permit-flow error and return it for the caller to throw. Single choke
   * point for `grantPermit`/`registerPermit` (and `#signPermit`) so every
   * failure emits exactly once: safe to call with an error that has nothing
   * to do with wallet signing (schema validation, a stale/expired prepared
   * permit, a permit-store read): {@link wrapSigningError} passes an
   * already-typed `ZamaError` through unchanged, so only a genuinely
   * unclassified error gets folded into `SigningFailedError`, the same
   * fallback {@link wrapEncryptError}/{@link wrapDecryptError} use elsewhere.
   *
   * Never call this with an error from credential/vault resolution
   * (`#vault.getOrCreate` / `#vault.readStored`, or anything derived from their
   * result, e.g. `TransportKeyPairChangedError`): those failures can be
   * adjacent to `transportKeyPairDerivationSecret` internals and must never
   * reach the public `onEvent` stream.
   */
  #failPermit(operation: PermitOperation, error: unknown, prefix = ""): ZamaError {
    const failure = wrapSigningError(error, { operation });
    if (prefix) {
      failure.message = prefix + failure.message;
    }
    this.#emitEvent({ type: ZamaSDKEvents.PermitError, operation, error: failure });
    return failure;
  }

  /**
   * Resolve a keypair and permissions covering `contracts`, minimizing wallet
   * prompts by reusing or widening existing permits where possible. Empty
   * `contracts` warms the keypair without prompting.
   *
   * Pass {@link WILDCARD_PERMIT} instead of an address list to request a V2
   * permissive permit covering every contract (`allowedContracts: []`) — an
   * explicit opt-in, never inferred from a large `contracts` list. Reuses an
   * existing valid wildcard permit in scope with no wallet prompt, same as a
   * covered address list.
   *
   * @returns The resolved keypair and permits covering the requested contracts.
   * @throws if the user rejects a wallet signature prompt. {@link SigningRejectedError}
   * @throws if signing fails for any other reason. {@link SigningFailedError}
   * @throws if the FHE backend cannot check the stored permits. Nothing is signed.
   *   {@link PermitCheckUnavailableError}
   * @throws if the FHE backend rejects the transport key pair, which is evicted so the next
   *   call generates a new one. {@link InvalidTransportKeyPairError}
   * @throws if `derivationSecret` is configured and the keypair fails to wrap or
   *   unwrap: see {@link TransportKeyPairVault.getOrCreate}. {@link KeyWrappingError}
   * @throws if a V2 permit can't be built: a wildcard request on a chain with no
   *   `protocolConfigContractAddress`, or any V2 request on a chain not on
   *   protocol v0.14+. `UnifiedPermitNotSupportedError`
   * @throws if the wallet's account is not `signer`, or switches before a permit is signed.
   *   {@link WalletAccountChangedError}
   */
  async grantPermit(
    contracts: readonly Address[] | WildcardPermit,
    grant: GrantPermitOptions,
  ): Promise<SerializedTransportKeyPairWithPermissions> {
    const isWildcard = contracts === WILDCARD_PERMIT;
    const { operation, scope, requested } = this.#startGrant(isWildcard ? [] : contracts, grant);
    // Snapshot before the first await: a mid-flight chain switch must not mix
    // one chain's permit version with another chain's relayer.
    const version = permitVersion(this.#router.chain);
    const relayer = this.#router.relayer;

    // Credential/vault resolution: deliberately not wrapped; those failures
    // must never reach onEvent.
    const keypair = await this.#vault.getOrCreate(scope.signerAddress);

    if (isWildcard) {
      let wildcardPermissions: Permission[];
      try {
        wildcardPermissions = await this.#usablePermits(relayer, scope, keypair);
      } catch (error) {
        throw this.#failPermit(operation, error);
      }
      const existing = wildcardPermissions.find(isWildcardPermission);
      if (existing) {
        return { keypair, permissions: [existing] };
      }
      if (version === 1) {
        throw this.#failPermit(operation, wildcardPermitNotSupportedError(operation));
      }
      const permission = await this.#signPermit({ relayer, version, chunk: [], keypair, scope });
      await swallow("persist permit", () => this.#store.append(scope, [permission]), this.#logger);
      return { keypair, permissions: [permission] };
    }

    if (requested.length === 0) {
      return { keypair, permissions: [] };
    }

    let permissions: Permission[];
    try {
      permissions = await this.#usablePermits(relayer, scope, keypair);
    } catch (error) {
      // Never sign past a failed check: a stored permit may already cover `requested`.
      throw this.#failPermit(operation, error);
    }

    const uncovered = uncoveredContracts(permissions, requested);
    if (uncovered.length > 0) {
      const candidate = findPermitToWiden(permissions, uncovered, requested);
      if (candidate !== null) {
        const widenedSet = sortedUnion(candidate.contractAddresses, uncovered);
        const widened = await this.#signPermit({
          relayer,
          version,
          chunk: widenedSet,
          keypair,
          scope,
        });
        await swallow(
          "replace permit",
          () => this.#store.replace(scope, candidate.serializedPermit.signature, widened),
          this.#logger,
        );
        permissions[permissions.indexOf(candidate)] = widened;
      } else {
        for (const chunk of chunkContracts(uncovered)) {
          const permission = await this.#signPermit({ relayer, version, chunk, keypair, scope });
          permissions.push(permission);
          await swallow(
            "persist permit",
            () => this.#store.append(scope, [permission]),
            this.#logger,
          );
        }
      }
    }

    const requestedSet = new Set(requested);
    return {
      keypair,
      permissions: permissions.filter((p) => permissionCoversAny(p, requestedSet)),
    };
  }

  /** See {@link OfflinePermits.preparePermit}. */
  preparePermit(request: PreparePermitRequest): Promise<PreparedPermit> {
    return this.#offline.preparePermit(request);
  }

  /** See {@link OfflinePermits.batchPreparePermits}. */
  batchPreparePermits(request: PreparePermitRequest): Promise<PreparedPermit[]> {
    return this.#offline.batchPreparePermits(request);
  }

  /** See {@link OfflinePermits.batchRegisterPermits}. */
  batchRegisterPermits(permits: readonly SignedPreparedPermit[]): Promise<void> {
    return this.#offline.batchRegisterPermits(permits);
  }

  /**
   * Do stored permits cover `contracts`? No wallet prompt.
   *
   * @remarks
   * The FHE backend checks each stored permit's signature. The first check initializes the
   * backend, which reads the chain's protocol context and loads the decryption WASM module;
   * later checks run locally. Stored permits that are expired, bound to another key pair, or fail the
   * check are removed, as in {@link grantPermit}.
   *
   * A stored keypair that fails to unwrap reports no permit instead of throwing;
   * `grantPermit()` still surfaces that `KeyWrappingError`.
   *
   * @returns `true` if usable stored permits cover all requested contracts (vacuously
   *   true for an empty list); `false` if no keypair exists, it fails to unwrap, the FHE
   *   backend rejects it (it is then evicted), or coverage is incomplete.
   * @throws if the FHE backend cannot check the stored permits. Nothing is removed.
   *   {@link PermitCheckUnavailableError}
   * @throws if the backing storage read fails for a reason unrelated to `derivationSecret`
   *   wrapping.
   */
  async hasPermit(contracts: readonly Address[], delegator?: Address): Promise<boolean> {
    if (contracts.length === 0) {
      return true;
    }
    const account = this.#signer?.walletAccount.getSnapshot();
    if (!account) {
      return false;
    }
    const signerAddress = checksum(account.address);
    let keypair: StoredTransportKeyPair | null;
    try {
      keypair = await this.#vault.readStored(signerAddress);
    } catch (error) {
      if (!(error instanceof KeyWrappingError)) {
        throw error;
      }
      // The vault already logged this failure; a status check must not surface it a
      // second time as a rejection.
      return false;
    }
    if (keypair === null) {
      return false;
    }
    const relayer = this.#router.relayer;
    const scope = this.#permissionScope(signerAddress, delegator);
    let usable: Permission[];
    try {
      usable = await this.#usablePermits(relayer, scope, keypair);
    } catch (error) {
      if (error instanceof InvalidTransportKeyPairError) {
        // Already evicted: no stored permit can be used with a rejected key pair.
        return false;
      }
      throw error;
    }
    return uncoveredContracts(usable, normalizeAddresses(contracts)).length === 0;
  }

  /**
   * Stored permits of `scope`, and those of them that pass {@link checkStoredPermits}.
   *
   * @throws if the FHE backend rejects `keypair`. {@link InvalidTransportKeyPairError}
   * @throws if the FHE backend cannot run the check. {@link PermitCheckUnavailableError}
   * @throws if reading the stored permits fails.
   */
  async #checkScope(
    relayer: RelayerSDK,
    scope: PermissionScope,
    keypair: StoredTransportKeyPair,
  ): Promise<{ stored: Permission[]; valid: Permission[] }> {
    const stored = await this.#store.list(scope);
    return { stored, valid: await checkStoredPermits(relayer, scope, keypair, stored) };
  }

  /**
   * Stored permits of `scope` that pass the check and are still live for `keypair`. The
   * others are removed. A key pair the FHE backend rejects is evicted.
   *
   * @throws if the FHE backend rejects `keypair`. {@link InvalidTransportKeyPairError}
   * @throws if the FHE backend cannot run the check. Nothing is removed.
   *   {@link PermitCheckUnavailableError}
   * @throws if reading the stored permits fails.
   */
  async #usablePermits(
    relayer: RelayerSDK,
    scope: PermissionScope,
    keypair: StoredTransportKeyPair,
  ): Promise<Permission[]> {
    const { stored, valid } = await this.#checkScope(relayer, scope, keypair).catch(
      async (error: unknown) => {
        await this.#evictIfInvalidKeyPair(error, scope.signerAddress);
        throw error;
      },
    );
    const permits = pruneUnusable(valid, keypair.publicKey, nowSeconds());
    const kept = new Set(permits.map((p) => p.serializedPermit.signature));
    const dropped = stored
      .map((p) => p.serializedPermit.signature)
      .filter((signature) => !kept.has(signature));
    await swallow(
      "prune permits",
      () => this.#store.deleteBySignature(scope, dropped),
      this.#logger,
    );
    return permits;
  }

  /**
   * Wipe FHE permits for the current signer.
   *
   * - With no argument: every permit referencing this signer is removed across
   *   all chains and delegators. The keypair survives: use
   *   {@link clearCredentials} to also wipe the keypair.
   * - With a contract list: every signed permit in the direct-decrypt scope
   *   (current chain) whose immutable payload touches any listed address is
   *   removed. Delegated permits are not touched in this mode.
   *
   * @throws if reading the signer address fails. {@link SigningFailedError}
   */
  async revokePermits(contracts?: readonly Address[]): Promise<void> {
    const signerAddress = this.#walletAddress("revokePermits");
    if (contracts === undefined) {
      await this.#store.clearAllForSigner(signerAddress);
      return;
    }
    const normalized = normalizeAddresses(contracts);
    if (normalized.length === 0) {
      return;
    }
    await this.#store.deletePermitsTouching(this.#permissionScope(signerAddress), normalized);
  }

  /**
   * Drop this signer's stored permits for the active chain once an on-chain
   * signature invalidation has succeeded: they would now only fail against the
   * KMS Connector. Swallows storage failures, which must never mask a write that
   * already landed on-chain.
   */
  async clearPermitsAfterInvalidation(signerAddress: ChecksummedAddress): Promise<void> {
    await swallow(
      "clear permits after invalidation",
      () => this.#store.clearAllForSignerOnChain(signerAddress, this.#router.chain.id),
      this.#logger,
    );
  }

  /** Keys permits by the router's chain, the chain their EIP-712 domain names, not the wallet's chain. */
  #permissionScope(signerAddress: ChecksummedAddress, delegator?: Address): PermissionScope {
    return {
      signerAddress,
      chainId: this.#router.chain.id,
      delegatorAddress: delegator ? checksum(delegator) : signerAddress,
    };
  }

  /**
   * Wipe the keypair for the current signer and cascade-delete every
   * permission referencing it across all chains and delegators.
   *
   * Signer-level only: when a scope is configured, the shared key pair was never
   * stored under this signer's own slot, so it survives untouched: only this
   * signer's permits are removed. Use {@link revokeTransportKeyPair} to invalidate
   * the shared key pair itself.
   *
   * @throws if reading the signer address fails. {@link SigningFailedError}
   */
  async clearCredentials(): Promise<void> {
    const signerAddress = this.#walletAddress("clearCredentials");
    await this.#vault.clear(signerAddress);
    await this.#store.clearAllForSigner(signerAddress);
  }

  /**
   * Revoke this scope's shared transport key pair (operator-level action).
   *
   * Deletes the shared key pair. Every permit signed under it embeds the old
   * public key, so the next permit check treats them all as stale. No permit
   * is touched directly, and no connected wallet is required. This is
   * the only operation that can invalidate a shared key pair; signer-level
   * {@link clearCredentials} never does.
   *
   * Not best-effort: unlike {@link clearCredentials}, a storage failure here rejects
   * instead of being logged and swallowed: see {@link TransportKeyPairVault.clearScope}.
   *
   * Only stops the SDK from reissuing or reusing the deleted key going forward. It
   * does not revoke any permit already issued under it. A permit is a self-contained,
   * bearer-style EIP-712 signature the relayer accepts independently of this SDK's
   * storage; one already exfiltrated alongside the key remains usable until its own
   * `permitTTL` expiry regardless of this call.
   *
   * @param scopeId - Must match the scope this service was configured with. Requiring
   *   the caller to name it guards against revoking the wrong scope by mistake.
   * @throws if no scope is configured, or `scopeId` doesn't match it. {@link ConfigurationError}
   * @throws if the underlying storage delete fails.
   */
  async revokeTransportKeyPair(scopeId: string): Promise<void> {
    if (this.#scope === undefined) {
      throw new ConfigurationError(
        "revokeTransportKeyPair() requires a transportKeyPairScope to be configured on this SDK instance: there is no shared key pair to revoke.",
      );
    }
    if (scopeId !== this.#scope) {
      throw new ConfigurationError(
        `revokeTransportKeyPair("${scopeId}") does not match the configured scope ("${this.#scope}").`,
      );
    }
    await this.#vault.clearScope();
  }

  /**
   * Warm the signer transport key pair cache for a known address.
   *
   * Best-effort prefetch primitive: correctness still comes from `grantPermit`,
   * which lazily creates the transport key pair when needed. Errors (storage failure,
   * relayer 4xx, missing Worker in SSR) are **not** swallowed here: the caller
   * decides whether to log, ignore, or surface them.
   *
   * Not for pre-warming a shared scope: `address` is ignored for storage keying once
   * a scope is configured (see {@link TransportKeyPairVault}), so this call's actual
   * effect wouldn't match its apparent per-signer intent. Use
   * {@link warmTransportKeyPairScope} instead.
   *
   * @throws if `derivationSecret` is configured and the keypair fails to wrap or
   *   unwrap: see {@link TransportKeyPairVault.getOrCreate}. {@link KeyWrappingError}
   */
  async warmTransportKeyPair(address: Address): Promise<void> {
    await this.#vault.getOrCreate(checksum(address));
  }

  /**
   * Warm this scope's shared transport key pair (operator-level, no wallet needed):
   * the pre-warm counterpart to {@link revokeTransportKeyPair}.
   *
   * @param scopeId - Must match the scope this service was configured with. Requiring
   *   the caller to name it guards against warming the wrong scope by mistake.
   * @throws if no scope is configured, or `scopeId` doesn't match it. {@link ConfigurationError}
   * @throws if `derivationSecret` is configured and the keypair fails to wrap or
   *   unwrap: see {@link TransportKeyPairVault.getOrCreate}. {@link KeyWrappingError}
   */
  async warmTransportKeyPairScope(scopeId: string): Promise<void> {
    if (this.#scope === undefined) {
      throw new ConfigurationError(
        "warmTransportKeyPairScope() requires a transportKeyPairScope to be configured on this SDK instance: there is no shared key pair to warm.",
      );
    }
    if (scopeId !== this.#scope) {
      throw new ConfigurationError(
        `warmTransportKeyPairScope("${scopeId}") does not match the configured scope ("${this.#scope}").`,
      );
    }
    await this.#vault.warmScope();
  }

  /**
   * Wipe the previous account's persisted credentials on a wallet account change.
   * Chain-only changes keep credentials, since permits are already chain-scoped.
   */
  async handleWalletAccountChange(
    prev?: { address: Address },
    next?: { address: Address },
  ): Promise<void> {
    const prevAddr = prev ? checksum(prev.address) : undefined;
    const nextAddr = next ? checksum(next.address) : undefined;
    if (prevAddr === nextAddr) {
      return;
    }
    if (prevAddr) {
      await this.#vault.clear(prevAddr);
      await this.#store.clearAllForSigner(prevAddr);
    }
  }

  async #signPermit(input: {
    relayer: RelayerSDK;
    version: 1 | 2;
    chunk: ChecksummedAddress[];
    keypair: StoredTransportKeyPair;
    scope: PermissionScope;
  }): Promise<Permission> {
    const { relayer, version, chunk, keypair, scope } = input;
    const startTimestamp = nowSeconds();
    const isDelegated = scope.delegatorAddress !== scope.signerAddress;
    const operation: PermitOperation = isDelegated ? "grantDelegationPermit" : "grantPermit";
    try {
      const transportKeyPair = await parseStoredTransportKeyPair(relayer, keypair);
      const durationSeconds = this.#permitTTL * SECONDS_PER_DAY;
      // Adapters sign with the wallet's current account, which can change after the grant started.
      requireSignerAccount(operation, this.#signer, scope.signerAddress);
      const permitInput = {
        transportKeyPair,
        contractAddresses: chunk,
        startTimestamp,
        durationSeconds,
        signerAddress: scope.signerAddress,
        signer: this.#requireSigner(operation),
      };
      const sign =
        version === 2 ? relayer.signUnifiedDecryptionPermit : relayer.signDecryptionPermit;
      const signedPermit = await sign(
        isDelegated ? { ...permitInput, delegatorAddress: scope.delegatorAddress } : permitInput,
      );

      const serializedPermit = parseSchema(
        SerializedPermitSchema,
        await relayer.serializeSignedDecryptionPermit({ signedPermit }),
      );

      return buildPermission(
        {
          keypairPublicKey: keypair.publicKey,
          contractAddresses: chunk,
          serializedPermit,
          startTimestamp,
        },
        version === 2
          ? { version: 2, durationSeconds }
          : { version: 1, durationDays: this.#permitTTL },
      );
    } catch (error) {
      // Probe only unclassified errors: an already-typed ZamaError carries its
      // own code and must not be re-read as a chain "unsupported" signal.
      const unsupported =
        error instanceof ZamaError ? undefined : toUnifiedPermitNotSupportedError(operation, error);
      if (unsupported) {
        throw this.#failPermit(operation, unsupported);
      }
      await this.#evictIfInvalidKeyPair(error, scope.signerAddress);
      throw this.#failPermit(operation, error);
    }
  }

  /** Evict the key pair when `error` says the FHE backend rejected it, so the next grant regenerates one. */
  async #evictIfInvalidKeyPair(error: unknown, signerAddress: ChecksummedAddress): Promise<void> {
    if (error instanceof InvalidTransportKeyPairError) {
      await this.#vault.evict(signerAddress);
    }
  }

  /**
   * Evict `signer`'s transport key pair so the next credential resolution
   * regenerates it: the self-heal hook the decrypt path calls when the relayer
   * rejects the stored key pair as invalid (see {@link InvalidTransportKeyPairError}).
   * Best-effort, never throws.
   */
  async evictTransportKeyPair(signer: Address): Promise<void> {
    await this.#vault.evict(checksum(signer));
  }

  /**
   * Recover the scope from a revoked KMS context: every permit in it was
   * signed under the dead context, so drop them all and re-sign the scope's
   * prior coverage plus `contracts` in one prompt, then resolve credentials as
   * {@link grantPermit} would. The self-heal hook the decrypt path calls on
   * {@link RevokedKmsContextError}; the key pair is untouched, only the
   * permits embed the dead context.
   *
   * Concurrent and repeated recoveries for the same scope cost at most one
   * wallet prompt: a running recovery is shared, and a call whose
   * `staleSignatures` are no longer stored re-signs nothing because the scope
   * was already recovered. Only stored permits whose signature checks out
   * count as prior coverage. If the stored permits cannot be read or checked,
   * nothing is evicted and resolution falls back to {@link grantPermit}, which
   * checks them again and throws instead of re-signing when that check fails
   * too. If the re-grant fails, the stored permits minus `staleSignatures` are
   * put back before the error propagates.
   *
   * @throws if the user rejects the re-grant prompt. {@link SigningRejectedError}
   * @throws if re-signing fails for any other reason. {@link SigningFailedError}
   * @throws if the FHE backend cannot check the stored permits. Nothing is signed.
   *   {@link PermitCheckUnavailableError}
   * @throws if the FHE backend rejects the transport key pair, which is evicted so the next
   *   call generates a new one. {@link InvalidTransportKeyPairError}
   * @throws if the wallet's account is not `signer`, or switches before a re-grant signs.
   *   {@link WalletAccountChangedError}
   */
  async recoverPermits(
    contracts: readonly Address[],
    { staleSignatures, ...grant }: RecoverPermitsOptions,
  ): Promise<SerializedTransportKeyPairWithPermissions> {
    const { scope } = this.#startGrant(contracts, grant);
    const relayer = this.#router.relayer;
    const key = permissionScopeKey(scope);

    // A recovery for this scope is already running: wait for it instead of
    // starting another, no matter which permits this call failed with.
    const inFlight = this.#permitRecoveries.get(key);
    if (inFlight) {
      await inFlight;
      return this.grantPermit(contracts, grant);
    }

    const keypair = await this.#vault.getOrCreate(scope.signerAddress);
    const stored = await this.#readScopePermits(relayer, scope, keypair);

    // A sibling recovery may have started while the read above was awaiting.
    // Check again: a sibling registers itself in the map before it clears the
    // store, so if the read saw a cleared store, the sibling is found here.
    const registered = this.#permitRecoveries.get(key);
    if (registered) {
      await registered;
      return this.grantPermit(contracts, grant);
    }

    // Never clear a scope we could not read or check, or coverage we cannot
    // re-sign would be lost.
    if (stored === null) {
      return this.grantPermit(contracts, grant);
    }

    const stale = new Set(staleSignatures ?? []);

    // None of the failing permits is stored anymore: another recovery already
    // replaced them. Retry with the fresh permit instead of re-signing.
    if (stale.size > 0 && !stored.some((p) => stale.has(p.serializedPermit.signature))) {
      return this.grantPermit(contracts, grant);
    }

    const survivors = stored.filter((p) => !stale.has(p.serializedPermit.signature));
    // Re-sign the union the scope covered, not just this call's contracts: one
    // signature restores every widened permit for concurrent callers. A wildcard
    // permit's `contractAddresses` is `[]`, so folding it into that union would
    // silently downgrade permissive coverage to a finite list.
    const regrant: WildcardPermit | ChecksummedAddress[] = stored.some(isWildcardPermission)
      ? WILDCARD_PERMIT
      : sortedUnion(
          stored.flatMap((p) => p.contractAddresses),
          normalizeAddresses(contracts),
        );
    const recovery = this.#clearAndRegrantScope(scope, regrant, survivors, grant).finally(() => {
      this.#permitRecoveries.delete(key);
    });
    // No `await` between the map re-check above and this `set`, so two callers
    // cannot both start a recovery for the same scope.
    this.#permitRecoveries.set(key, recovery);
    await recovery;
    // The union re-grant already covered `contracts`, so no extra prompt here.
    return this.grantPermit(contracts, grant);
  }

  /** Stored permits that pass {@link checkStoredPermits}; `null` when they cannot be read or checked. */
  async #readScopePermits(
    relayer: RelayerSDK,
    scope: PermissionScope,
    keypair: StoredTransportKeyPair,
  ): Promise<Permission[] | null> {
    try {
      return (await this.#checkScope(relayer, scope, keypair)).valid;
    } catch (error) {
      this.#logger.warn("read permits for recovery failed", { error });
      return null;
    }
  }

  async #clearAndRegrantScope(
    scope: PermissionScope,
    regrant: WildcardPermit | readonly ChecksummedAddress[],
    survivors: readonly Permission[],
    grant: GrantPermitOptions,
  ): Promise<void> {
    await swallow("evict revoked permits", () => this.#store.clearScope(scope), this.#logger);
    try {
      await this.grantPermit(regrant, grant);
    } catch (error) {
      // Coverage the session cannot re-sign must survive a failed re-grant.
      if (survivors.length > 0) {
        await swallow(
          "restore surviving permits",
          async () => {
            // A failed eviction leaves survivors stored: append only the missing ones.
            const current = await this.#store.list(scope);
            const present = new Set(current.map((p) => p.serializedPermit.signature));
            const missing = survivors.filter((p) => !present.has(p.serializedPermit.signature));
            if (missing.length > 0) {
              await this.#store.append(scope, missing);
            }
          },
          this.#logger,
        );
      }
      throw error;
    }
  }
}
