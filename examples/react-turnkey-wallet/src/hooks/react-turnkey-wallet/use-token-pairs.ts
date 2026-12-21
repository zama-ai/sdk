import { useMemo } from "react";
import { useListPairs } from "@zama-fhe/react-sdk";
import type { TokenWrapperPairWithMetadata } from "@zama-fhe/sdk";
import type { Address } from "viem";

export function useTokenPairs(selectedTokenAddressState: Address | null) {
  const { data: pairsData, isPending: isRegistryPending } = useListPairs({ metadata: true });

  // `useListPairs` returns a union of pair types; `metadata: true` yields the metadata one, so
  // the filter only narrows the type.
  const pairs = useMemo(
    () =>
      (pairsData?.items ?? []).filter(
        (pair): pair is TokenWrapperPairWithMetadata => "underlying" in pair,
      ),
    [pairsData],
  );

  const selectedTokenAddress =
    selectedTokenAddressState ?? pairs[0]?.confidentialTokenAddress ?? null;

  const selectedPair = useMemo(
    () => pairs.find((pair) => pair.confidentialTokenAddress === selectedTokenAddress) ?? null,
    [selectedTokenAddress, pairs],
  );

  return { isRegistryPending, pairs, selectedTokenAddress, selectedPair };
}
