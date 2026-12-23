import { useWrapperDiscovery, useWrapperDiscoverySuspense } from "@zama-fhe/react-sdk";
import { wrapperDiscoveryQueryOptions } from "@zama-fhe/sdk/query";

export function Panel({ tokenAddress, erc20Address, registryAddress, rest, sdk }: any) {
  const a = useWrapperDiscovery({ tokenAddress, erc20Address });
  const b = useWrapperDiscoverySuspense({ erc20Address, tokenAddress: "0xConf" });
  const c = useWrapperDiscovery({ ...rest, tokenAddress: tokenAddress });
  const d = useWrapperDiscovery({
    // cache scope
    tokenAddress,
    // the underlying ERC-20
    erc20Address,
  });
  const e = wrapperDiscoveryQueryOptions(sdk.registry, { tokenAddress, registryAddress });
  return { a, b, c, d, e };
}
