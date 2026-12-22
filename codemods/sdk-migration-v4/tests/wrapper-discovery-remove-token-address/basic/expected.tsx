import { useWrapperDiscovery, useWrapperDiscoverySuspense } from "@zama-fhe/react-sdk";
import { wrapperDiscoveryQueryOptions } from "@zama-fhe/sdk/query";

export function Panel({ tokenAddress, erc20Address, sdk }: any) {
  const a = useWrapperDiscovery({ erc20Address });
  const b = useWrapperDiscoverySuspense({ erc20Address });
  const c = wrapperDiscoveryQueryOptions(sdk.registry, { erc20Address: erc20Address });
  const d = wrapperDiscoveryQueryOptions(sdk.registry, { erc20Address: tokenAddress });
  return { a, b, c, d };
}
