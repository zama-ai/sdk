import type { FheChain } from "./types";

const TOKEN_LIST_BASE_URL =
  "https://raw.githubusercontent.com/zama-ai/protocol-registry/main/tokenlist";

/**
 * Mainnet network configuration (chainId 1).
 */
export const mainnet = Object.freeze({
  id: 1,
  gatewayChainId: 261131,
  relayerUrl: "https://relayer.mainnet.zama.org",
  network: "https://ethereum-rpc.publicnode.com",
  aclContractAddress: "0xcA2E8f1F656CD25C01F05d0b243Ab1ecd4a8ffb6",
  kmsContractAddress: "0x77627828a55156b04Ac0DC0eb30467f1a552BB03",
  inputVerifierContractAddress: "0xCe0FC2e05CFff1B719EFF7169f7D80Af770c8EA2",
  verifyingContractAddressDecryption: "0x0f6024a97684f7d90ddb0fAAD79cB15F2C888D24",
  verifyingContractAddressInputVerification: "0xcB1bB072f38bdAF0F328CdEf1Fc6eDa1DF029287",
  registryAddress: "0xeb5015fF021DB115aCe010f23F55C2591059bBA0",
  tokenListUrl: `${TOKEN_LIST_BASE_URL}/ethereum.tokenlist.json`,
  vaultRouterAddress: "0x11c6Acfd368DDFAB97d15649eB8043C0197fac4C",
  protocolConfigContractAddress: "0xD8236B57394f90726b26aB25D38CeAC776E1a7C4",
  keyVerification: { contract: "0xf102cC9A9D2174630c394f5b7B7D63104E348daa" },
} as const satisfies FheChain);

/**
 * Polygon mainnet network configuration (chainId 137).
 */
export const polygon = Object.freeze({
  id: 137,
  gatewayChainId: 261131,
  relayerUrl: "https://relayer.mainnet.zama.org",
  network: "https://polygon-bor-rpc.publicnode.com",
  aclContractAddress: "0x6737F17e31cf26a1b62fb0362acC5a16CB156F49",
  kmsContractAddress: "0x14e609595474874Dd6b6128376E336EfADfdBE37",
  inputVerifierContractAddress: "0xf40BD204B035522EaAc8E5afAdc55113Acac96ca",
  verifyingContractAddressDecryption: "0x0f6024a97684f7d90ddb0fAAD79cB15F2C888D24",
  verifyingContractAddressInputVerification: "0xcB1bB072f38bdAF0F328CdEf1Fc6eDa1DF029287",
  registryAddress: "0xc8908569868758dAF814B5a8b96bBc44D1653d54",
  protocolConfigContractAddress: "0x17f62Ab3A1Ea519703cD597410147A30Fa1a7f1e",
  tokenListUrl: `${TOKEN_LIST_BASE_URL}/polygon.tokenlist.json`,
  keyVerification: { chain: mainnet },
} as const satisfies FheChain);

/**
 * Sepolia testnet network configuration (chainId 11155111).
 */
export const sepolia = Object.freeze({
  id: 11155111,
  gatewayChainId: 10901,
  relayerUrl: "https://relayer.testnet.zama.org",
  network: "https://ethereum-sepolia-rpc.publicnode.com",
  aclContractAddress: "0xf0Ffdc93b7E186bC2f8CB3dAA75D86d1930A433D",
  kmsContractAddress: "0xbE0E383937d564D7FF0BC3b46c51f0bF8d5C311A",
  inputVerifierContractAddress: "0xBBC1fFCdc7C316aAAd72E807D9b0272BE8F84DA0",
  verifyingContractAddressDecryption: "0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478",
  verifyingContractAddressInputVerification: "0x483b9dE06E4E4C7D35CCf5837A1668487406D955",
  registryAddress: "0x2f0750Bbb0A246059d80e94c454586a7F27a128e",
  tokenListUrl: `${TOKEN_LIST_BASE_URL}/ethereum_sepolia.tokenlist.json`,
  vaultRouterAddress: "0xD5BBFF95F3401aeC3B111664F6b72EdAe73814e8",
  protocolConfigContractAddress: "0x51f9AFBc89Ea792e1a21a12AB802ab58D4dbee83",
  keyVerification: { contract: "0x77389113d7000EcBCfc2bDed57202f5f46109934" },
} as const satisfies FheChain);

/**
 * Polygon Amoy testnet network configuration (chainId 80002).
 *
 * Ships without a wrappers registry or token list: set `registryAddress` to
 * your own deployment to use token operations, and `tokenListUrl` to list pairs.
 */
