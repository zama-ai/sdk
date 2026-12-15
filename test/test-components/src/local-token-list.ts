/** An address no registry lists. */
const NOT_A_WRAPPER = "0x000000000000000000000000000000000000dEaD";

/** The local deployment's addresses the token list is built from. */
interface LocalDeployments {
  erc20: string;
  cToken: string;
  USDT: string;
  cUSDT: string;
  ERC1363: string;
  cERC1363: string;
}

/**
 * A Token Lists URL (as a `data:` URL) for the local anvil deployment: its three
 * registered pairs in reverse registration order, so a listing read from it
 * differs from the on-chain enumeration, plus one entry the registry does not
 * list, which `listPairs` must drop.
 */
export function localTokenListUrl(deployments: LocalDeployments, chainId: number): string {
  const entry = (underlying: string, address: string) => ({
    chainId,
    address,
    extensions: { underlying },
  });
  const tokens = [
    entry(deployments.ERC1363, deployments.cERC1363),
    entry(deployments.USDT, deployments.cUSDT),
    entry(deployments.erc20, deployments.cToken),
    entry(deployments.USDT, NOT_A_WRAPPER),
  ];
  return `data:application/json,${encodeURIComponent(JSON.stringify({ name: "Local", tokens }))}`;
}
