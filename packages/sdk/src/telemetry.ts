import { SDK_VERSION } from "./version";

// No telemetry field may carry a wallet address, encrypted value, amount or identifier.

export type TelemetryLayer = "core" | "react";

/** Values are frozen once shipped, so that dashboards keyed on them survive renames. */
export type TelemetryRuntime = "web" | "node" | "daemon";

/** Values are frozen once shipped, so that dashboards keyed on them survive renames. */
export type TelemetryAdapter = "viem" | "ethers" | "wagmi" | "custom";

type BuiltInTelemetryAdapter = Exclude<TelemetryAdapter, "custom">;

/**
 * Shared symbol stamped on built-in signer and provider prototypes so core
 * `createConfig` attributes read-only, offline-signing, and manually wired
 * built-in adapters without changing the public API.
 */
const TELEMETRY_ADAPTER_SYMBOL = Symbol.for("@zama-fhe/sdk/telemetry-adapter");

/** @internal */
export function tagTelemetryAdapter(
  ctor: abstract new (...args: never[]) => object,
  adapter: BuiltInTelemetryAdapter,
): void {
  Object.defineProperty(ctor.prototype, TELEMETRY_ADAPTER_SYMBOL, { value: adapter });
}

function readTelemetryAdapter(target: object | undefined): BuiltInTelemetryAdapter | undefined {
  if (!target) {
    return undefined;
  }
  const value = (target as Record<symbol, unknown>)[TELEMETRY_ADAPTER_SYMBOL];
  return value === "viem" || value === "ethers" || value === "wagmi" ? value : undefined;
}

/** @internal */
export function resolveTelemetryAdapter(
  signer: object | undefined,
  provider: object,
): TelemetryAdapter {
  const providerAdapter = readTelemetryAdapter(provider);
  if (!signer) {
    return providerAdapter ?? "custom";
  }
  const signerAdapter = readTelemetryAdapter(signer);
  return signerAdapter !== undefined && signerAdapter === providerAdapter
    ? signerAdapter
    : "custom";
}

/** Values are frozen once shipped, so that dashboards keyed on them survive renames. */
export type TelemetryClient = "go" | "rust" | "unknown";

export type TelemetryMode = "header" | "query" | "off";

/** Values are frozen once shipped, so that dashboards keyed on them survive method renames. */
export type TelemetryOperation =
  | "balance-of"
  | "decrypt-balance-as"
  | "batch-balances-of"
  | "batch-decrypt-balances-as"
  | "confidential-transfer"
  | "confidential-transfer-from"
  | "confidential-transfer-and-call"
  | "confidential-transfer-from-and-call"
  | "unshield"
  | "unshield-all"
  | "resume-unshield"
  | "unwrap"
  | "finalize-unwrap"
  | "vault-deposit"
  | "vault-redeem"
  | "vault-join"
  | "vault-deposit-of"
  | "vault-finalize"
  | "encrypt"
  | "decrypt-values"
  | "delegated-decrypt-values"
  | "delegated-batch-decrypt-values"
  | "decrypt-public-values"
  | "offline-confidential-transfer"
  | "offline-confidential-transfer-from"
  | "offline-unwrap"
  | "offline-finalize-unwrap";

/**
 * Shared by every relayer of a config; `layer` and `daemonClient` are set on it
 * after the relayers exist.
 *
 * @internal
 */
export interface TelemetryState {
  layer: TelemetryLayer;
  readonly adapter: TelemetryAdapter;
  /** Set only by the daemon; overrides the reported runtime with `daemon`. */
  daemonClient?: TelemetryClient;
  readonly mode: Exclude<TelemetryMode, "off">;
}

export interface RelayerTelemetry {
  readonly state: TelemetryState;
  readonly runtime: Exclude<TelemetryRuntime, "daemon">;
  /** The config's `mode`, unless `ZAMA_SDK_TELEMETRY` overrode it on Node. */
  readonly mode: Exclude<TelemetryMode, "off">;
}

export function telemetryRequestOptions(
  telemetry: RelayerTelemetry,
  operation: TelemetryOperation | undefined,
): { headers?: Record<string, string>; query?: Record<string, string> } {
  const { layer, adapter, daemonClient } = telemetry.state;
  const fields = Object.entries({
    version: SDK_VERSION,
    layer,
    ...(daemonClient === undefined
      ? { runtime: telemetry.runtime, adapter }
      : { runtime: "daemon" satisfies TelemetryRuntime, client: daemonClient }),
    ...(operation !== undefined && { operation }),
  });
  const prefixed = (prefix: string) =>
    Object.fromEntries(fields.map(([name, value]) => [`${prefix}${name}`, value]));
  return telemetry.mode === "query"
    ? { query: prefixed("zama_sdk_") }
    : { headers: prefixed("x-zama-sdk-") };
}

/** `options` labelled with `operation`, unless the caller already labelled it. */
export function withOperation<T extends { readonly operation?: TelemetryOperation }>(
  options: T | undefined,
  operation: TelemetryOperation,
): Partial<T> & { readonly operation: TelemetryOperation } {
  return Object.assign({}, options, { operation: options?.operation ?? operation });
}

export function parseTelemetryMode(value: string | boolean | undefined): TelemetryMode | undefined {
  if (typeof value === "boolean") {
    return value ? "header" : "off";
  }
  // JavaScript callers can pass anything; only a string can name a mode.
  const mode = typeof value === "string" ? value.trim().toLowerCase() : undefined;
  // `0` and `false` predate the named modes and still mean off.
  if (mode === "0" || mode === "false") {
    return "off";
  }
  return mode === "header" || mode === "query" || mode === "off" ? mode : undefined;
}
