import { test as base } from "vitest";
import { addressFixtures, type AddressFixtures } from "./addresses";
import { chainFixtures, type ChainFixtures } from "./chain";
import { FakeChain } from "./fake-chain";
import { providerFixtures, type ProviderFixtures } from "./provider";
import { queryContextFixtures, type QueryContextFixtures } from "./query-context";
import { relayerFixtures, type RelayerFixtures } from "./relayer";
import { routerFixtures, type RouterFixtures } from "./router";
import { sdkFixtures, type SdkFixtures } from "./sdk";
import { serviceFixtures, type ServiceFixtures } from "./services";
import { signerFixtures, type SignerFixtures } from "./signer";
import { storageFixtures, type StorageFixtures } from "./storage";
import { tokenFixtures, type TokenFixtures } from "./token";

export type SDKTestFixtures = AddressFixtures &
  ChainFixtures &
  RelayerFixtures &
  RouterFixtures &
  SignerFixtures &
  ProviderFixtures &
  StorageFixtures &
  ServiceFixtures &
  SdkFixtures &
  TokenFixtures &
  QueryContextFixtures;

export const test = base.extend<SDKTestFixtures>({
  ...addressFixtures,
  ...chainFixtures,
  ...relayerFixtures,
  ...routerFixtures,
  ...signerFixtures,
  ...providerFixtures,
  ...storageFixtures,
  ...serviceFixtures,
  ...sdkFixtures,
  ...tokenFixtures,
  ...queryContextFixtures,
});

/** `test` with the provider and signer on one {@link FakeChain}, where `userAddress` is connected. */
export const fakeChainTest = test.extend<
  { fakeChain: FakeChain } & Pick<SDKTestFixtures, "provider" | "signer">
>({
  // oxlint-disable-next-line no-empty-pattern
  fakeChain: async ({}, use) => {
    await use(new FakeChain());
  },
  provider: async ({ fakeChain }, use) => {
    await use(fakeChain.provider);
  },
  signer: async ({ fakeChain, userAddress }, use) => {
    await use(fakeChain.connect(userAddress));
  },
});

export { makeLogger, type MockLogger } from "./logger";
export type { AddressFixtures } from "./addresses";
export type { ChainFixtures } from "./chain";
export type { ProviderFixtures } from "./provider";
export type { RelayerFixtures } from "./relayer";
export type { CreateMockRouterOverrides, RouterFixtures } from "./router";
export { createMockRouter } from "./router";
export type { CreateSDKFn, SdkFixtures } from "./sdk";
export type {
  CreateCredentialServiceFn,
  CreateDecryptionServiceFn,
  CreateDelegationServiceFn,
  CreateEncryptionServiceFn,
  CreateLifecycleServiceFn,
  ServiceFixtures,
} from "./services";
export type { CreateMockSignerFn, SignerFixtures } from "./signer";
export type { StorageFixtures } from "./storage";
export type {
  CreateMockTokenFn,
  CreateMockWrappedTokenFn,
  CreateTokenFn,
  CreateWrappedTokenFn,
  TokenFixtures,
} from "./token";

export {
  VALID_ENCRYPTED_VALUE,
  VALID_INPUT_PROOF,
  TEST_SIGNATURE,
  TEST_SIGNED_TX,
  TEST_TX_HASH,
  TEST_PUBLIC_KEY,
  TEST_PRIVATE_KEY,
} from "./constants";

export { afterEach, beforeEach, describe, expect, vi, type Mock } from "vitest";
export { joinedLog, mockEncryptedLegs, mockJoinBalance, mockJoinReceipt } from "./vaults";
export { beforeExecutionLog, userOperationLog } from "./user-operation";
