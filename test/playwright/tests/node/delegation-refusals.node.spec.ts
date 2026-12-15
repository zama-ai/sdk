import {
  DelegationDelegateCannotBeWildcardError,
  DelegationDelegateEqualsContractError,
  DelegationExpirationTooSoonError,
  DelegationExpiryUnchangedError,
  DelegationNotFoundError,
  DelegationSelfNotAllowedError,
  WILDCARD_CONTRACT,
} from "@zama-fhe/sdk";
import type { Address } from "viem";
import { expect, TOKENS, worldTest as test, type User } from "../../fixtures/world";

const CONTRACT = TOKENS.USDT.wrapper;
const HOUR_MS = 3_600_000;

const delegate = (user: User, delegateAddress: Address, expirationDate?: Date) =>
  user.sdk.delegations.delegateDecryption({
    contractAddress: CONTRACT,
    delegateAddress,
    expirationDate,
  });

interface Refusal {
  name: string;
  error: new (...args: never[]) => Error;
  /** Sets up the state, then returns the call the SDK must refuse. */
  arrange: (alice: User, bob: User) => Promise<() => Promise<unknown>>;
}

const refusals: Refusal[] = [
  {
    name: "a delegation to the user's own address",
    error: DelegationSelfNotAllowedError,
    arrange: async (alice) => () => delegate(alice, alice.address),
  },
  {
    name: "a delegation to the token contract itself",
    error: DelegationDelegateEqualsContractError,
    arrange: async (alice) => () => delegate(alice, CONTRACT),
  },
  {
    name: "a delegation to the wildcard address",
    error: DelegationDelegateCannotBeWildcardError,
    arrange: async (alice) => () => delegate(alice, WILDCARD_CONTRACT),
  },
  {
    name: "a delegation expiring in under an hour",
    error: DelegationExpirationTooSoonError,
    arrange: async (alice, bob) => () =>
      delegate(alice, bob.address, new Date(Date.now() + HOUR_MS / 2)),
  },
  {
    name: "a delegation that repeats the current expiry",
    error: DelegationExpiryUnchangedError,
    arrange: async (alice, bob) => {
      const expiry = new Date(Date.now() + 24 * HOUR_MS);
      await delegate(alice, bob.address, expiry);
      return () => delegate(alice, bob.address, expiry);
    },
  },
  {
    name: "a revocation with no delegation to revoke",
    error: DelegationNotFoundError,
    arrange: async (alice, bob) => () =>
      alice.sdk.delegations.revokeDelegation({
        contractAddress: CONTRACT,
        delegateAddress: bob.address,
      }),
  },
];

for (const { name, error, arrange } of refusals) {
  test(
    `${name} is refused with its delegation error before any transaction`,
    { tag: ["@story:S-DELEGATE-9"] },
    async ({ world }) => {
      const alice = await world.user("alice");
      const bob = await world.user("bob");
      const refused = await arrange(alice, bob);
      const sent = alice.wallet.prompts.transaction;

      await expect(refused()).rejects.toBeInstanceOf(error);

      expect(alice.wallet.prompts.transaction).toBe(sent);
    },
  );
}
