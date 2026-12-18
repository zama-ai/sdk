"use client";

import type { Address } from "@zama-fhe/sdk";
import { tokenAddressQueryOptions } from "@zama-fhe/sdk/query";
import { useZamaSDK } from "../provider";
import { useQuery } from "../utils/query";
import { useWrappersRegistryAddress } from "./use-wrappers-registry-address";

/**
 * Looks up the plain token of a registered confidential token.
 *
 * @returns Query result with `data` as the plain ERC-20 address, or `null` if the token is not registered.
 */
export function useTokenAddress({
  confidentialTokenAddress,
}: {
  confidentialTokenAddress: Address | undefined;
}) {
  const sdk = useZamaSDK();
  const registryAddress = useWrappersRegistryAddress();

  return useQuery<Address | null>(
    tokenAddressQueryOptions(sdk, { registryAddress, confidentialTokenAddress }),
  );
}
