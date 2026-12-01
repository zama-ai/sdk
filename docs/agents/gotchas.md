# Gotchas

Non-obvious things that have caused real bugs.

- **Build query keys with `zamaQueryKeys`.** It checksums every address with `getAddress()`. A key built by hand with different casing misses the cache.
- **`storage` and `permitStorage` can share one store.** Transport key pairs (`keypair:*`), permits (`permits:*`), and decrypted values (`zama:decrypt:*`) use separate key prefixes, and `permitStorage` defaults to `storage`. Don't document a "use separate stores" requirement.
- **`storage` holds decrypted values in cleartext.** The decrypt cache persists results so repeated reads skip the relayer. With `transportKeyPairDerivationSecret` set, entries carry an HMAC tag, but they stay readable.
- **Chain reads go through `GenericProvider`, wallet writes through `GenericSigner`.** A custom adapter that mixes them breaks the SDK's routing.
- **A new signer adapter strips `EIP712Domain` from `types` before signing.** viem derives it from `domain`; passing it in `types` produces a signature the relayer rejects at decrypt time. The viem and ethers adapters already do this.
- **Subpath exports are public API.** Each `package.json#exports` key (`./query`, `./node`, and so on) is an entry point, so renaming a `/query` `*QueryOptions` factory is a breaking change. Internal types that leak through a subpath are still internal: judge by the documented surface, not the API report.
- **Deployed contracts can be older than the ABI in this repo.** A vault can list batchers deployed before a view such as `closed()` existed, and those batchers revert on it. Before code or docs rely on a contract feature, check that every deployment the SDK can target has it, or handle the older behavior.
- **Never delete or rename `main`, `beta`, `alpha`, or `release/*` locally.** Worktrees and tooling share them. Use a throwaway branch name or a separate clone for experiments.

React-specific gotchas are in [`packages/react-sdk/AGENTS.md`](../../packages/react-sdk/AGENTS.md).
