import { anvil } from "@zama-fhe/sdk/chains";
import { expect, units, worldTest as test } from "../../fixtures/world";

test(
  "isPayable predicts which wrappers shield in one transaction",
  { tag: ["@story:S-SHIELD-7"] },
  async ({ world }) => {
    const alice = await world.user("alice");

    expect(await alice.token("ERC1363").isPayable()).toBe(true);
    expect(await alice.token("USDT").isPayable()).toBe(false);
    expect(await alice.sdk.createWrappedToken(anvil.aclContractAddress).isPayable()).toBe(false);
  },
);

test(
  "shield on an ERC-1363 token takes one wallet transaction",
  { tag: ["@story:S-SHIELD-2"] },
  async ({ world }) => {
    const alice = await world.user("alice", { ERC1363: units(100) });

    await alice.token("ERC1363").shield(units(100));

    expect(alice.wallet.prompts.transaction).toBe(1);
    expect(await alice.publicBalance("ERC1363")).toBe(0n);
    expect(await alice.confidentialBalance("ERC1363")).toBe(units(100));
  },
);

test(
  "shield to another address on an ERC-1363 token credits the recipient in one transaction",
  { tag: ["@story:S-SHIELD-2", "@story:S-SHIELD-3"] },
  async ({ world }) => {
    const alice = await world.user("alice", { ERC1363: units(100) });
    const bob = await world.user("bob");

    await alice.token("ERC1363").shield(units(100), { to: bob.address });

    expect(alice.wallet.prompts.transaction).toBe(1);
    expect(await bob.confidentialBalance("ERC1363")).toBe(units(100));
  },
);

test(
  "shield on a plain ERC-20 approves then wraps",
  { tag: ["@story:S-SHIELD-1"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(100) });

    await alice.token("USDT").shield(units(100));

    expect(alice.wallet.prompts.transaction).toBe(2);
  },
);

test(
  "isConfidential on a contract without ERC-165 fails with the contract error",
  { tag: ["@story:S-METADATA-3"] },
  async ({ world }) => {
    const alice = await world.user("alice");

    await expect(
      alice.sdk.createToken(anvil.aclContractAddress).isConfidential(),
    ).rejects.toMatchObject({
      name: expect.stringMatching(/^ContractFunction(Execution|Reverted)Error$/),
    });
  },
);
