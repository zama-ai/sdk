import type { PublicActions, TestActions } from "viem";

/**
 * Moves anvil's clock a minute ahead of the wall clock. The cleartext KMS verifier reverts with
 * `CleartextErrorStartTimestampInFuture` on a permit that starts after the latest block, and
 * snapshot reverts rewind anvil's clock.
 */
export async function keepChainAheadOfWallClock(
  client: Pick<PublicActions, "getBlock"> & Pick<TestActions, "increaseTime" | "mine">,
): Promise<void> {
  const { timestamp } = await client.getBlock();
  const lag = Math.floor(Date.now() / 1000) + 60 - Number(timestamp);
  if (lag > 0) {
    await client.increaseTime({ seconds: lag });
    // The new time applies from the next block, so mine one for calls to see it.
    await client.mine({ blocks: 1 });
  }
}
