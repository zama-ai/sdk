"use client";

import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { formatEther } from "viem";
import { useBalance, useConnection, useSwitchChain } from "wagmi";
import { useListPairs } from "@zama-fhe/react-sdk";
import { ConfigurationError, type Address, type TokenWrapperPairWithMetadata } from "@zama-fhe/sdk";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import {
  ActionScreen,
  AppHeader,
  AppTabs,
  MainnetBanner,
  NetworkPicker,
  TokenSelector,
  type AppTab,
  type TokenListError,
  type TokenView,
} from "@/components/PageChrome";
import { NoTokenPanel, SelectedTokenPanel } from "@/components/SelectedTokenPanel";
import { VaultsTab } from "@/components/vaults/VaultsTab";
import { ENVIRONMENTS, isCustomized, labelFor, networkId } from "@/lib/environment";
import { useEnabledNetworks } from "@/lib/hooks";
import { networkForChain, networks } from "@/lib/networks";
import { useWalletConnection } from "@/lib/wallet";
import { useEnvironment } from "@/providers";

const TITLE = "Confidential Token Quickstart";

export default function Home() {
  // ── Wagmi hooks: wallet state managed reactively by wagmi ────────────────────
  // The Zama wagmi config adapter subscribes to wagmi connection state internally,
  // so account and chain changes are handled automatically, with no manual eth_accounts
  // polling or walletKey/refSeededRef remount pattern needed.
  // Connect/disconnect go through lib/wallet.tsx, which backs them with either the Dynamic
  // connect dialog or wagmi's injected connector; wagmi state is the same in both modes.
  const { address, chainId, isConnected } = useConnection();
  const {
    connect,
    connectPasskey,
    passkeyNetworkLabel,
    disconnect,
    isConnecting,
    isDisconnecting,
    connectError,
  } = useWalletConnection();
  const { mutate: switchChain, isPending: isSwitching, error: switchError } = useSwitchChain();
  const [tab, setTab] = useState<AppTab>("tokens");
  // Held here so the selected token survives a visit to the Vaults tab.
  const [selectedTokenAddress, setSelectedTokenAddress] = useState<Address | null>(null);

  // Networks the server can serve: cleartext rows always, relayer rows only when it has a
  // relayer URL for them. Mainnet stays hidden until a deployment opts in.
  const {
    data: served,
    isPending: isNetworksPending,
    isFetching: isNetworksFetching,
    isError: isNetworksError,
    refetch: refetchNetworks,
  } = useEnabledNetworks();
  const enabledNetworks = served?.enabled ?? [];
  const activeKey = networkForChain(chainId);
  const activeNetwork = activeKey && enabledNetworks.includes(activeKey) ? activeKey : undefined;
  const network = activeNetwork && networks[activeNetwork];

  // The published react-sdk this example installs caches the provider's chain id for 30 s, so
  // after a switch the token list would keep showing the previous network's tokens. Refetch it
  // on every chain change. Remove once the example installs a react-sdk that does this itself.
  const queryClient = useQueryClient();
  const { env, setEnv } = useEnvironment();
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: zamaQueryKeys.wrappersRegistry.chainId() });
  }, [chainId, queryClient]);

  // Native balance via the wagmi transport; it auto-updates on account or chain switch. The
  // token panel refetches this same key after actions; useBalance shares wagmi's query
  // cache by key, so this header copy updates too.
  const { data: nativeBalance } = useBalance({
    address,
    query: { enabled: isConnected && network !== undefined },
  });

  // One option per network, plus one per network the custom environment changes and serves.
  const options = enabledNetworks.flatMap((key) => {
    const envs = served?.custom.includes(key) ? ENVIRONMENTS : (["default"] as const);
    return envs.map((optionEnv) => ({
      key,
      env: optionEnv,
      id: networkId(key, optionEnv),
      label: labelFor(key, optionEnv),
    }));
  });

  const picker = (
    <NetworkPicker
      options={options}
      value={activeNetwork ? networkId(activeNetwork, env) : ""}
      pending={isSwitching}
      onChange={(id) => {
        const option = options.find((option) => option.id === id);
        if (!option) return;
        // Only networks the custom environment changes pick an environment. It is set before the
        // switch: wagmi reports the new chain before the switch resolves, and the environments
        // differ only on that chain.
        const previous = env;
        if (isCustomized(option.key)) setEnv(option.env);
        const target = networks[option.key].chain.id;
        if (target !== chainId) {
          switchChain({ chainId: target }, { onError: () => setEnv(previous) });
        }
      }}
      error={switchError && "Could not switch network. Please switch manually in your wallet."}
    />
  );

  // ── Screen 1: No wallet connected ─────────────────────────────────────────
  if (!isConnected || !address) {
    // wagmi surfaces ProviderNotFoundError when no injected wallet is available.
    // Cast to string: wagmi's error discriminant union doesn't include ProviderNotFoundError
    // but the injected() connector does throw it at runtime when window.ethereum is absent.
    const isNoWallet = (connectError?.name as string) === "ProviderNotFoundError";
    return (
      <ActionScreen
        title={TITLE}
        description="Connect your wallet to interact with ERC-7984 confidential tokens."
        actionLabel="Connect Wallet"
        pendingLabel="Connecting…"
        pending={isConnecting}
        onAction={connect}
        error={
          isNoWallet
            ? "No Ethereum wallet found. Please install an EIP-1193 browser wallet (e.g. Rabby, MetaMask, or Phantom)."
            : connectError?.message
        }
      >
        {connectPasskey && (
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={connectPasskey}
              disabled={isConnecting}
            >
              Use a passkey account
            </button>
            <p className="token-meta">
              A smart account owned by a passkey in this browser, on {passkeyNetworkLabel}. Your
              browser wallet sends its transactions and pays the gas.
            </p>
          </>
        )}
      </ActionScreen>
    );
  }

  // ── Screen 2: Unsupported network, pick one ───────────────────────────────
  if (!network) {
    // Without the list, nothing is known about the wallet's chain, so don't call it unsupported.
    if (isNetworksError) {
      return (
        <ActionScreen
          title="Choose a Network"
          description="Could not load the networks this app can serve."
          actionLabel="Retry"
          pendingLabel="Retrying…"
          pending={isNetworksFetching}
          onAction={() => void refetchNetworks()}
        />
      );
    }
    // A chain in the table that this deployment does not serve: typically mainnet with no
    // relayer configured. Say so, instead of calling the chain unsupported.
    const unserved = activeKey && !isNetworksPending ? networks[activeKey] : undefined;
    return (
      <main className="app-container connect-screen">
        <section aria-labelledby="choose-network-title">
          <h1 id="choose-network-title">Choose a Network</h1>
          <p className="subtitle">
            {isNetworksPending
              ? "Loading networks…"
              : unserved
                ? `This deployment does not serve ${unserved.label}. Pick another network to switch.`
                : `Your wallet is on an unsupported network (chain ID ${chainId}). Pick one to switch.`}
          </p>
          {/* Testnets have a public relayer, so only a mainnet row needs one configured. */}
          {unserved?.transport === "relayer" && !unserved.chain.testnet && (
            <p className="token-meta">
              Encrypting and decrypting on {unserved.label} needs a relayer. To use it, run the app
              yourself with a relayer configured for {unserved.label}: either Zama's relayer with an{" "}
              <a href="https://docs.zama.org/protocol/sdk/guides/relayer-api-keys">API key</a> or a
              relayer you host (for access, contact{" "}
              <a href="mailto:support@zama.ai">support@zama.ai</a>).
            </p>
          )}
          {picker}
        </section>
      </main>
    );
  }

  // ── Screen 3: Connected on a supported network, main UI ───────────────────
  return (
    <main className="app-container">
      {/* viem marks every testnet; the rows without the flag are the mainnets. */}
      {!network.chain.testnet && <MainnetBanner label={network.label} />}
      <AppHeader
        title={TITLE}
        address={address}
        balanceLabel={network.chain.nativeCurrency.symbol}
        balance={
          nativeBalance !== undefined ? Number(formatEther(nativeBalance.value)).toFixed(4) : "—"
        }
        onDisconnect={disconnect}
        disconnecting={isDisconnecting}
      />
      {picker}
      <AppTabs value={tab} onChange={setTab} />
      <div role="tabpanel" id={`tabpanel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "vaults" ? (
          // Remounts on an account, chain or environment switch, so no typed amount or result carries over.
          <VaultsTab key={`${env}-${chainId}-${address}`} account={address} />
        ) : (
          // Remounted on an environment change: the same chain, but other tokens.
          <TokenScreen
            key={env}
            chainId={chainId}
            address={address}
            view={tab}
            selectedTokenAddress={selectedTokenAddress}
            onSelectToken={setSelectedTokenAddress}
          />
        )}
      </div>
    </main>
  );
}

function tokenListError(error: Error | null): TokenListError | undefined {
  if (!error) return undefined;
  return error instanceof ConfigurationError ? "no-token-list" : "failed";
}

// Mounted only on the connected screen, so the token list is never read from a chain this
// deployment does not serve.
function TokenScreen({
  chainId,
  address,
  view,
  selectedTokenAddress,
  onSelectToken,
}: {
  chainId: number | undefined;
  address: Address;
  view: TokenView;
  selectedTokenAddress: Address | null;
  onSelectToken: (address: Address) => void;
}) {
  // Fetch the token pairs from the connected chain's token list that the WrappersRegistry
  // confirms. The token list URL and the registry address come from the connected chain's
  // FHE config, so no configuration is required.
  // metadata: true fetches name/symbol/decimals on-chain for both tokens in each pair.
  // isPending stays true until the first successful response. That covers both the initial
  // disabled state (registry address not yet resolved internally) and the active-fetching
  // state. isLoading alone is insufficient: in TanStack Query v5, isLoading = isPending &&
  // isFetching, so it is false while the query is disabled.
  const {
    data: pairsData,
    isPending: isRegistryPending,
    error: registryError,
  } = useListPairs({ metadata: true });

  // `useListPairs` returns a union of pair types; `metadata: true` yields the metadata one, so
  // the filter only narrows the type.
  const pairs = useMemo(
    () =>
      (pairsData?.items ?? []).filter(
        (pair): pair is TokenWrapperPairWithMetadata => "underlying" in pair,
      ),
    [pairsData],
  );

  // The selected pair, falling back to the first one so a fresh load or a network switch
  // (which replaces the pair list) never leaves the selector empty.
  const token =
    pairs.find((pair) => pair.confidentialTokenAddress === selectedTokenAddress) ?? pairs[0];

  return (
    <>
      <TokenSelector
        value={token?.confidentialTokenAddress ?? ""}
        options={pairs.map((pair) => ({
          address: pair.confidentialTokenAddress,
          symbol: pair.underlying.symbol,
        }))}
        pending={isRegistryPending}
        error={tokenListError(registryError)}
        onChange={(event) => onSelectToken(event.currentTarget.value as Address)}
      />

      {token && (
        <SelectedTokenPanel
          key={`${chainId}-${address}-${token.confidentialTokenAddress}`}
          token={token}
          pairs={pairs}
          view={view}
        />
      )}
      {!token && !isRegistryPending && view === "tokens" && <NoTokenPanel />}
    </>
  );
}
