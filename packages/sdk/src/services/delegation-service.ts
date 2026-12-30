import { getAddress, type Address } from "viem";
import {
  delegateForUserDecryptionContract,
  getDelegationExpiryContract,
  invalidateDecryptionSignaturesBeforeContract,
  MAX_UINT64,
  revokeDelegationContract,
  WILDCARD_CONTRACT,
} from "../contracts";
import {
  DelegationDelegateCannotBeWildcardError,
  DelegationDelegateEqualsContractError,
  DelegationExpirationTooSoonError,
  DelegationExpiredError,
  DelegationExpiryUnchangedError,
  DelegationNotFoundError,
  DelegationSelfNotAllowedError,
  TransactionRevertedError,
} from "../errors";
import { matchAclRevert } from "../errors/acl-revert";
import type { TransactionOperation, ZamaSDKEventInput } from "../events/sdk-events";
import type { ChainRouter } from "../chains/router";
import type {
  GenericLogger,
  GenericProvider,
  GenericSigner,
  TransactionResult,
  WalletAccount,
  WriteContractConfig,
} from "../types";
import { readContracts } from "../utils/multicall";
import { submitTransaction } from "../utils/submit-transaction";

type AclTransactionOperation = Extract<
  TransactionOperation,
  "delegateDecryption" | "revokeDelegation" | "invalidateDecryptionSignatures"
>;

/** Delegation activity and expiry, resolved from the active contract or wildcard grant. */
export interface DelegationStatus {
  /** Whether the delegation is currently active (exists and not expired). */
  isActive: boolean;
  /** Unix timestamp (seconds) when the delegation expires; `0n` if none exists. */
  expiryTimestamp: bigint;
}

/** @internal */
export class DelegationService {
  readonly #router: ChainRouter;
  readonly #provider: GenericProvider;
  readonly #emitEvent: (input: ZamaSDKEventInput, tokenAddress?: Address) => void;
  readonly #logger: GenericLogger;

  constructor({
    provider,
    router,
    emitEvent = () => {},
    logger,
  }: {
    provider: GenericProvider;
    router: ChainRouter;
    logger: GenericLogger;
    emitEvent?: (input: ZamaSDKEventInput, tokenAddress?: Address) => void;
  }) {
    this.#provider = provider;
    this.#router = router;
    this.#logger = logger;
    this.#emitEvent = emitEvent;
  }

