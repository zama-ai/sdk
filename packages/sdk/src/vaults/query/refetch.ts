import { JOIN_MARGIN_SECONDS } from "../next-batch";
import type { OpenBatch } from "../types";

/** How often a batch waiting for a keeper is read again. */
const KEEPER_POLL_MS = 15_000;

// A timer delay above 2^31 - 1 ms overflows and fires at once.
const MAX_REFETCH_MS = 60 * 60 * 1000;

// One second past chain time `at`, so the read lands after the change.
function refetchAt(at: bigint, observedAt: bigint): number {
  return Math.min(Number(at - observedAt) * 1000 + 1000, MAX_REFETCH_MS);
}

/**
 * How long to wait before reading an unsettled batch again. With `awaitsKeeper`, a keeper can
 * settle it at any time, so it polls before `nextChangeAt` too.
 */
export function unsettledRefetchInterval(
  read: { readonly nextChangeAt: bigint | null; readonly observedAt: bigint },
  awaitsKeeper: boolean,
): number {
  if (read.nextChangeAt === null) {
    return KEEPER_POLL_MS;
  }
  const untilEdge = refetchAt(read.nextChangeAt, read.observedAt);
  return awaitsKeeper ? Math.min(untilEdge, KEEPER_POLL_MS) : untilEdge;
}

/**
 * Reads again one second after the soonest batch comes within {@link JOIN_MARGIN_SECONDS} of its
 * due time, when joins may move on, then every {@link KEEPER_POLL_MS} until a keeper dispatches it.
 * `false` while no batch is open.
 */
export function openBatchesRefetchInterval(
  read: readonly Pick<OpenBatch, "paused" | "dispatchableAt" | "observedAt">[] | undefined,
): number | false {
  const waits = (read ?? [])
    .filter((batch) => !batch.paused)
    .map((batch) => {
      const movesAt = batch.dispatchableAt - JOIN_MARGIN_SECONDS;
      return movesAt > batch.observedAt ? refetchAt(movesAt, batch.observedAt) : KEEPER_POLL_MS;
    });
  return waits.length === 0 ? false : Math.min(...waits);
}
