// oxlint-disable eslint-plugin-react-hooks/rules-of-hooks
import { vi } from "vitest";
import type { Address } from "viem";
import type { CredentialServiceConfig } from "../credentials/credential-service";
import { CredentialService } from "../credentials/credential-service";
import type { ZamaSDKEventInput } from "../events/sdk-events";
import type { ChainRouter } from "../chains/router";
import { CachingService } from "../services/caching-service";
import { DecryptionService } from "../services/decryption-service";
import { DelegationService } from "../services/delegation-service";
import { EncryptionService } from "../services/encryption-service";
import { LifecycleService } from "../services/lifecycle-service";
import { LoggerService } from "../services/logger-service";
import type { GenericProvider, GenericSigner } from "../types";
import type { ChainFixtures } from "./chain";
import type { ProviderFixtures } from "./provider";
import type { RelayerFixtures } from "./relayer";
import { createMockRouter } from "./router";
import type { SignerFixtures } from "./signer";
import type { StorageFixtures } from "./storage";
import type { FixturesOf } from "./types";

export type CreateCredentialServiceFn = (
  config?: Partial<CredentialServiceConfig>,
) => CredentialService;

export type CreateDelegationServiceFn = (overrides?: {
  provider?: GenericProvider;
  router?: ChainRouter;
  emitEvent?: (input: ZamaSDKEventInput, tokenAddress?: Address) => void;
  logger?: LoggerService;
}) => DelegationService;

export type CreateDecryptionServiceFn = (overrides?: {
  cache?: CachingService;
  credentialService?: CredentialService;
  delegationService?: DelegationService;
  router?: ChainRouter;
  emitEvent?: (input: ZamaSDKEventInput) => void;
}) => DecryptionService;

export type CreateEncryptionServiceFn = (overrides?: {
  router?: ChainRouter;
  emitEvent?: (input: ZamaSDKEventInput, tokenAddress?: Address) => void;
}) => EncryptionService;

export type CreateLifecycleServiceFn = (overrides?: {
  signer?: GenericSigner;
  cachingService?: CachingService;
  router?: ChainRouter;
  credentialService?: CredentialService;
  clearCredentialsOnWalletChange?: boolean;
}) => LifecycleService;

export interface ServiceFixtures {
  cachingService: CachingService;
  credentialService: CredentialService;
  delegationService: DelegationService;
  decryptionService: DecryptionService;
  encryptionService: EncryptionService;
  createCredentialService: CreateCredentialServiceFn;
  createDelegationService: CreateDelegationServiceFn;
  createDecryptionService: CreateDecryptionServiceFn;
  createEncryptionService: CreateEncryptionServiceFn;
  createLifecycleService: CreateLifecycleServiceFn;
}

type ServiceDeps = ChainFixtures &
  RelayerFixtures &
  SignerFixtures &
  ProviderFixtures &
  StorageFixtures;

export const serviceFixtures: FixturesOf<ServiceFixtures, ServiceDeps> = {
  cachingService: async ({ storage }, use) => {
    await use(new CachingService(storage, new LoggerService()));
  },
  createCredentialService: async ({ chain, relayer, signer, storage }, use) => {
    const factory: CreateCredentialServiceFn = (config = {}) =>
      new CredentialService({
        router: config.router ?? createMockRouter({ chains: [chain], relayer }),
        signer: config.signer ?? signer,
        transportKeyPairTTL: config.transportKeyPairTTL ?? 86400,
        permitTTL: config.permitTTL ?? 1,
        storage: config.storage ?? storage,
        permitStorage: config.permitStorage,
        scope: config.scope,
        derivationSecret: config.derivationSecret,
        logger: new LoggerService(),
        emitEvent: config.emitEvent ?? (() => {}),
      });
    await use(factory);
  },
  credentialService: async ({ createCredentialService }, use) => {
    await use(createCredentialService({}));
  },
  createDelegationService: async ({ chain, provider, relayer }, use) => {
    const factory: CreateDelegationServiceFn = (overrides = {}) =>
      new DelegationService({
        provider: overrides.provider ?? provider,
        router: overrides.router ?? createMockRouter({ chains: [chain], relayer }),
        emitEvent: overrides.emitEvent,
        logger: overrides.logger ?? new LoggerService(),
      });
    await use(factory);
  },
  delegationService: async ({ createDelegationService }, use) => {
    await use(createDelegationService());
  },
  createDecryptionService: async (
    { cachingService, chain, credentialService, delegationService, relayer },
    use,
  ) => {
    const factory: CreateDecryptionServiceFn = (overrides = {}) =>
      new DecryptionService({
        cache: overrides.cache ?? cachingService,
        credentialService: overrides.credentialService ?? credentialService,
        delegationService: overrides.delegationService ?? delegationService,
        router: overrides.router ?? createMockRouter({ chains: [chain], relayer }),
        emitEvent: overrides.emitEvent ?? vi.fn(),
      });
    await use(factory);
  },
  decryptionService: async ({ createDecryptionService }, use) => {
    await use(createDecryptionService());
  },
  createEncryptionService: async ({ chain, relayer }, use) => {
    const factory: CreateEncryptionServiceFn = (overrides = {}) =>
      new EncryptionService({
        router: overrides.router ?? createMockRouter({ chains: [chain], relayer }),
        emitEvent: overrides.emitEvent ?? vi.fn(),
      });
    await use(factory);
  },
  encryptionService: async ({ createEncryptionService }, use) => {
    await use(createEncryptionService());
  },
  createLifecycleService: async ({ signer, cachingService, chain, relayer }, use) => {
    const factory: CreateLifecycleServiceFn = (overrides = {}) =>
      new LifecycleService({
        signer: "signer" in overrides ? overrides.signer : signer,
        cachingService: overrides.cachingService ?? cachingService,
        router: overrides.router ?? createMockRouter({ chains: [chain], relayer }),
        credentialService: overrides.credentialService,
        clearCredentialsOnWalletChange: overrides.clearCredentialsOnWalletChange ?? true,
        logger: new LoggerService(),
      });
    await use(factory);
  },
};
