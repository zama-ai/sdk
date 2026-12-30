import type { Hex } from "viem";
import type { GenericLogger, GenericStorage } from "../types";
import { swallow } from "../utils/swallow";
import { matchesScope } from "./permissions";
import { PermissionListSchema, PermissionSchema, ScopeIndexSchema } from "./schemas";
import { permissionIndexKey, permissionScopeKey, type PermissionScope } from "./storage-keys";
import type { Permission } from "./types";
import type { ChecksummedAddress } from "../schemas/primitives";

export type { PermissionScope };

interface PermissionStoreConfig {
  storage: GenericStorage;
  /** SDK-wide logger for best-effort storage diagnostics. */
  logger: GenericLogger;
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
  /** Runs every write one at a time, so concurrent read-modify-write calls cannot lose permits or index entries. */
  #writeQueue: Promise<void> = Promise.resolve();

  constructor(config: PermissionStoreConfig) {
    this.#storage = config.storage;
    this.#logger = config.logger;
  }

  /** Stored permits for `scope`, skipping entries whose signer, chain or delegator names a different scope. */
  async list(scope: PermissionScope): Promise<Permission[]> {
    const permits = await this.#read(scope);
    if (permits !== null) {
      return permits;
    }
    // Read again inside the queue: a permit stored since the first read must survive.
    return this.#enqueue(() => this.#listOrClear(scope));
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
    await this.#enqueue(() =>
      this.#keepOnly(scope, (p) => !doomed.has(p.serializedPermit.signature)),
    );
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
    await this.#enqueue(async () => {
      const existing = await this.#listOrClear(scope);
      await this.#storage.set(permissionScopeKey(scope), [...existing, ...validated]);
      await this.#trackScope(scope);
    });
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
    await this.#enqueue(async () => {
      const existing = await this.#listOrClear(scope);
      const filtered = existing.filter((p) => p.serializedPermit.signature !== oldSignature);
      await this.#storage.set(permissionScopeKey(scope), [...filtered, validated]);
      await this.#trackScope(scope);
    });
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
    await this.#enqueue(() =>
      this.#keepOnly(scope, (p) => !p.contractAddresses.some((a) => removed.has(a))),
    );
  }

  /** Delete every permit in the scope and untrack it from the per-signer index. */
  async clearScope(scope: PermissionScope): Promise<void> {
    await this.#enqueue(() => this.#clearScope(scope));
  }

  /**
   * Delete every permission for the given signer across all chains and delegators.
   * Uses the per-signer scope index to cascade without enumerating all storage keys.
   */
  async clearAllForSigner(signerAddress: ChecksummedAddress): Promise<void> {
    const indexKey = permissionIndexKey(signerAddress);
    await this.#enqueue(async () => {
      const scopeKeys = await this.#readIndex(indexKey);
      await Promise.all(scopeKeys.map((k) => this.#deleteScope(k)));
      await swallow("delete permit index", () => this.#storage.delete(indexKey), this.#logger);
    });
  }

  /**
   * Run `step` after every earlier step settles. A failed step rejects only for
   * its own caller; later steps still run. Code inside a step must call the
   * private unqueued helpers, never a queued public method, or it waits for itself.
   */
  #enqueue<T>(step: () => Promise<T>): Promise<T> {
    const result = this.#writeQueue.then(step);
    this.#writeQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  /** Permits of the scope, or `null` when the stored entry is unreadable. */
  async #read(scope: PermissionScope): Promise<Permission[] | null> {
    const raw = await this.#storage.get(permissionScopeKey(scope));
    if (raw === null || raw === undefined) {
      return [];
    }
    const parsed = PermissionListSchema.safeParse(raw);
    if (!parsed.success) {
      return null;
    }
    return parsed.data.filter((p) => matchesScope(p, scope));
  }

  /** Unqueued: call only inside a queued step. Clears an unreadable entry. */
  async #listOrClear(scope: PermissionScope): Promise<Permission[]> {
    const permits = await this.#read(scope);
    if (permits !== null) {
      return permits;
    }
    await this.#clearScope(scope);
    return [];
  }

  /** Unqueued: call only inside a queued step. */
  async #clearScope(scope: PermissionScope): Promise<void> {
    await this.#deleteScope(permissionScopeKey(scope));
    await this.#untrackScope(scope);
  }

  /**
   * Unqueued: call only inside a queued step. Rewrite the scope with only the
   * permits `keep` accepts; an emptied scope is cleared.
   */
  async #keepOnly(scope: PermissionScope, keep: (permit: Permission) => boolean): Promise<void> {
    const existing = await this.#listOrClear(scope);
    const next = existing.filter(keep);
    if (next.length === existing.length) {
      return;
    }
    if (next.length === 0) {
      await this.#clearScope(scope);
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
    if (next.length === 0) {
      await swallow("delete permit index", () => this.#storage.delete(indexKey), this.#logger);
    } else {
      await swallow("update permit index", () => this.#storage.set(indexKey, next), this.#logger);
    }
  }

  async #deleteScope(scopeKey: string): Promise<void> {
    await swallow("delete permit entry", () => this.#storage.delete(scopeKey), this.#logger);
  }
}
