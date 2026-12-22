import { useWrapperDiscovery, useWrapperDiscoverySuspense } from "@zama-fhe/react-sdk";
import { wrapperDiscoveryQueryOptions } from "@zama-fhe/sdk/query";

export function Panel({ tokenAddress, erc20Address, sdk }: any) {
  const a = useWrapperDiscovery({ tokenAddress, erc20Address });
  const b = useWrapperDiscoverySuspense({ tokenAddress: "0xConf", erc20Address });
  const c = wrapperDiscoveryQueryOptions(sdk.registry, { tokenAddress: erc20Address });
  const d = wrapperDiscoveryQueryOptions(sdk.registry, { tokenAddress });
  return { a, b, c, d };
}
