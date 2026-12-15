import type { Hex } from "viem";
import type { ParseTransportKeyPairReturnType } from "@fhevm/sdk/actions/chain";
import type { ChainRouter } from "../chains/router";
import type { FheChain } from "../chains/types";
import type { RelayerSDK } from "../relayer/types";
import type { ZamaError } from "../errors/base";
import {
  PreparedPermitChainMismatchError,
  PreparedPermitExpiredError,
  TransportKeyPairChangedError,
  toUnifiedPermitNotSupportedError,
  wildcardPermitNotSupportedError,
} from "../errors/credential";
import { ConfigurationError } from "../errors/relayer";
import type { PermitOperation } from "../events/sdk-events";
import type { ChecksummedAddress } from "../schemas/primitives";
import { checksum } from "../schemas/primitives";
import type { GenericLogger } from "../types";
import { assertNonNullable } from "../utils/assertions";
import { swallow } from "../utils/swallow";
import { parseSchema } from "../validation";
import type { TransportKeyPairVault } from "./keypair-vault";
import { parsePreparedPermit } from "./parse-prepared-permit";
import type { PermissionStore } from "./permission-store";
import { parseStoredTransportKeyPair, verifySignedPermit } from "./permit-verification";
import { chunkContracts } from "./permissions";
import { Eip712Schema, PermitTTLSchema, SerializedPermitSchema } from "./schemas";
import type { PermissionScope } from "./storage-keys";
import type {
  Permission,
  PreparedPermit,
  PreparePermitRequest,
  SignedPreparedPermit,
  StoredTransportKeyPair,
} from "./types";
import {
  MAX_CONTRACTS_PER_PERMIT,
  normalizeAddresses,
  nowSeconds,
  SECONDS_PER_DAY,
  toJsonSafeEip712,
  WILDCARD_PERMIT,
} from "./utils";

/** V2 (unified) permits need the chain's `ProtocolConfig` contract; V1 otherwise. */
export function permitVersion(chain: FheChain): 1 | 2 {
  return chain.protocolConfigContractAddress === undefined ? 1 : 2;
}

interface VerifiedPermit {
  scope: PermissionScope;
  permission: Permission;
}

/** State shared by every permit of one {@link CredentialService.batchRegisterPermits} call. */
interface RegisterBatch {
  relayer: RelayerSDK;
  activeChainId: number;
  /** Per signer, so permits from one signer share a single vault read and parse. */
  storedKeyPairs: Map<ChecksummedAddress, StoredTransportKeyPair | null>;
  transportKeyPairs: Map<ChecksummedAddress, ParseTransportKeyPairReturnType>;
}

async function memoized<K, V extends {} | null>(
  cache: Map<K, V>,
  key: K,
  compute: () => Promise<V>,
): Promise<V> {
  const hit = cache.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const value = await compute();
  cache.set(key, value);
  return value;
}

/** What the offline permit flow shares with {@link CredentialService}. */
export interface OfflinePermitsDeps {
  router: ChainRouter;
  vault: TransportKeyPairVault;
  store: PermissionStore;
  logger: GenericLogger;
  permitTTL: number;
  /** Emits the `PermitError` event for `error` and returns it to throw. */
  failPermit: (operation: PermitOperation, error: unknown, prefix?: string) => ZamaError;
}

/**
 * The offline permit flow: build unsigned permits for an out-of-process signer, then verify and
 * store the signatures it returns.
 *
 * @internal
 */
export class OfflinePermits {
  readonly #deps: OfflinePermitsDeps;

  constructor(deps: OfflinePermitsDeps) {
    this.#deps = deps;
  }

