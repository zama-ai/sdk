"use client";

import type { Address } from "@zama-fhe/sdk";
import { confidentialTokenAddressQueryOptions } from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";
import { useQuery } from "../utils/query";
import { useWrappersRegistryAddress } from "./use-wrappers-registry-address";

/**
 * Looks up the confidential token registered for a plain token.
 *
 * @returns Query result with `data` as the confidential token address, or `null` if none is registered or it was revoked.
 */
export function useConfidentialTokenAddress({
  tokenAddress,
}: {
  tokenAddress: Address | undefined;
}) {
  const sdk = useZamaSDK();
  const registryAddress = useWrappersRegistryAddress();

  return useQuery<Address | null>(
    confidentialTokenAddressQueryOptions(sdk, { registryAddress, tokenAddress }),
  );
}
