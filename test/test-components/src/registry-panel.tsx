"use client";

import {
  useConfidentialTokenAddress,
  useIsConfidentialTokenValid,
  useListPairs,
  useTokenAddress,
  useWrappersRegistryAddress,
} from "@zama-fhe/react-sdk";
import type { Address } from "@zama-fhe/sdk";

export function RegistryPanel({
  tokenAddress,
  confidentialTokenAddress,
}: {
  tokenAddress: Address;
  confidentialTokenAddress: Address;
}) {
  const registryAddress = useWrappersRegistryAddress();
  const pairs = useListPairs();
  const confidentialLookup = useConfidentialTokenAddress({ tokenAddress });
  const tokenLookup = useTokenAddress({ confidentialTokenAddress });
  const isValid = useIsConfidentialTokenValid({ confidentialTokenAddress });

  return (
    <div className="space-y-8" data-testid="registry-panel">
      <section className="space-y-2">
        <h2 className="text-xl font-semibold text-white">Registry Pairs</h2>
        {registryAddress && (
          <p className="text-sm text-zama-gray" data-testid="registry-address">
            Registry: {registryAddress}
          </p>
        )}
        {pairs.data && (
          <p className="text-sm text-zama-gray" data-testid="registry-pairs-total">
            Registered pairs: {pairs.data.total}
          </p>
        )}
        <ul className="space-y-1">
          {pairs.data?.items.map((pair) => (
            <li
              key={pair.confidentialTokenAddress}
              className="text-sm text-zama-gray"
              data-testid="registry-pair"
            >
              {pair.tokenAddress} → {pair.confidentialTokenAddress}
            </li>
          ))}
        </ul>
        {pairs.isError && (
          <p className="text-zama-error" data-testid="registry-pairs-error">
            Error: {pairs.error.message}
          </p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold text-white">Lookups</h2>
        {confidentialLookup.data !== undefined && (
          <p className="text-sm text-zama-gray" data-testid="registry-confidential-lookup">
            Confidential token: {String(confidentialLookup.data)}
          </p>
        )}
        {tokenLookup.data !== undefined && (
          <p className="text-sm text-zama-gray" data-testid="registry-token-lookup">
            Underlying token: {String(tokenLookup.data)}
          </p>
        )}
        {isValid.data !== undefined && (
          <p className="text-sm text-zama-gray" data-testid="registry-is-valid">
            Is valid confidential token: {String(isValid.data)}
          </p>
        )}
      </section>
    </div>
  );
}