  /**
   * Single-permit form of {@link batchPreparePermits}.
   *
   * @throws if `request.contracts` exceeds {@link MAX_CONTRACTS_PER_PERMIT} (not checked
   *   for a wildcard request), is empty, `request.delegator` equals `request.signer`, or
   *   `request.durationDays` exceeds the V1 permit maximum of 365 days. {@link ConfigurationError}
   * @throws if a V2 permit can't be built: a wildcard request on a chain with no
   *   `protocolConfigContractAddress`, or any V2 request on a chain not on
   *   protocol v0.14+. `UnifiedPermitNotSupportedError`
   * @throws if the transport key pair cannot be wrapped or unwrapped. {@link KeyWrappingError}
   * @throws if a concurrent rotation replaces the transport key pair while this
   *   call is generating one. {@link TransportKeyPairChangedError}
   */
  async preparePermit(request: PreparePermitRequest): Promise<PreparedPermit> {
    const count =
      request.contracts === WILDCARD_PERMIT ? 0 : normalizeAddresses(request.contracts).length;
    if (count > MAX_CONTRACTS_PER_PERMIT) {
      throw new ConfigurationError(
        `preparePermit: request.contracts must not exceed ${MAX_CONTRACTS_PER_PERMIT} addresses ` +
          `(got ${count}). Use batchPreparePermits to split them across permits.`,
      );
    }
    const [prepared] = await this.batchPreparePermits(request);
    assertNonNullable(prepared, "batchPreparePermits result");
    return prepared;
  }

