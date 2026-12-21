import type { Address } from "@zama-fhe/sdk";
import { useSearchParams } from "react-router";
import { WrapperDiscoveryPanel } from "@zama-fhe/test-components";

export default function WrapperDiscoveryPage() {
  const [searchParams] = useSearchParams();
  const erc20Address = (searchParams.get("erc20Address") as Address | undefined) ?? undefined;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Wrapper Discovery</h1>
      <WrapperDiscoveryPanel erc20Address={erc20Address} />
    </div>
  );
}
