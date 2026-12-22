import { wrapperDiscoveryQueryOptions } from "@zama-fhe/sdk/query";
import { readConfidentialTokenAddressContract, readTokenAddressContract } from "@zama-fhe/sdk/viem";
import { useTokenAddress } from "@zama-fhe/react-sdk";

export async function Panel({ sdk, client, registry, address }: any) {
  const lookup = useTokenAddress({ address });
  const options = wrapperDiscoveryQueryOptions(sdk.registry, { erc20Address: address });
  const underlying = await sdk.registry.getUnderlyingToken(address);
  const raw = await readConfidentialTokenAddressContract(client, registry, address);
  const reverse = await readTokenAddressContract(client, registry, address);
  return { lookup, options, underlying, raw, reverse };
}
