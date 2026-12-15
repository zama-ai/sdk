import { getAddress } from "viem";
import deployments from "../../../contracts/deployments.json" with { type: "json" };

/** Addresses the anvil deploy writes, under the token names the tests use. */
export const DEPLOYED = {
  USDT: getAddress(deployments.USDT),
  cUSDT: getAddress(deployments.cUSDT),
  USDC: getAddress(deployments.erc20),
  cUSDC: getAddress(deployments.cToken),
  ERC1363: getAddress(deployments.ERC1363),
  cERC1363: getAddress(deployments.cERC1363),
  wrappersRegistry: getAddress(deployments.wrappersRegistry),
  confidentialReceiver: getAddress(deployments.confidentialReceiver),
} as const;

/** `mint` and `balanceOf` of the deployed test ERC-20s; anyone can mint. */
export const testErc20Abi = [
  {
    type: "function",
    name: "mint",
    stateMutability: "nonpayable",
    inputs: [
      { name: "account", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;
