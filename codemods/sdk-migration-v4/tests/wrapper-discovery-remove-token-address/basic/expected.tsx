import { useWrapperDiscovery, useWrapperDiscoverySuspense } from "@zama-fhe/react-sdk";
import { wrapperDiscoveryQueryOptions } from "@zama-fhe/sdk/query";

export function Panel({ tokenAddress, erc20Address, registryAddress, rest, sdk }: any) {
  const a = useWrapperDiscovery({ erc20Address });
  const b = useWrapperDiscoverySuspense({ erc20Address });
  const c = useWrapperDiscovery({ ...rest });
  const d = useWrapperDiscovery({
    // cache scope
    // the underlying ERC-20
    erc20Address,
  });
  const e = wrapperDiscoveryQueryOptions(sdk.registry, { registryAddress });
  return { a, b, c, d, e };
}
