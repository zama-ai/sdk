import { findUnwrapRequested } from "@zama-fhe/sdk";
import { expect, units, worldTest as test } from "../../fixtures/world";

test(
  "a shielded balance moves with a confidential transfer",
  {
    tag: [
      "@story:S-NODE-1",
      "@story:S-SHIELD-1",
      "@story:S-TRANSFER-1",
      "@story:S-BALANCE-4",
      "@guard:I-FUNDS",
    ],
  },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(100) });
    const bob = await world.user("bob");

    await alice.token("USDT").shield(units(60));
    expect(await alice.publicBalance("USDT")).toBe(units(40));
    expect(await alice.confidentialBalance("USDT")).toBe(units(60));

    await alice.token("USDT").confidentialTransfer(bob.address, units(25));
    expect(await alice.confidentialBalance("USDT")).toBe(units(35));
    expect(await bob.confidentialBalance("USDT")).toBe(units(25));
  },
);

test(
  "unshield returns the public tokens in one call",
  { tag: ["@story:S-UNSHIELD-1"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(100) });
    await alice.token("USDT").shield(units(100));

    await alice.token("USDT").unshield(units(30));

    expect(await alice.publicBalance("USDT")).toBe(units(30));
    expect(await alice.confidentialBalance("USDT")).toBe(units(70));
  },
);

test(
  "a shield to another address credits only the recipient",
  { tag: ["@story:S-SHIELD-3"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(20) });
    const bob = await world.user("bob");

    await alice.token("USDT").shield(units(20), { to: bob.address });

    expect(await bob.confidentialBalance("USDT")).toBe(units(20));
    expect(await alice.confidentialBalance("USDT")).toBe(0n);
  },
);

test(
  "unshield reports its phases in order",
  { tag: ["@story:S-UNSHIELD-2"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });
    await alice.token("USDT").shield(units(10));
    const phases: string[] = [];

    await alice
      .token("USDT")
      .unshield(units(10), {
        onUnwrapSubmitted: () => phases.push("unwrap submitted"),
        onFinalizing: () => phases.push("finalizing"),
        onFinalizeSubmitted: () => phases.push("finalize submitted"),
      });

    expect(phases).toEqual(["unwrap submitted", "finalizing", "finalize submitted"]);
  },
);

test(
  "a public value decrypted once shows again after a reload without a relayer call",
  { tag: ["@story:S-DECRYPT-4"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });
    await alice.token("USDT").shield(units(10));
    const { receipt } = await alice.token("USDT").unwrap(units(4));
    const amount = findUnwrapRequested(receipt.logs)!.encryptedAmount;
    expect(await alice.sdk.decryption.decryptPublicValues([amount])).toEqual({
      [amount]: units(4),
    });

    const reloaded = alice.reload();
    world.faults.refuseNextRelayer("decryptPublicValues");

    expect(await reloaded.sdk.decryption.decryptPublicValues([amount])).toEqual({
      [amount]: units(4),
    });
  },
);