export const polygonAmoy = Object.freeze({
  id: 80002,
  gatewayChainId: 10901,
  relayerUrl: "https://relayer.testnet.zama.org",
  network: "https://polygon-amoy-bor-rpc.publicnode.com",
  aclContractAddress: "0xD99Cb9Fc3c42c87f2A4A12e8Fd60318d6bDdf985",
  kmsContractAddress: "0xCD1D89E311bce4C8DEa9a0857a0c9A4E153D4041",
  inputVerifierContractAddress: "0x6e5A7D8b0c645467Cba7e62D6624917085118631",
  verifyingContractAddressDecryption: "0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478",
  verifyingContractAddressInputVerification: "0x483b9dE06E4E4C7D35CCf5837A1668487406D955",
  registryAddress: undefined,
  tokenListUrl: undefined,
  protocolConfigContractAddress: "0x4CcF009Aba90D04f52b31fc7aDdE240578aFe10F",
  keyVerification: { chain: sepolia },
} as const satisfies FheChain);

/**
 * Hoodi testnet configuration (chainId 560048).
 *
 * Hoodi does not have full FHE infrastructure: use it with `cleartext()` transport.
 * Contract addresses match the cleartext deployment. Ships without a wrappers
 * registry: set `registryAddress` to your own deployment to use token operations.
 */
export const hoodi = Object.freeze({
  id: 560048,
  gatewayChainId: 100733346448153,
  relayerUrl: "",
  network: "https://rpc.hoodi.ethpandaops.io",
  aclContractAddress: "0xC03f4C60d8486C6Be43fF5dD12bdC395357F9B5f",
  kmsContractAddress: "0x2ffab77C66a8C1956029C4cB9F69BF6C567C34CE",
  inputVerifierContractAddress: "0x5858a51C018958dc017e224da558f41E0Cf9D88B",
  verifyingContractAddressDecryption: "0xEaaA2FC6BC259dF015Aa7Dc8e59e0B67df622721",
  verifyingContractAddressInputVerification: "0x6189F6c0c3E40B4a3c72ec86262295D78d845297",
  protocolConfigContractAddress: "0x76B667103277ca7D5EA7dD58D8f65e2F21B998a6",
  // TODO: set the wrappers registry deployed on this stack.
  registryAddress: undefined,
  tokenListUrl: undefined,
  executorAddress: "0x99a173f222c87a6B9Ae5087aEA65E623DDd96B21",
} as const satisfies FheChain);

/**
 * BNB Smart Chain testnet configuration (chainId 97, Chapel).
 */
export const bscTestnet = Object.freeze({
  id: 97,
  gatewayChainId: 10901,
  relayerUrl: "https://relayer.testnet.zama.org",
  network: "https://bsc-testnet.bnbchain.org",
  aclContractAddress: "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36",
  kmsContractAddress: "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB",
  inputVerifierContractAddress: "0xDd378841F0125656b97818d9d371e1027Df4c424",
  verifyingContractAddressDecryption: "0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478",
  verifyingContractAddressInputVerification: "0x483b9dE06E4E4C7D35CCf5837A1668487406D955",
  registryAddress: "0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43",
  protocolConfigContractAddress: "0xC320dd3d4e15D8E4c20dff42fE09Aa936A88b3ED",
  tokenListUrl: `${TOKEN_LIST_BASE_URL}/bsc_testnet.tokenlist.json`,
  keyVerification: { chain: sepolia },
} as const satisfies FheChain);

/**
 * Hardhat local network configuration (chainId 31337).
 *
 * Local cleartext host stack (Hardhat plugin 0.14). It includes the `ProtocolConfig` address, so
 * the SDK signs V2 permits. Pass a custom chain if your deployment uses other addresses.
 */
export const hardhat = Object.freeze({
  id: 31337,
  gatewayChainId: 100733346448153,
  relayerUrl: "",
  network: "http://127.0.0.1:8545",
  aclContractAddress: "0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D",
  inputVerifierContractAddress: "0x36772142b74871f255CbD7A3e89B401d3e45825f",
  kmsContractAddress: "0x901F8942346f7AB3a01F6D7613119Bca447Bb030",
  verifyingContractAddressDecryption: "0xEaaA2FC6BC259dF015Aa7Dc8e59e0B67df622721",
  verifyingContractAddressInputVerification: "0x6189F6c0c3E40B4a3c72ec86262295D78d845297",
  registryAddress: undefined,
  tokenListUrl: undefined,
  executorAddress: "0xe3a9105a3a932253A70F126eb1E3b589C643dD24",
  protocolConfigContractAddress: "0x44aA028fd264C76BF4A8f8B4d8A5272f6AE25CAc",
} as const satisfies FheChain);

/** Alias for {@link hardhat}. */
export const anvil = hardhat;

/**
 * Built-in chain configurations keyed by chain ID.
 */
export const chains: Record<number, FheChain> = Object.freeze({
  [mainnet.id]: mainnet,
  [polygon.id]: polygon,
  [sepolia.id]: sepolia,
  [polygonAmoy.id]: polygonAmoy,
  [hoodi.id]: hoodi,
  [bscTestnet.id]: bscTestnet,
  [hardhat.id]: hardhat,
});
