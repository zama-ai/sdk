import type { Hex } from "viem";
import type { GenericLogger, GenericStorage } from "../types";
import { swallow } from "../utils/swallow";
import { matchesScope, permissionCoversAny } from "./permissions";
import { PermissionListSchema, PermissionSchema, ScopeIndexSchema } from "./schemas";
import {
  permissionChainPrefix,
  permissionIndexKey,
  permissionScopeKey,
  type PermissionScope,
} from "./storage-keys";
import type { Permission } from "./types";
import type { ChecksummedAddress } from "../schemas/primitives";

export type { PermissionScope };

interface PermissionStoreConfig {
  storage: GenericStorage;
  /** SDK-wide logger for best-effort storage diagnostics. */
  logger: GenericLogger;
}

/**
 * A permit persisted by an SDK version before V2 (unified) permits existed has
 * no top-level `version` field — the discriminant didn't exist yet, and every
 * such stored permit is a V1 permit. Backfills `version: 1` on read so that
 * upgrading to an SDK version whose `PermissionSchema` requires that field
 * doesn't treat old, still-valid stored permits as corrupt and wipe them via
 * {@link PermissionStore.clearScope}. Mirrors `@fhevm/sdk`'s own
 * `parseSignedDecryptionPermit`: "if no version, interpret as permit v1".
 */
function backfillLegacyPermissionVersion(raw: unknown): unknown {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw) || "version" in raw) {
    return raw;
  }
  return { ...raw, version: 1 };
}

/**
 * Chain-scoped, 1-to-many store of EIP-712 permits.
 *
 * Permits are grouped by `(signerAddress, chainId, delegatorAddress)` so that
 * direct (`delegator === signer`) and delegated permits never collide. An
 * auxiliary per-signer index lists every scope so `clearAllForSigner` can
 * cascade across chains and delegators without enumerating storage keys.
 */
export class PermissionStore {
  readonly #storage: GenericStorage;
  readonly #logger: GenericLogger;

  constructor(config: PermissionStoreConfig) {
    this.#storage = config.storage;
    this.#logger = config.logger;
  }

  /** Stored permits for `scope`, skipping entries whose signer, chain or delegator names a different scope. */
  async list(scope: PermissionScope): Promise<Permission[]> {
    const key = permissionScopeKey(scope);
    const raw = await this.#storage.get(key);
    if (raw === null || raw === undefined) {
      return [];
    }
    const migrated = Array.isArray(raw) ? raw.map(backfillLegacyPermissionVersion) : raw;
    const parsed = PermissionListSchema.safeParse(migrated);
    if (!parsed.success) {
      await this.clearScope(scope);
      return [];
    }
    return parsed.data.filter((p) => matchesScope(p, scope));
  }

  /**
   * Delete the permits with the given signatures. Reads the scope again before writing,
   * so permits stored since the caller read it survive.
   */
  async deleteBySignature(scope: PermissionScope, signatures: readonly Hex[]): Promise<void> {
    if (signatures.length === 0) {
      return;
    }
    const doomed = new Set(signatures);
    await this.#keepOnly(scope, (p) => !doomed.has(p.serializedPermit.signature));
  }

  /**
   * Append signed permits to the given scope. Every permission is run through
   * `PermissionSchema` so the schema is the single normalization point for both
   * read and write paths. Signed payloads themselves are immutable and never
   * edited: only addresses and types are normalized.
   */
  async append(scope: PermissionScope, permissions: readonly Permission[]): Promise<void> {
    if (permissions.length === 0) {
      return;
    }
    const validated = permissions.map((p) => PermissionSchema.parse(p));
    const existing = await this.list(scope);
    await this.#storage.set(permissionScopeKey(scope), [...existing, ...validated]);
    await this.#trackScope(scope);
  }

  /**
   * Replace the entry identified by `oldSignature` with `newPermission`.
   *
   * Atomic relative to the storage backend's `set`: the old entry survives in
   * storage until the new list is written. If `oldSignature` is not found
   * (raced eviction or concurrent prune), `newPermission` is still persisted,
   * equivalent to {@link append}.
   */
  async replace(
    scope: PermissionScope,
    oldSignature: Hex,
    newPermission: Permission,
  ): Promise<void> {
    const validated = PermissionSchema.parse(newPermission);
    const existing = await this.list(scope);
    const filtered = existing.filter((p) => p.serializedPermit.signature !== oldSignature);
    await this.#storage.set(permissionScopeKey(scope), [...filtered, validated]);
    await this.#trackScope(scope);
  }

