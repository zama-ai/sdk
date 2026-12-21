import type { ChangeEventHandler, KeyboardEvent, ReactNode } from "react";
import { networks, type NetworkKey } from "@/lib/networks";

interface ActionScreenProps {
  title: string;
  description: ReactNode;
  actionLabel: string;
  pendingLabel: string;
  pending: boolean;
  onAction: () => void;
  error?: ReactNode;
  /** Rendered below the action button. */
  children?: ReactNode;
}

export function ActionScreen({
  title,
  description,
  actionLabel,
  pendingLabel,
  pending,
  onAction,
  error,
  children,
}: ActionScreenProps) {
  const titleId = `action-${title.toLowerCase().replaceAll(" ", "-")}`;
  return (
    <main className="app-container connect-screen">
      <section aria-labelledby={titleId}>
        <h1 id={titleId}>{title}</h1>
        <p className="subtitle">{description}</p>
        <form action={onAction}>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? pendingLabel : actionLabel}
          </button>
        </form>
        {children}
        {error && (
          <div className="alert alert-error card-status" role="alert">
            {error}
          </div>
        )}
      </section>
    </main>
  );
}

export function AppHeader({
  title,
  address,
  balanceLabel,
  balance,
  onDisconnect,
  disconnecting,
}: {
  title: string;
  address: string;
  balanceLabel: string;
  balance: string;
  onDisconnect: () => void;
  disconnecting: boolean;
}) {
  return (
    <header className="app-header">
      <h1>{title}</h1>
      <p className="connected-address">
        Connected: <code>{address}</code>
      </p>
      <p className="connected-address">
        {balanceLabel}: <output>{balance}</output>
      </p>
      <button
        type="button"
        className="btn btn-sm btn-secondary header-action"
        onClick={onDisconnect}
        disabled={disconnecting}
      >
        {disconnecting ? "Disconnecting…" : "Disconnect"}
      </button>
    </header>
  );
}

// Where this deployment's code lives, so a visitor can check what they are running.
const SOURCE_REPO_URL = (
  process.env.NEXT_PUBLIC_SOURCE_REPO_URL || "https://github.com/zama-ai/sdk"
).replace(/\/+$/, "");
const COMMIT_SHA = process.env.NEXT_PUBLIC_COMMIT_SHA || "";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <a href={SOURCE_REPO_URL}>Source code</a>
      {" · "}
      {COMMIT_SHA ? (
        <a href={`${SOURCE_REPO_URL}/commit/${COMMIT_SHA}`}>
          Commit <code>{COMMIT_SHA.slice(0, 7)}</code>
        </a>
      ) : (
        "Development build"
      )}
    </footer>
  );
}

export function MainnetBanner({ label }: { label: string }) {
  return (
    <div className="alert alert-warning" role="status">
      <strong>{label} mainnet.</strong> Transactions here move real funds.{" "}
      {COMMIT_SHA
        ? "The source code and the commit this deployment runs are"
        : "The source code is"}{" "}
      linked in the footer.
    </div>
  );
}

interface NetworkPickerProps {
  /** In table order: one per network, plus one per network the custom environment serves. */
  options: { id: string; label: string }[];
  /** The current network's id, or "" when the wallet is on a chain the app does not support. */
  value: string;
  pending: boolean;
  onChange: (id: string) => void;
  error?: ReactNode;
}

// Asks the wallet to switch (or add, for chains it does not know) the chosen network.
export function NetworkPicker({ options, value, pending, onChange, error }: NetworkPickerProps) {
  return (
    <section className="card" aria-labelledby="network-picker-title">
      <h2 className="card-title" id="network-picker-title">
        Network
      </h2>
      <label className="sr-only" htmlFor="network-picker">
        Network
      </label>
      <select
        id="network-picker"
        className="select"
        value={value}
        disabled={pending}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        {value === "" && (
          <option value="" disabled>
            Choose a network…
          </option>
        )}
        {options.map(({ id, label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      {pending && (
        <p className="token-meta" role="status">
          Switching…
        </p>
      )}
      {error && (
        <div className="alert alert-error card-status" role="alert">
          {error}
        </div>
      )}
    </section>
  );
}

export type TokenListError = "no-token-list" | "failed";

interface TokenSelectorProps {
  value: string;
  options: ReadonlyArray<{ address: string; symbol: string }>;
  pending: boolean;
  error?: TokenListError;
  onChange: ChangeEventHandler<HTMLSelectElement>;
}

function tokenSelectorStatus({
  options,
  pending,
  error,
}: Pick<TokenSelectorProps, "options" | "pending" | "error">): string {
  if (pending) return "Loading tokens from registry…";
  if (error === "no-token-list") return "This network publishes no token list.";
  if (error === "failed") return "Failed to load tokens from registry.";
  if (options.length === 0) return "No tokens available.";
  return `${options.length} token${options.length === 1 ? "" : "s"} available.`;
}

export function TokenSelector({ value, options, pending, error, onChange }: TokenSelectorProps) {
  const empty = options.length === 0;
  const disabled = pending || error !== undefined || empty;
  const failed = error === "failed";
  return (
    <section className="card" aria-labelledby="token-selector-title">
      <h2 className="card-title" id="token-selector-title">
        Token
      </h2>
      <label className="sr-only" htmlFor="token-selector">
        Confidential token
      </label>
      <select
        id="token-selector"
        className="select"
        value={value}
        onChange={onChange}
        disabled={disabled}
        aria-describedby="token-selector-status"
      >
        {(pending || !value) && (
          <option value="" disabled>
            {pending || !empty ? "Loading…" : "No tokens available"}
          </option>
        )}
        {options.map((option) => (
          <option key={option.address} value={option.address}>
            {option.symbol}
          </option>
        ))}
      </select>
      <p
        id="token-selector-status"
        className={failed ? "token-meta token-meta-error" : "token-meta"}
        role={failed ? "alert" : "status"}
      >
        {tokenSelectorStatus({ options, pending, error })}
      </p>
    </section>
  );
}

export const APP_TABS = [
  { id: "tokens", label: "Tokens" },
  { id: "delegation", label: "Delegation" },
  { id: "vaults", label: "Vaults" },
] as const;

export type AppTab = (typeof APP_TABS)[number]["id"];
/** The tabs that show the selected token's operations. */
export type TokenView = Exclude<AppTab, "vaults">;

export function AppTabs({ value, onChange }: { value: AppTab; onChange: (tab: AppTab) => void }) {
  // Arrow keys move between tabs and only the selected tab is in the Tab order, as the
  // ARIA tabs pattern expects.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    // Alt/Cmd+Arrow is the browser's Back and Forward.
    if (step === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const index = APP_TABS.findIndex((tab) => tab.id === value);
    const next = APP_TABS[(index + step + APP_TABS.length) % APP_TABS.length].id;
    onChange(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label="Sections" onKeyDown={onKeyDown}>
      {APP_TABS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`tab-${id}`}
          aria-selected={value === id}
          // Only the selected tab's panel is rendered.
          aria-controls={value === id ? `tabpanel-${id}` : undefined}
          tabIndex={value === id ? 0 : -1}
          className="tab"
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