  /**
   * Offline permit flow, phase 1: build the unsigned EIP-712 typed data for
   * decryption permits without signing it, one permit per chunk of
   * {@link MAX_CONTRACTS_PER_PERMIT} contracts. The caller signs each returned
   * `eip712` out-of-process with `eth_signTypedData_v4` and hands the
   * signatures to {@link batchRegisterPermits}.
   *
   * Signer-less: the transport key pair is resolved from `request.signer`
   * directly: no wallet account or configured signer needed. Signer-offline,
   * not network-offline: building the typed data still reads the chain's KMS
   * signers context on-chain.
   *
   * Unlike {@link grantPermit}, existing permits are never consulted or widened.
   *
   * Prepares V2 (unified) permits whenever the chain's `protocolConfigContractAddress`
   * is set, mirroring {@link grantPermit}'s version selection exactly, including the
   * {@link WILDCARD_PERMIT} precheck. A wildcard request yields a
   * single V2 permit; an address list is chunked per {@link MAX_CONTRACTS_PER_PERMIT}.
   *
   * @throws if `request.contracts` is empty, `request.delegator` equals
   *   `request.signer`, or `request.durationDays` exceeds the V1 permit maximum
   *   of 365 days. {@link ConfigurationError}
   * @throws if a V2 permit can't be built: a wildcard request on a chain with no
   *   `protocolConfigContractAddress`, or any V2 request on a chain not on
   *   protocol v0.14+. `UnifiedPermitNotSupportedError`
   * @throws if the transport key pair cannot be wrapped or unwrapped. {@link KeyWrappingError}
   * @throws if a concurrent rotation replaces the transport key pair while this
   *   call is generating one. {@link TransportKeyPairChangedError}
   */
  async batchPreparePermits(request: PreparePermitRequest): Promise<PreparedPermit[]> {
    const signerAddress = checksum(request.signer);
    const isWildcard = request.contracts === WILDCARD_PERMIT;
    const contracts =
      request.contracts === WILDCARD_PERMIT ? [] : normalizeAddresses(request.contracts);
    if (!isWildcard && contracts.length === 0) {
      throw new ConfigurationError("request.contracts must not be empty.");
    }
    const delegatorAddress = request.delegator ? checksum(request.delegator) : undefined;
    if (delegatorAddress !== undefined && delegatorAddress === signerAddress) {
      throw new ConfigurationError(
        "request.delegator must differ from request.signer: self-delegation is not allowed.",
      );
    }
    // PermitTTLSchema caps at MAX_V1_PERMIT_DURATION_DAYS, so an explicit
    // request.durationDays is bounded here, and the this.#deps.permitTTL fallback
    // is bounded the same way at config-build time: no separate check needed.
    // Reused as-is for a V2 request too: there's no separate V2 TTL config yet.
    const durationDays =
      request.durationDays !== undefined
        ? parseSchema(PermitTTLSchema, request.durationDays)
        : this.#deps.permitTTL;
    const durationSeconds = durationDays * SECONDS_PER_DAY;

    // Snapshot the relayer and permit version before the first await: a chain
    // switch mid-flight must not let either come from a different chain than
    // the one active when this call started.
    const relayer = this.#deps.router.relayer;
    const version = permitVersion(this.#deps.router.chain);
    if (isWildcard && version === 1) {
      throw wildcardPermitNotSupportedError("preparePermit");
    }

    // Strict persistence: an out-of-process signing ceremony can take hours or
    // days, so a key pair that fails to persist here must fail immediately
    // instead of silently binding `eip712` to a key `registerPermit` will later
    // fail to find (surfacing only as a confusing `TransportKeyPairChangedError`
    // after the ceremony completes).
    const keypair = await this.#deps.vault.getOrCreate(signerAddress, { strict: true });
    const transportKeyPair = await relayer.parseTransportKeyPair(keypair);
    const startTimestamp = nowSeconds();

    // A wildcard is one V2 permit with an empty allowedContracts; an address
    // list is split to the per-permit cap, every chunk sharing the key pair,
    // start timestamp, and version resolved above.
    const chunks: readonly (readonly ChecksummedAddress[])[] = isWildcard
      ? [[]]
      : chunkContracts(contracts);

    try {
      return await Promise.all(
        chunks.map(async (chunk): Promise<PreparedPermit> => {
          const eip712Raw =
            version === 2
              ? await relayer.createUnsignedUnifiedDecryptionPermitEip712({
                  transportKeyPair,
                  contractAddresses: chunk,
                  startTimestamp,
                  durationSeconds,
                  signerAddress,
                })
              : await relayer.createUnsignedLegacyDecryptionPermitEip712({
                  transportKeyPair,
                  contractAddresses: chunk,
                  startTimestamp,
                  durationSeconds,
                  ...(delegatorAddress && { delegatorAddress }),
                });
          const eip712 = toJsonSafeEip712(Eip712Schema.parse(eip712Raw));
          return version === 2
            ? { version: 2, eip712, signerAddress, ...(delegatorAddress && { delegatorAddress }) }
            : { version: 1, eip712, signerAddress };
        }),
      );
    } catch (error) {
      // Only building the V2 payload detects a chain not on protocol v0.14+.
      throw toUnifiedPermitNotSupportedError("preparePermit", error) ?? error;
    }
  }

  /**
   * Offline permit flow, phase 2: verify the signature an out-of-process
   * signer produced for each {@link batchPreparePermits} payload, then persist
   * them as usable permits. Every permit is verified before any is persisted,
   * so a verification failure stores nothing. Persisting is best-effort: a
   * failed store write is logged, not thrown.
   *
   * Idempotent: safe to call more than once for the same `(prepared, signature)`
   * pair (e.g. a webhook re-delivery, or a retried registration call): the
   * second call replaces the first call's stored entry instead of duplicating it.
   *
   * Every field (chain, timing, transport key, contracts, delegation) is read
   * from `prepared.eip712` or the signature-checked permit the relayer returns.
   * There is no separate "claimed" copy to cross-check, so nothing can be
   * tampered with independently of the signature itself.
   *
   * Stops at the first permit that fails verification. With more than one
   * permit, the error message is prefixed with that permit's position
   * (`permits[i]: …`).
   *
   * @throws if `permits` is empty, or a `prepared` doesn't match the {@link PreparedPermit}
   *   shape (e.g. it crossed a process boundary and was corrupted). {@link ConfigurationError}
   * @throws if the chain embedded in `prepared.eip712` doesn't match the currently
   *   active chain. {@link PreparedPermitChainMismatchError}
   * @throws if the permit's validity window has already elapsed. {@link PreparedPermitExpiredError}
   * @throws if no transport key pair is stored for `prepared.signerAddress`, or it no
   *   longer matches the public key `prepared.eip712` was built against (e.g. a TTL
   *   expiry or eviction in between). {@link TransportKeyPairChangedError}
   * @throws if the signature is invalid or malformed. {@link SigningFailedError}
   */
  async batchRegisterPermits(permits: readonly SignedPreparedPermit[]): Promise<void> {
    if (permits.length === 0) {
      throw new ConfigurationError("permits must not be empty.");
    }
    // Snapshot the relayer and chain together, before the first await: a chain
    // switch mid-batch must not verify a later permit against a different chain
    // than the one active when this call started.
    const batch: RegisterBatch = {
      relayer: this.#deps.router.relayer,
      activeChainId: this.#deps.router.chain.id,
      storedKeyPairs: new Map(),
      transportKeyPairs: new Map(),
    };
    // Sequential, not Promise.all: parallel verification would emit a
    // PermitError per failing permit instead of just the first.
    const verified: VerifiedPermit[] = [];
    for (const [index, { prepared, signature }] of permits.entries()) {
      const prefix = permits.length > 1 ? `permits[${index}]: ` : "";
      verified.push(await this.#verifyPermit(prepared, signature, batch, prefix));
    }
    // Sequential: replace rewrites the scope's whole permit list, so concurrent
    // writes to one scope would drop entries.
    for (const { scope, permission } of verified) {
      await swallow(
        "replace permit",
        () => this.#deps.store.replace(scope, permission.serializedPermit.signature, permission),
        this.#deps.logger,
      );
    }
  }

  async #verifyPermit(
    prepared: PreparedPermit,
    signature: Hex,
    { relayer, activeChainId, storedKeyPairs, transportKeyPairs }: RegisterBatch,
    prefix: string,
  ): Promise<VerifiedPermit> {
    let parsed: PreparedPermit;
    try {
      parsed = parsePreparedPermit(prepared);
    } catch (error) {
      throw this.#deps.failPermit("registerPermit", error, prefix);
    }

    const { domain, message } = parsed.eip712;
    const preparedChainId = Number(domain.chainId);
    if (preparedChainId !== activeChainId) {
      throw this.#deps.failPermit(
        "registerPermit",
        new PreparedPermitChainMismatchError({ preparedChainId, activeChainId }),
        prefix,
      );
    }
    const startTimestamp = Number(message.startTimestamp);
    const durationSeconds =
      parsed.version === 2
        ? Number(message.durationSeconds)
        : Number(message.durationDays) * SECONDS_PER_DAY;
    if (nowSeconds() >= startTimestamp + durationSeconds) {
      throw this.#deps.failPermit(
        "registerPermit",
        new PreparedPermitExpiredError(
          `registerPermit: the prepared permit's validity window (starting ${startTimestamp}, ` +
            `${durationSeconds}s) has already elapsed. Prepare the permit again.`,
        ),
        prefix,
      );
    }

