"use client";

import { createStakingClient, type StakingClient } from "@zama-fhe/sdk/staking";
import { useMemo } from "react";
import { useZamaSDK } from "../provider";

/**
 * A {@link StakingClient} for the SDK in context.
 *
 * @returns The same client while the SDK in context stays.
 */
export function useStakingClient(): StakingClient {
  const sdk = useZamaSDK();
  return useMemo(() => createStakingClient(sdk), [sdk]);
}
