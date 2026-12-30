import {
  ChainMismatchError,
  DecryptionFailedError,
  InsufficientAllowanceError,
  InsufficientConfidentialBalanceError,
  InsufficientERC20BalanceError,
  SigningRejectedError,
  TransactionRevertedError,
  UnshieldAlreadyFinalizedError,
} from "@zama-fhe/sdk";
import { expect, units, worldTest as test } from "../../fixtures/world";

const SEPOLIA_CHAIN_ID = 11155111;

test(
  "shielding more than the public balance is refused before any wallet prompt",
  { tag: ["@story:S-SHIELD-4", "@guard:R-SHIELD-BALANCE"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });

    await expect(alice.token("USDT").shield(units(11))).rejects.toBeInstanceOf(
      InsufficientERC20BalanceError,
    );

    expect(alice.wallet.prompts.transaction).toBe(0);
    expect(await alice.publicBalance("USDT")).toBe(units(10));
  },
);

test(
  "wrapping above the approved allowance is refused before any transaction",
  { tag: ["@story:S-SHIELD-9", "@guard:R-ALLOWANCE"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });
    await alice.token("USDT").approveUnderlying(units(3));
    const sent = alice.wallet.prompts.transaction;

    await expect(alice.token("USDT").wrap(units(5))).rejects.toBeInstanceOf(
      InsufficientAllowanceError,
    );

    expect(alice.wallet.prompts.transaction).toBe(sent);
    expect(await alice.publicBalance("USDT")).toBe(units(10));
  },
);

test(
  "a write from a wallet on another network is refused before any prompt",
  { tag: ["@story:S-ERR-9", "@guard:R-CHAIN"] },
  async ({ world }) => {
    const alice = await world.user(
      "alice",
      { USDT: units(10) },
      { walletChainId: SEPOLIA_CHAIN_ID },
    );

    await expect(alice.token("USDT").wrap(units(5))).rejects.toBeInstanceOf(ChainMismatchError);

    expect(alice.wallet.prompts.transaction).toBe(0);
    expect(await alice.publicBalance("USDT")).toBe(units(10));
  },
);

test(
  "a confidential transfer above the balance is refused before any transaction",
  { tag: ["@story:S-TRANSFER-3", "@guard:R-TRANSFER-BALANCE"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });
    const bob = await world.user("bob");
    await alice.token("USDT").shield(units(10));
    const sent = alice.wallet.prompts.transaction;

    await expect(
      alice.token("USDT").confidentialTransfer(bob.address, units(11)),
    ).rejects.toBeInstanceOf(InsufficientConfidentialBalanceError);

    expect(alice.wallet.prompts.transaction).toBe(sent);
    expect(await alice.confidentialBalance("USDT")).toBe(units(10));
    expect(await bob.confidentialBalance("USDT")).toBe(0n);
  },
);

test(
  "a shield the user rejects in the wallet changes nothing",
  { tag: ["@story:S-ERR-1", "@guard:R-WALLET-REJECT"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });
    alice.wallet.rejectNext();

    await expect(alice.token("USDT").shield(units(5))).rejects.toBeInstanceOf(SigningRejectedError);

    expect(await alice.publicBalance("USDT")).toBe(units(10));
    expect(await alice.confidentialBalance("USDT")).toBe(0n);
  },
);

test(
  "a confidential transfer the user rejects in the wallet changes nothing",
  { tag: ["@story:S-ERR-1"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });
    const bob = await world.user("bob");
    await alice.token("USDT").shield(units(10));
    await alice.confidentialBalance("USDT");
    alice.wallet.rejectNext();

    await expect(
      alice.token("USDT").confidentialTransfer(bob.address, units(4)),
    ).rejects.toBeInstanceOf(SigningRejectedError);

    expect(await alice.confidentialBalance("USDT")).toBe(units(10));
  },
);

test(
  "unshielding more than the confidential balance is refused before any transaction",
  { tag: ["@story:S-UNSHIELD-3", "@guard:R-UNSHIELD-BALANCE"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });
    await alice.token("USDT").shield(units(10));
    const sent = alice.wallet.prompts.transaction;

    await expect(alice.token("USDT").unshield(units(11))).rejects.toBeInstanceOf(
      InsufficientConfidentialBalanceError,
    );

    expect(alice.wallet.prompts.transaction).toBe(sent);
    expect(await alice.confidentialBalance("USDT")).toBe(units(10));
  },
);