    // No key pair to fall back on generating here: `prepared.eip712` was built
    // against a specific transport public key, so a missing (or mismatched)
    // stored key pair can only mean it changed after the permit was prepared;
    // generating a fresh one via getOrCreate would just be discarded by the
    // comparison below, having wastefully persisted a key nothing will use.
    //
    // Credential/vault resolution is deliberately not wrapped; those
    // failures must never reach onEvent.
    const signerAddress = parsed.signerAddress;
    const keypair = await memoized(storedKeyPairs, signerAddress, () =>
      this.#deps.vault.readStored(signerAddress),
    );
    if (keypair === null || keypair.publicKey !== message.publicKey) {
      throw new TransportKeyPairChangedError(
        `${prefix}registerPermit: the transport key pair changed since the permit was prepared. ` +
          "Prepare it again to rebind the signature request to the current key pair.",
      );
    }

    try {
      const transportKeyPair = await memoized(transportKeyPairs, signerAddress, () =>
        parseStoredTransportKeyPair(relayer, keypair),
      );
      const { signedPermit, scope, coverage } = await verifySignedPermit(
        relayer,
        {
          version: parsed.version,
          eip712: parsed.eip712,
          signature,
          signerAddress,
          // V2 only: delegation isn't part of the signed message, so it's
          // threaded through separately here.
          ...(parsed.version === 2 &&
            parsed.delegatorAddress && { delegatorAddress: parsed.delegatorAddress }),
        },
        transportKeyPair,
      );
      const serializedPermit = parseSchema(
        SerializedPermitSchema,
        await relayer.serializeSignedDecryptionPermit({ signedPermit }),
      );
      const permission: Permission = { serializedPermit, ...coverage };
      return { scope, permission };
    } catch (error) {
      throw this.#deps.failPermit("registerPermit", error, prefix);
    }
  }
}
