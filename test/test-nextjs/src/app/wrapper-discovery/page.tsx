import { WrapperDiscoveryPanel } from "@zama-fhe/test-components";
import { getAddress } from "viem";

export default async function WrapperDiscoveryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const erc20Address = params.erc20Address ? getAddress(params.erc20Address) : undefined;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Wrapper Discovery</h1>
      <WrapperDiscoveryPanel erc20Address={erc20Address} />
    </div>
  );
}
