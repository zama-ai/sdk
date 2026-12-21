import type { TestAPI } from "vitest";
import { test as baseTest, expect, type SDKTestFixtures } from "../../../sdk/src/test-fixtures";
import { reactAddressFixtures, type ReactAddressFixtures } from "./addresses";
import { mutationAssertions, mutationFixtures, type MutationFixtures } from "./mutations";
import { queryClientFixtures, type QueryClientFixtures } from "./query-client";
import { walletAccountFixtures, type WalletAccountFixtures } from "./wallet-account";
import { wrapperFixtures, type WrapperFixtures } from "./wrapper";

type ReactSDKTestFixtures = ReactAddressFixtures &
  QueryClientFixtures &
  WrapperFixtures &
  MutationFixtures &
  WalletAccountFixtures;

export const test: TestAPI<SDKTestFixtures & ReactSDKTestFixtures> =
  baseTest.extend<ReactSDKTestFixtures>({
    ...reactAddressFixtures,
    ...queryClientFixtures,
    ...wrapperFixtures,
    ...mutationFixtures,
    ...walletAccountFixtures,
  });

expect.extend({ ...mutationAssertions });

export { expect };
export {
  encryptedValueOfType,
  joinedLog,
  makeLogger,
  mockEncryptedLegs,
  mockJoinBalance,
  mockJoinReceipt,
} from "../../../sdk/src/test-fixtures";
export type { ReactAddressFixtures } from "./addresses";
export type { MutationFixtures } from "./mutations";
export type { QueryClientFixtures } from "./query-client";
export type { WalletAccountFixtures } from "./wallet-account";
export type { WrapperFixtures } from "./wrapper";
export { afterEach, beforeEach, describe, vi, type Mock } from "vitest";