  async delegateDecryption(
    signer: GenericSigner,
    {
      contractAddress,
      delegateAddress,
      delegator,
      expirationDate,
    }: {
      contractAddress: Address;
      delegateAddress: Address;
      /** The wallet account sending the delegation, as the caller checked it. */
      delegator: WalletAccount;
      expirationDate?: Date;
    },
  ): Promise<TransactionResult> {
    if (expirationDate && expirationDate.getTime() < Date.now() + 3600_000) {
      throw new DelegationExpirationTooSoonError(
        "Expiration date must be at least 1 hour in the future",
      );
    }

    const normalizedContract = getAddress(contractAddress);
    const normalizedDelegate = getAddress(delegateAddress);
    const normalizedDelegator = getAddress(delegator.address);

    if (normalizedDelegate === normalizedDelegator) {
      throw new DelegationSelfNotAllowedError(
        "Cannot delegate to yourself (delegate === msg.sender).",
      );
    }

    if (normalizedDelegate === getAddress(WILDCARD_CONTRACT)) {
      throw new DelegationDelegateCannotBeWildcardError(
        "Delegate address cannot be the wildcard address; it can only be used as the contract address.",
      );
    }

    if (normalizedDelegate === normalizedContract) {
      throw new DelegationDelegateEqualsContractError(
        `Delegate address cannot be the same as the contract address (${normalizedContract}).`,
      );
    }

    const acl = this.#router.relayer.chain.aclContractAddress;
    const expDate = expirationDate
      ? BigInt(Math.floor(expirationDate.getTime() / 1000))
      : MAX_UINT64;

    let currentExpiry: bigint;
    try {
      currentExpiry = await this.getDelegationExpiry({
        contractAddress: normalizedContract,
        delegatorAddress: normalizedDelegator,
        delegateAddress: normalizedDelegate,
      });
    } catch (error) {
      this.#logger.warn("delegateDecryption: pre-flight expiry check failed", { error });
      currentExpiry = -1n;
    }
    if (currentExpiry === expDate) {
      throw new DelegationExpiryUnchangedError(
        `The new expiration date (${expDate}) is the same as the current one. No on-chain change needed.`,
      );
    }

    if (normalizedContract !== getAddress(WILDCARD_CONTRACT)) {
      await this.#warnIfWildcardAlreadyCoversDelegate({
        contractAddress: normalizedContract,
        delegatorAddress: normalizedDelegator,
        delegateAddress: normalizedDelegate,
      });
    }

    return this.#submitAclTransaction({
      operation: "delegateDecryption",
      signer,
      checked: delegator,
      contractAddress: normalizedContract,
      config: delegateForUserDecryptionContract(
        acl,
        normalizedDelegate,
        normalizedContract,
        expDate,
      ),
    });
  }

  async revokeDelegation(
    signer: GenericSigner,
    {
      contractAddress,
      delegateAddress,
      delegator,
    }: { contractAddress: Address; delegateAddress: Address; delegator: WalletAccount },
  ): Promise<TransactionResult> {
    const normalizedContract = getAddress(contractAddress);
    const normalizedDelegate = getAddress(delegateAddress);
    const normalizedDelegator = getAddress(delegator.address);
    const acl = this.#router.relayer.chain.aclContractAddress;

    let currentExpiry: bigint;
    try {
      currentExpiry = await this.getDelegationExpiry({
        contractAddress: normalizedContract,
        delegatorAddress: normalizedDelegator,
        delegateAddress: normalizedDelegate,
      });
    } catch (error) {
      this.#logger.warn("revokeDelegation: pre-flight expiry check failed", { error });
      currentExpiry = 1n;
    }
    if (currentExpiry === 0n) {
      throw new DelegationNotFoundError(
        `No active delegation found for delegate ${normalizedDelegate} on contract ${normalizedContract}.`,
      );
    }

    return this.#submitAclTransaction({
      operation: "revokeDelegation",
      signer,
      checked: delegator,
      contractAddress: normalizedContract,
      config: revokeDelegationContract(acl, normalizedDelegate, normalizedContract),
    });
  }

  async isDelegated(params: {
    contractAddress: Address;
    delegatorAddress: Address;
    delegateAddress: Address;
  }): Promise<boolean> {
    return (await this.getStatus(params)).isActive;
  }

  /**
   * Resolve activity and expiry, falling back to the delegate's {@link WILDCARD_CONTRACT}
   * grant when the per-contract row isn't active — the raw expiry getter is a per-contract
   * read, so a wildcard-only grant would otherwise read as "no delegation" for every contract.
   */
  async getStatus(params: {
    contractAddress: Address;
    delegatorAddress: Address;
    delegateAddress: Address;
  }): Promise<DelegationStatus> {
    const normalizedContract = getAddress(params.contractAddress);
    const isWildcardQuery = normalizedContract === WILDCARD_CONTRACT;

    const [contractExpiry, wildcardExpiry] = await Promise.all([
      this.getDelegationExpiry(params),
      isWildcardQuery
        ? Promise.resolve(0n)
        : this.getDelegationExpiry({ ...params, contractAddress: WILDCARD_CONTRACT }),
    ]);

    const now =
      this.#needsBlockTimestamp(contractExpiry) || this.#needsBlockTimestamp(wildcardExpiry)
        ? await this.#provider.getBlockTimestamp()
        : undefined;

    return this.#combineStatus(contractExpiry, wildcardExpiry, now);
  }

  /**
   * Active if either expiry is active. Otherwise the later expiry wins, so an expired grant
   * reads as expired rather than not found.
   */
  #combineStatus(
    contractExpiry: bigint,
    wildcardExpiry: bigint,
    now: bigint | undefined,
  ): DelegationStatus {
    const contractStatus = this.#resolveStatus(contractExpiry, now);
    if (contractStatus.isActive) {
      return contractStatus;
    }
    const wildcardStatus = this.#resolveStatus(wildcardExpiry, now);
    if (wildcardStatus.isActive) {
      return wildcardStatus;
    }
    return contractExpiry >= wildcardExpiry ? contractStatus : wildcardStatus;
  }

  /**
   * Advisory only — mixing wildcard and per-contract delegations to the same
   * delegate is valid on-chain, so this never blocks the write.
   */
  async #warnIfWildcardAlreadyCoversDelegate(params: {
    contractAddress: Address;
    delegatorAddress: Address;
    delegateAddress: Address;
  }): Promise<void> {
    try {
      const { isActive } = await this.getStatus({ ...params, contractAddress: WILDCARD_CONTRACT });
      if (isActive) {
        this.#logger.warn(
          `delegateDecryption: ${params.delegateAddress} already holds an active wildcard ` +
            `delegation from ${params.delegatorAddress}; this grant for ${params.contractAddress} is redundant.`,
        );
      }
    } catch (error) {
      this.#logger.warn("delegateDecryption: wildcard redundancy check failed", { error });
    }
  }

  #needsBlockTimestamp(expiryTimestamp: bigint): boolean {
    return expiryTimestamp !== 0n && expiryTimestamp !== MAX_UINT64;
  }

  #resolveStatus(expiryTimestamp: bigint, now: bigint | undefined): DelegationStatus {
    if (expiryTimestamp === 0n) {
      return { isActive: false, expiryTimestamp };
    }
    if (expiryTimestamp === MAX_UINT64) {
      return { isActive: true, expiryTimestamp };
    }
    return { isActive: now !== undefined && expiryTimestamp > now, expiryTimestamp };
  }

  async getDelegationExpiry({
    contractAddress,
    delegatorAddress,
    delegateAddress,
  }: {
    contractAddress: Address;
    delegatorAddress: Address;
    delegateAddress: Address;
  }): Promise<bigint> {
    const acl = this.#router.relayer.chain.aclContractAddress;
    return this.#provider.readContract(
      getDelegationExpiryContract(
        acl,
        getAddress(delegatorAddress),
        getAddress(delegateAddress),
        getAddress(contractAddress),
      ),
    );
  }

  async #submitAclTransaction({
    operation,
    signer,
    checked,
    contractAddress,
    config,
  }: {
    operation: AclTransactionOperation;
    signer: GenericSigner;
    checked: WalletAccount;
    /** The confidential contract the write is scoped to; omitted for account-wide writes. */
    contractAddress?: Address;
    config: WriteContractConfig;
  }): Promise<TransactionResult> {
    try {
      return await submitTransaction({
        operation,
        signer,
        provider: this.#provider,
        config,
        checked,
        emit: (input) => this.#emitEvent(input, contractAddress),
        logger: this.#logger,
      });
    } catch (error) {
      this.#throwAclRevertIfMatched(error);
      throw error;
    }
  }

  /**
   * Invalidate every decryption signature this signer produced before
   * `timestamp`, via `ACL.invalidateDecryptionSignaturesBefore`.
   *
   * @param timestamp - Oldest timestamp that remains valid. Omit to let the chain
   *   resolve the cutoff from the current block timestamp, avoiding client clock skew.
   */
  async invalidateDecryptionSignaturesBefore(
    signer: GenericSigner,
    /** The wallet account sending the invalidation, as the caller checked it. */
    checked: WalletAccount,
    timestamp?: Date,
  ): Promise<TransactionResult> {
    const acl = this.#router.relayer.chain.aclContractAddress;
    const cutoff = timestamp ? BigInt(Math.floor(timestamp.getTime() / 1000)) : 0n;
    return this.#submitAclTransaction({
      operation: "invalidateDecryptionSignatures",
      signer,
      checked,
      config: invalidateDecryptionSignaturesBeforeContract(acl, cutoff),
    });
  }

  #throwAclRevertIfMatched(error: unknown): void {
    if (!(error instanceof TransactionRevertedError)) {
      return;
    }
    const mapped = matchAclRevert(error.cause ?? error, error);
    if (mapped) {
      throw mapped;
    }
  }

  async findInactiveDelegations(
    contractAddresses: readonly Address[],
    delegatorAddress: Address,
    delegateAddress: Address,
  ): Promise<Map<Address, DelegationNotFoundError | DelegationExpiredError>> {
    const inactive = new Map<Address, DelegationNotFoundError | DelegationExpiredError>();
    if (contractAddresses.length === 0) {
      return inactive;
    }
    const normalizedDelegator = getAddress(delegatorAddress);
    const normalizedDelegate = getAddress(delegateAddress);
    const contracts = [...new Set(contractAddresses.map((address) => getAddress(address)))];
    const acl = this.#router.relayer.chain.aclContractAddress;
    // One read per contract, then the wildcard expiry, which applies to every contract.
    const expiries = await readContracts(
      this.#provider,
      [...contracts, WILDCARD_CONTRACT].map((contract) =>
        getDelegationExpiryContract(acl, normalizedDelegator, normalizedDelegate, contract),
      ),
    );
    const wildcardExpiry = expiries[contracts.length] ?? 0n;
    const now = expiries.some((expiry) => this.#needsBlockTimestamp(expiry))
      ? await this.#provider.getBlockTimestamp()
      : undefined;

    for (const [index, contract] of contracts.entries()) {
      const status = this.#combineStatus(expiries[index] ?? 0n, wildcardExpiry, now);
      const error = this.#inactiveError(status, contract, normalizedDelegator, normalizedDelegate);
      if (error) {
        inactive.set(contract, error);
      }
    }
    return inactive;
  }

  async assertDelegationActive(
    contractAddress: Address,
    delegatorAddress: Address,
    delegateAddress: Address,
  ): Promise<void> {
    const normalizedContract = getAddress(contractAddress);
    const normalizedDelegator = getAddress(delegatorAddress);
    const normalizedDelegate = getAddress(delegateAddress);
    const status = await this.getStatus({
      contractAddress: normalizedContract,
      delegatorAddress: normalizedDelegator,
      delegateAddress: normalizedDelegate,
    });
    const error = this.#inactiveError(
      status,
      normalizedContract,
      normalizedDelegator,
      normalizedDelegate,
    );
    if (error) {
      throw error;
    }
  }

  #inactiveError(
    { isActive, expiryTimestamp }: DelegationStatus,
    contract: Address,
    delegator: Address,
    delegate: Address,
  ): DelegationNotFoundError | DelegationExpiredError | undefined {
    if (isActive) {
      return undefined;
    }
    if (expiryTimestamp === 0n) {
      return new DelegationNotFoundError(
        `No active delegation from ${delegator} to ${delegate} for ${contract}`,
      );
    }
    return new DelegationExpiredError(
      `Delegation from ${delegator} to ${delegate} for ${contract} has expired`,
    );
  }
}
