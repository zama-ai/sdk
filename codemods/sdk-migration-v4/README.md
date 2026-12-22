# `@zama-fhe/sdk-migration-v4`

Codemods and semantic `TODO(zama-v4)` markers for upgrading `@zama-fhe/sdk` and `@zama-fhe/react-sdk` from v3.x to v4.x.

See the canonical migration guide: [Migrate from v3 to v4](../../docs/gitbook/src/guides/migrate-v3-to-v4.md).

## What it does

1. **Deterministic mechanical rewrites:**
   - `DecryptPublicValuesResult` -> `DecryptPublicValuesWithProofResult`
   - `NoCiphertextError` / `ZamaErrorCode.NoCiphertext` / `"NO_CIPHERTEXT"` -> `RelayerRequestFailedError` / `ZamaErrorCode.RelayerRequestFailed` / `"RELAYER_REQUEST_FAILED"`
   - `useWrapperDiscovery` / `useWrapperDiscoverySuspense` / `wrapperDiscoveryQueryOptions`: `tokenAddress` -> `erc20Address`
   - `zamaQueryKeys.wrapperDiscovery.all` -> `zamaQueryKeys.wrappersRegistry.all`
   - Drops `{ proof: false }` from `decryptPublicValues`
   - `getConfidentialTokenAddress` -> `getConfidentialToken`, `getTokenAddress` -> `getUnderlyingToken`
2. **Semantic `TODO(zama-v4)` markers (idempotent):**
   - Flags `decryptPublicValues` / `useDecryptPublicValues`, batch balance calls (`batchBalancesOf`, `batchDecryptBalancesAs`, `useConfidentialBalances`, `useBatchDecryptBalancesAs`), registry lookup callers (`useConfidentialTokenAddress`, `useTokenAddress`, `getConfidentialToken`, `getUnderlyingToken`), `wrapperDiscoveryQueryOptions`, and removed registry APIs so humans or AI agents can resolve them cleanly.

## Run

```bash
# From the Codemod Registry
npx codemod @zama-fhe/sdk-migration-v4

# From this repository
pnpm codemod:sdk-migration-v4
```

## Test

```bash
./codemods/sdk-migration-v4/test.sh
```