  /**
   * Delete every permit whose signed payload touches any listed contract.
   *
   * The store never edits `contractAddresses`, because that field is part
   * of the EIP-712 payload covered by `signature`.
   */
  async deletePermitsTouching(
    scope: PermissionScope,
    contractsToRemove: ChecksummedAddress[],
  ): Promise<void> {
    const removed = new Set(contractsToRemove);
    await this.#keepOnly(scope, (p) => !permissionCoversAny(p, removed));
  }

  /** Delete every permit in the scope and untrack it from the per-signer index. */
  async clearScope(scope: PermissionScope): Promise<void> {
    await this.#deleteScope(permissionScopeKey(scope));
    await this.#untrackScope(scope);
  }

  /**
   * Delete every permission for the given signer across all chains and delegators.
   * Uses the per-signer scope index to cascade without enumerating all storage keys.
   */
  async clearAllForSigner(signerAddress: ChecksummedAddress): Promise<void> {
    await this.#clearIndexedScopes(signerAddress, () => true);
  }

  /**
   * Delete every permission for the given signer on one chain, including every
   * delegator scope on that chain. Other chains are left intact.
   *
   * On-chain signature invalidation is per host-chain ACL (`msg.sender` on that
   * chain only), so locally evicting other chains would drop still-valid permits.
   */
  async clearAllForSignerOnChain(
    signerAddress: ChecksummedAddress,
    chainId: number,
  ): Promise<void> {
    const prefix = permissionChainPrefix(signerAddress, chainId);
    await this.#clearIndexedScopes(signerAddress, (scopeKey) => scopeKey.startsWith(prefix));
  }

  async #clearIndexedScopes(
    signerAddress: ChecksummedAddress,
    shouldClear: (scopeKey: string) => boolean,
  ): Promise<void> {
    const indexKey = permissionIndexKey(signerAddress);
    const scopeKeys = await this.#readIndex(indexKey);
    const doomed = scopeKeys.filter(shouldClear);
    // An empty index must still fall through, so a full clear deletes the index key.
    if (scopeKeys.length > 0 && doomed.length === 0) {
      return;
    }
    await Promise.all(doomed.map((key) => this.#deleteScope(key)));
    await this.#writeIndex(
      indexKey,
      scopeKeys.filter((key) => !shouldClear(key)),
    );
  }

  async #writeIndex(indexKey: string, next: readonly string[]): Promise<void> {
    if (next.length === 0) {
      await swallow("delete permit index", () => this.#storage.delete(indexKey), this.#logger);
    } else {
      await swallow("update permit index", () => this.#storage.set(indexKey, next), this.#logger);
    }
  }

  /** Rewrite the scope with only the permits `keep` accepts; an emptied scope is cleared. */
  async #keepOnly(scope: PermissionScope, keep: (permit: Permission) => boolean): Promise<void> {
    const existing = await this.list(scope);
    const next = existing.filter(keep);
    if (next.length === existing.length) {
      return;
    }
    if (next.length === 0) {
      await this.clearScope(scope);
    } else {
      await this.#storage.set(permissionScopeKey(scope), next);
    }
  }

  async #readIndex(indexKey: string): Promise<string[]> {
    const raw = await this.#storage.get(indexKey);
    if (raw === null || raw === undefined) {
      return [];
    }
    const parsed = ScopeIndexSchema.safeParse(raw);
    if (!parsed.success) {
      await swallow("delete permit index", () => this.#storage.delete(indexKey), this.#logger);
      return [];
    }
    return parsed.data;
  }

  async #trackScope(scope: PermissionScope): Promise<void> {
    const indexKey = permissionIndexKey(scope.signerAddress);
    const scopeKey = permissionScopeKey(scope);
    const list = await this.#readIndex(indexKey);
    if (list.includes(scopeKey)) {
      return;
    }
    await this.#storage.set(indexKey, [...list, scopeKey]);
  }

  async #untrackScope(scope: PermissionScope): Promise<void> {
    const indexKey = permissionIndexKey(scope.signerAddress);
    const scopeKey = permissionScopeKey(scope);
    const list = await this.#readIndex(indexKey);
    const next = list.filter((entry) => entry !== scopeKey);
    if (next.length === list.length) {
      return;
    }
    await this.#writeIndex(indexKey, next);
  }

  async #deleteScope(scopeKey: string): Promise<void> {
    await swallow("delete permit entry", () => this.#storage.delete(scopeKey), this.#logger);
  }
}
