"use client";

import { useAccount, useConnect, useConnections, useDisconnect, useConnectors } from "wagmi";
import { BURNER_CONNECTOR_ID } from "./burner-connector";
import { PASSKEY_CONNECTOR_ID } from "./passkey-connector";
import { BURNER_PK_KEY } from "./storage-keys";

type AppConnector = ReturnType<typeof useConnectors>[number];

/**
 * Picks the right connector based on environment:
 * - If a burner private key is in localStorage, use the burner connector (Playwright / E2E)
 * - Otherwise, use the injected connector (MetaMask / browser wallet)
 */
function pickConnector(connectors: readonly AppConnector[]) {
  const hasBurnerPk = typeof window !== "undefined" && Boolean(localStorage.getItem(BURNER_PK_KEY));
  if (hasBurnerPk) {
    return connectors.find((c) => c.id === BURNER_CONNECTOR_ID) ?? connectors[0];
  }
  return connectors.find((c) => c.id === "injected") ?? connectors[0];
}

export function ConnectWallet() {
  const { address, connector: current, isConnected } = useAccount();
  const { mutate: connect } = useConnect();
  const { mutateAsync: disconnect } = useDisconnect();
  const connections = useConnections();
  const connectors = useConnectors();

  if (isConnected) {
    return (
      <div className="flex items-center justify-between gap-2">
        <span data-testid="wallet-address" className="font-mono text-xs text-zama-gray">
          {address?.slice(0, 6)}...{address?.slice(-4)}
        </span>
        <button
          // Both wallets can reconnect on reload, so all connections go; the current one goes last so
          // wagmi keeps it as the recent connector that reload restores.
          onClick={async () => {
            for (const { connector } of connections) {
              if (connector.uid !== current?.uid) await disconnect({ connector });
            }
            await disconnect({});
          }}
          className="px-2.5 py-1 text-xs bg-zama-surface text-zama-gray rounded border border-zama-border hover:text-white hover:border-zama-gray transition-colors"
        >
          Disconnect
        </button>
      </div>
    );
  }

  const connectWith = (connector: AppConnector | undefined) => {
    if (connector) {
      connect({ connector });
    }
  };
  const passkeyConnector = connectors.find((c) => c.id === PASSKEY_CONNECTOR_ID);
  const buttonClass =
    "px-2.5 py-1 text-xs font-medium bg-zama-yellow text-zama-black rounded hover:bg-zama-yellow-hover transition-colors";

  return (
    <div className="flex items-center gap-2">
      <button onClick={() => connectWith(pickConnector(connectors))} className={buttonClass}>
        Connect Wallet
      </button>
      {passkeyConnector && (
        <button onClick={() => connectWith(passkeyConnector)} className={buttonClass}>
          Connect Passkey
        </button>
      )}
    </div>
  );
}
