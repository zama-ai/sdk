# `@zama-fhe/sdk-migration-v4`

Codemods and semantic `TODO(zama-v4)` markers for upgrading `@zama-fhe/sdk` and `@zama-fhe/react-sdk` from v3.x to v4.x.

See the canonical migration guide: [Migrate from v3 to v4](../../docs/gitbook/src/guides/migrate-v3-to-v4.md).

## What it does

1. **Deterministic mechanical rewrites:**
   - `DecryptPublicValuesResult` -> `DecryptPublicValuesWithProofResult`
   - `useWrapperDiscovery` / `useWrapperDiscoverySuspense`: removes the dropped `tokenAddress` option when `erc20Address` is present (and renames `tokenAddress` -> `erc20Address` on `wrapperDiscoveryQueryOptions` when `erc20Address` is absent)
   - `zamaQueryKeys.wrapperDiscovery.all` -> `zamaQueryKeys.wrappersRegistry.all`
   - Drops `{ proof: false }` from `decryptPublicValues`
   - `getConfidentialTokenAddress` -> `getConfidentialToken`, `getTokenAddress` -> `getUnderlyingToken`
2. **Semantic `TODO(zama-v4)` markers (idempotent):**
   - Flags `NoCiphertextError` / `ZamaErrorCode.NoCiphertext` (so callers add `statusCode === 400` on `RelayerRequestFailedError` instead of blindly matching all relayer failures), `decryptPublicValues` / `useDecryptPublicValues`, batch balance calls (`batchBalancesOf`, `batchDecryptBalancesAs`, `useConfidentialBalances`, `useBatchDecryptBalancesAs`), registry lookup callers (`useConfidentialTokenAddress`, `useTokenAddress`, `getConfidentialToken`, `getUnderlyingToken`), `wrapperDiscoveryQueryOptions`, and removed registry APIs.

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
