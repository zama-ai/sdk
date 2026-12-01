# packages/react-sdk/AGENTS.md

React-specific guidance for `@zama-fhe/react-sdk`. It adds to the root [`AGENTS.md`](../../AGENTS.md). `CLAUDE.md` here is a symlink to this file.

## Hook design

- **Three layers.** A `Token` or `ZamaSDK` method holds the logic, a query or mutation options factory in `packages/sdk/src/query/` wraps it, and the hook in `packages/react-sdk/src/` wraps the factory. New hooks follow this layering. The `tanstack-best-practices` skill (installed by `pnpm setup:claude`) covers query keys, mutations, and invalidation.
- **Generic hooks omit the domain.** `useRevokePermits`, not `useRevokeTokensPermits`; `useGrantPermit`, not `useGrantTokenPermit`. They work with any confidential contract.
- **Token-specific hooks include the domain.** `useConfidentialBalance`, `useConfidentialTransfer`, `useShield`, `useUnshield`.
- **Subpath hooks omit the subpath's domain.** Under `@zama-fhe/react-sdk/vaults` it is `useDeposit`, not `useVaultDeposit`: the import path is the namespace, and the hook name mirrors the method it wraps (`useDeposit` wraps `VaultClient.deposit`). `useVaultClient` returns the client itself. Subpath hooks are never re-exported from the root entry.
- **Product code uses `useShield` and `useUnshield`.** `useApproveUnderlying`, `useWrap`, and the `unwrap/*` hooks are escape hatches for callers that need per-phase control. Don't combine them to rebuild a shield or unshield.

## Gotchas

- **Decrypting prompts a wallet signature when no permit exists.** `useConfidentialBalance` is enabled by default, and its first decrypt grants a permit. In examples and docs, gate it on `useHasPermit` and let a user action call `useGrantPermit`, as `examples/react-viem/src/components/BalancesCard.tsx` does.
- **Import `useQueries` from `src/utils/query.ts`, never from `@tanstack/react-query`.** The wrapper injects the `queryKeyHashFn` that handles `bigint` keys. The ast-grep rule `no-direct-tanstack-useQueries` enforces this.