test(
  "an unshield interrupted after the unwrap resumes after a reload and pays out once",
  {
    tag: [
      "@story:S-RESUME-1",
      "@story:S-RESUME-2",
      "@guard:I-UNSHIELD-ONCE",
      "@guard:R-RESUME-FINALIZED",
    ],
  },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(100) });
    await alice.token("USDT").shield(units(100));
    world.faults.refuseNextRelayer("decryptPublicValuesWithSignatures");

    await expect(alice.token("USDT").unshield(units(40))).rejects.toThrow();
    expect(await alice.publicBalance("USDT")).toBe(0n);

    const reloaded = alice.reload();
    const pending = await reloaded.token("USDT").getPendingUnshield();
    expect(pending).not.toBeNull();

    await reloaded.token("USDT").resumeUnshield(pending!);

    expect(await reloaded.publicBalance("USDT")).toBe(units(40));
    expect(await reloaded.confidentialBalance("USDT")).toBe(units(60));
    expect(await reloaded.token("USDT").getPendingUnshield()).toBeNull();
    const sent = reloaded.wallet.prompts.transaction;
    // A finalized request is recognised on-chain, without the relayer.
    world.faults.refuseNextRelayer("decryptPublicValuesWithSignatures");
    await expect(reloaded.token("USDT").resumeUnshield(pending!)).rejects.toBeInstanceOf(
      UnshieldAlreadyFinalizedError,
    );
    expect(reloaded.wallet.prompts.transaction).toBe(sent);
    expect(await reloaded.publicBalance("USDT")).toBe(units(40));
  },
);

test(
  "an unshield interrupted after the user sped up the unwrap resumes after a reload and pays out",
  { tag: ["@story:S-RESUME-6"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(100) });
    await alice.token("USDT").shield(units(100));
    world.faults.refuseNextRelayer("decryptPublicValuesWithSignatures");

    await expect(
      alice.speedUp(() => alice.token("USDT").unshield(units(40))),
    ).rejects.toBeInstanceOf(DecryptionFailedError);

    const reloaded = alice.reload();
    const pending = await reloaded.token("USDT").getPendingUnshield();
    await reloaded.token("USDT").resumeUnshield(pending!);

    expect(await reloaded.publicBalance("USDT")).toBe(units(40));
    expect(await reloaded.token("USDT").getPendingUnshield()).toBeNull();
  },
);

test(
  "reading a balance asks for one permit signature, then reuses it after a reload",
  { tag: ["@story:S-BALANCE-2", "@story:S-PERMIT-8", "@guard:I-PERMIT-ONCE"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });
    await alice.token("USDT").shield(units(10));

    await alice.confidentialBalance("USDT");
    await alice.confidentialBalance("USDT");
    expect(alice.wallet.prompts.typedData).toBe(1);

    const reloaded = alice.reload();
    expect(await reloaded.confidentialBalance("USDT")).toBe(units(10));
    expect(reloaded.wallet.prompts.typedData).toBe(0);
  },
);

test(
  "a balance read the user refuses to sign for reveals nothing and can be retried",
  { tag: ["@story:S-BALANCE-8", "@story:S-ERR-2", "@guard:R-PERMIT-REJECT"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });
    await alice.token("USDT").shield(units(10));
    alice.wallet.rejectNext();

    await expect(alice.confidentialBalance("USDT")).rejects.toBeInstanceOf(SigningRejectedError);
    expect(await alice.confidentialBalance("USDT")).toBe(units(10));
  },
);

test(
  "unshield all empties the confidential balance into public tokens",
  { tag: ["@story:S-UNSHIELD-4"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDC: units(30) });
    await alice.token("USDC").shield(units(30));

    await alice.token("USDC").unshieldAll();

    expect(await alice.publicBalance("USDC")).toBe(units(30));
    expect(await alice.confidentialBalance("USDC")).toBe(0n);
  },
);

test(
  "an operator moves the holder's tokens only after being approved",
  {
    tag: [
      "@story:S-OPERATOR-1",
      "@story:S-TRANSFERFROM-1",
      "@story:S-TRANSFERFROM-2",
      "@guard:R-OPERATOR",
    ],
  },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(50) });
    const bob = await world.user("bob");
    const carol = await world.user("carol");
    await alice.token("USDT").shield(units(50));

    expect(await bob.token("USDT").isOperator(alice.address, bob.address)).toBe(false);
    await expect(
      bob.token("USDT").confidentialTransferFrom(alice.address, carol.address, units(5)),
    ).rejects.toBeInstanceOf(TransactionRevertedError);

    await alice.token("USDT").setOperator(bob.address);
    expect(await bob.token("USDT").isOperator(alice.address, bob.address)).toBe(true);
    await bob.token("USDT").confidentialTransferFrom(alice.address, carol.address, units(20));

    expect(await alice.confidentialBalance("USDT")).toBe(units(30));
    expect(await carol.confidentialBalance("USDT")).toBe(units(20));
  },
);

test(
  "an operator approval ends at its expiry or when the holder revokes it",
  { tag: ["@story:S-OPERATOR-2", "@story:S-OPERATOR-3", "@guard:R-OPERATOR-ENDED"] },
  async ({ world }) => {
    const alice = await world.user("alice");
    const bob = await world.user("bob");
    const carol = await world.user("carol");
    const token = alice.token("USDT");

    await token.setOperator(bob.address, (await world.now()) + 60);
    expect(await token.isOperator(alice.address, bob.address)).toBe(true);
    await world.advanceTime(120);
    expect(await token.isOperator(alice.address, bob.address)).toBe(false);

    await token.setOperator(carol.address);
    expect(await token.isOperator(alice.address, carol.address)).toBe(true);
    await token.setOperator(carol.address, 0);
    expect(await token.isOperator(alice.address, carol.address)).toBe(false);
  },
);
