import { wrapperDiscoveryQueryOptions } from "@zama-fhe/sdk/query";
import { readConfidentialTokenAddressContract, readTokenAddressContract } from "@zama-fhe/sdk/viem";
import { useTokenAddress } from "@zama-fhe/react-sdk";

export async function Panel({ sdk, client, registry, address }: any) {
  // TODO(zama-v4): returns Address | null directly instead of [isValid, Address]. Remove tuple destructuring and isValid checks.
  const lookup = useTokenAddress({ address });
  // TODO(zama-v4): wrapperDiscoveryQueryOptions now takes a ZamaSDK instance instead of WrappersRegistry. Pass erc20Address and registryAddress; without either the query stays disabled.
  const options = wrapperDiscoveryQueryOptions(sdk.registry, { erc20Address: address });
  // TODO(zama-v4): getConfidentialToken / getUnderlyingToken return Address | null directly, and replace getConfidentialTokenAddress / getTokenAddress, which returned [isValid, Address]. Remove tuple destructuring, isValid checks and property access.
  const underlying = await sdk.registry.getUnderlyingToken(address);
  // TODO(zama-v4): decodes only an upgraded registry, as an Address (the zero address when not registered) instead of [isValid, Address]. Use WrappersRegistry.getConfidentialToken to support both registry versions.
  const raw = await readConfidentialTokenAddressContract(client, registry, address);
  // TODO(zama-v4): removed in v4. Use WrappersRegistry.getUnderlyingToken, which returns Address | null instead of [isValid, Address].
  const reverse = await readTokenAddressContract(client, registry, address);
  return { lookup, options, underlying, raw, reverse };
}
