import { RelayerRequestFailedError, isRetryable } from "@zama-fhe/sdk";
import { expect, units, worldTest as test } from "../../fixtures/world";

test(
  "a relayer timeout while encrypting a transfer is retryable, a relayer server error is not, and neither moves funds",
  { tag: ["@story:S-ERR-3", "@guard:R-RELAYER-FAILURE"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });
    const bob = await world.user("bob");
    await alice.token("USDT").shield(units(10));
    const transfer = () =>
      alice
        .token("USDT")
        .confidentialTransfer(bob.address, units(4))
        .catch((caught: unknown) => caught);

    world.faults.timeOutNextRelayer("encryptValues");
    const timeout = await transfer();
    world.faults.failNextRelayer("encryptValues", 503);
    const serverError = await transfer();

    expect(timeout).toBeInstanceOf(RelayerRequestFailedError);
    expect(isRetryable(timeout)).toBe(true);
    expect(serverError).toBeInstanceOf(RelayerRequestFailedError);
    expect(serverError).toMatchObject({ statusCode: 503 });
    expect(isRetryable(serverError)).toBe(false);
    expect(await alice.confidentialBalance("USDT")).toBe(units(10));
    await alice.token("USDT").confidentialTransfer(bob.address, units(4));
    expect(await bob.confidentialBalance("USDT")).toBe(units(4));
  },
);

test(
  "an unshield finished on another device is cleared here without a prompt",
  { tag: ["@story:S-RESUME-3", "@guard:I-PENDING-CLEARED"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(100) });
    await alice.token("USDT").shield(units(100));
    world.faults.refuseNextRelayer("decryptPublicValuesWithSignatures");
    await expect(alice.token("USDT").unshield(units(40))).rejects.toThrow();
    const pending = await alice.token("USDT").getPendingUnshield();
    expect(pending).not.toBeNull();

    await alice.otherDevice().token("USDT").resumeUnshield(pending!);

    const reloaded = alice.reload();
    expect(await reloaded.token("USDT").getPendingUnshield()).toBeNull();
    expect(reloaded.wallet.prompts).toEqual({ message: 0, typedData: 0, transaction: 0 });
    expect(await reloaded.publicBalance("USDT")).toBe(units(40));
  },
);

test(
  "saved data the SDK cannot read costs a new permit signature, not a failure",
  { tag: ["@story:S-PERMIT-10", "@guard:I-SAVED-DATA"] },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });
    await alice.token("USDT").shield(units(10));
    await alice.confidentialBalance("USDT");

    alice.storage.corrupt();
    const reloaded = alice.reload();

    expect(await reloaded.confidentialBalance("USDT")).toBe(units(10));
    expect(reloaded.wallet.prompts.typedData).toBe(1);
    expect(await reloaded.token("USDT").getPendingUnshield()).toBeNull();
  },
);

test(
  "a permit the relayer rejects for an outdated KMS context costs one new signature, not a failure",
  { tag: "@story:S-PERMIT-11" },
  async ({ world }) => {
    const alice = await world.user("alice", { USDT: units(10) });
    await alice.token("USDT").shield(units(10));
    const rejected = Object.assign(new Error("relayer answered HTTP 400"), {
      name: "RelayerResponseApiError",
      status: 400,
    });
    world.faults.refuseNextRelayer(
      "decryptValues",
      Object.assign(new Error("sign a new permit", { cause: rejected }), {
        name: "InvalidSignedPermitError",
      }),
    );

    expect(await alice.confidentialBalance("USDT")).toBe(units(10));
    expect(alice.wallet.prompts.typedData).toBe(2);
  },
);
