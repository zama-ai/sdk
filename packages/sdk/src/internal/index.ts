/** Unstable bridge API for SDK integrations. */
export { reviveZamaError } from "../errors/revive";
export { toFhevmAuth } from "../relayer/fhevm-relayer";
export { tagTelemetryAdapter } from "../telemetry";
export { subscribeWalletAccountChanges } from "./wallet-events";
export { toViemTypedData } from "../viem/typed-data";
export { waitForReceiptUnlessReplaced } from "../viem/wait-for-receipt";
export { fheTypeOfHandle } from "../utils/handles";
