# Changelog

## [4.0.0-alpha.29](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.28...v4.0.0-alpha.29) (2026-12-30)

### Features

* **sdk:** add a staking client and hooks ([#1150](https://github.com/zama-ai/sdk/issues/1150)) ([0912eae](https://github.com/zama-ai/sdk/commit/0912eaedcbdd61366e60702a317108e9a1e1014c))
* **sdk:** report when an asynchronous vault releases a dispatched batch ([#1149](https://github.com/zama-ai/sdk/issues/1149)) ([c10f4a1](https://github.com/zama-ai/sdk/commit/c10f4a1bc20bd5f4478f785b6434a948ae9a056a))
* **sdk:** test against the protocol-apps v3.2.0 wrapper and drop forge-fhevm ([#1114](https://github.com/zama-ai/sdk/issues/1114)) ([2d0c7be](https://github.com/zama-ai/sdk/commit/2d0c7bec8bdccf28eb2015daed47c6428a4db734))

### Bug Fixes

* **sdk:** batch balance and delegation reads in batchDecryptBalancesAs ([#1167](https://github.com/zama-ai/sdk/issues/1167)) ([1f2d510](https://github.com/zama-ai/sdk/commit/1f2d5104ece071f8ed4ade7f788a7ed47afb192b))
* **sdk:** map the delegation-check denial to DelegationNotPropagatedError ([#1164](https://github.com/zama-ai/sdk/issues/1164)) ([7debc1b](https://github.com/zama-ai/sdk/commit/7debc1b55f3dff76406669c08c6fab82ff6721af))

### Performance Improvements

* **sdk:** read registry page metadata in one multicall ([#1162](https://github.com/zama-ai/sdk/issues/1162)) ([e79390e](https://github.com/zama-ai/sdk/commit/e79390edab0343ca91e4d2622208aa2079a59699))

## [4.0.0-alpha.28](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.27...v4.0.0-alpha.28) (2026-12-28)

### Features

* **sdk:** accept WILDCARD_PERMIT in permit checks and add useHasDelegationPermit ([#1168](https://github.com/zama-ai/sdk/issues/1168)) ([86fdcdb](https://github.com/zama-ai/sdk/commit/86fdcdb609fc714713205fc8d101f96643fae924))

## [4.0.0-alpha.27](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.26...v4.0.0-alpha.27) (2026-12-28)

### ⚠ BREAKING CHANGES

* **daemon:** remove the ignored account address from delegated decryption ([#1166](https://github.com/zama-ai/sdk/issues/1166))

### Features

* **daemon:** remove the ignored account address from delegated decryption ([#1166](https://github.com/zama-ai/sdk/issues/1166)) ([e71acce](https://github.com/zama-ai/sdk/commit/e71accead515365d4059c5f00fa90d8135b2d430))

## [4.0.0-alpha.26](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.25...v4.0.0-alpha.26) (2026-12-28)

### ⚠ BREAKING CHANGES

* **sdk:** remove the cleartext subpath, accountAddress and BatcherHistory ([#1165](https://github.com/zama-ai/sdk/issues/1165))

### Features

* **sdk:** remove the cleartext subpath, accountAddress and BatcherHistory ([#1165](https://github.com/zama-ai/sdk/issues/1165)) ([7a4a22e](https://github.com/zama-ai/sdk/commit/7a4a22e00ffaa27d0d17013631d0e822e9a13ebf))

## [4.0.0-alpha.25](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.24...v4.0.0-alpha.25) (2026-12-23)

### ⚠ BREAKING CHANGES

* **daemon:** type clear values and quantities on the wire ([#1146](https://github.com/zama-ai/sdk/issues/1146))

### Features

* **daemon:** type clear values and quantities on the wire ([#1146](https://github.com/zama-ai/sdk/issues/1146)) ([05d4c88](https://github.com/zama-ai/sdk/commit/05d4c887ff48cd5d7e6293daf6f09cd1b058d5f1))

## [4.0.0-alpha.24](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.23...v4.0.0-alpha.24) (2026-12-22)

### Bug Fixes

* **sdk:** serve the default token lists from registry.zama.org ([#1148](https://github.com/zama-ai/sdk/issues/1148)) ([cbf2030](https://github.com/zama-ai/sdk/commit/cbf2030468210ee00d8fba400629d7e0663f0184))

## [4.0.0-alpha.23](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.22...v4.0.0-alpha.23) (2026-12-22)

### Features

* **sdk:** bump @fhevm/sdk to 0.14.10 and add relayer cache options ([#1107](https://github.com/zama-ai/sdk/issues/1107)) ([f291301](https://github.com/zama-ai/sdk/commit/f291301c3f29308e80c8e2eb7902cfd685fb1512))

## [4.0.0-alpha.22](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.21...v4.0.0-alpha.22) (2026-12-22)

### ⚠ BREAKING CHANGES

* **sdk:** remove NoCiphertextError in favor of RelayerRequestFailedError ([#1130](https://github.com/zama-ai/sdk/issues/1130))

### Features

* **sdk:** remove NoCiphertextError in favor of RelayerRequestFailedError ([#1130](https://github.com/zama-ai/sdk/issues/1130)) ([8a2e18c](https://github.com/zama-ai/sdk/commit/8a2e18cc9cc18f2e245ac9fabdc7458cf0ef8433))

## [4.0.0-alpha.21](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.20...v4.0.0-alpha.21) (2026-12-22)

### ⚠ BREAKING CHANGES

* **sdk:** `@zama-fhe/sdk` and `@zama-fhe/react-sdk` require
  Node.js 26 (`engines.node` `>=26`). Ships with 4.0.

  - `@types/node` goes to 26 in the workspace (root, `test/playwright`,
  codemods) and the example apps, so SDK code can use Node 26 APIs. The
  Dependabot major ignore stays and now holds the types on 26.
  - The `undici-types` 6.19.2 pin goes: `@types/node` 26 needs
  `undici-types` 8.9.0, which has a provenance attestation again.
  - The docs state Node 26 (`supported-environments.md`, `quick-start.md`,
  `node-js-backend.md`, `first-confidential-dapp.md`, the `GenericStorage`
  reference), and the Beta changelog page gets a breaking-change entry.
  `llms-full.txt` follows.

  ## Validation

  - `pnpm typecheck`, `pnpm lint`, `pnpm test:run`, `pnpm test:stories`,
  `pnpm docs:check-links`, `pnpm llm:check`.

  ## Pre-push review
* **sdk:** return BatchBalancesResult from batchDecryptBalancesAs ([#1131](https://github.com/zama-ai/sdk/issues/1131))

### Features

* **sdk:** return BatchBalancesResult from batchDecryptBalancesAs ([#1131](https://github.com/zama-ai/sdk/issues/1131)) ([801f4c0](https://github.com/zama-ai/sdk/commit/801f4c050a64ccd7c8cca7ec8de1dc7713004631)), references [#1132](https://github.com/zama-ai/sdk/issues/1132)
* **sdk:** return typed clear values from decryption ([#1132](https://github.com/zama-ai/sdk/issues/1132)) ([0ed75b9](https://github.com/zama-ai/sdk/commit/0ed75b9fb915a2b3ac877a4775effe282cd68257)), references [#1131](https://github.com/zama-ai/sdk/issues/1131) [#1131](https://github.com/zama-ai/sdk/issues/1131)

### Build System

* **daemon:** run the daemon image on Node 26 ([#1126](https://github.com/zama-ai/sdk/issues/1126)) ([e2172a4](https://github.com/zama-ai/sdk/commit/e2172a4f4589a5d2d4ee8fe440f7d68330653533))
* **sdk:** require Node.js 26 ([#1127](https://github.com/zama-ai/sdk/issues/1127)) ([feb3687](https://github.com/zama-ai/sdk/commit/feb368747741be6c9947bbe0a7d14fd19053fea4))

## [4.0.0-alpha.20](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.19...v4.0.0-alpha.20) (2026-12-21)

### ⚠ BREAKING CHANGES

- **sdk:** list confidential tokens only from the token list and return addresses from registry lookups (#1111)

### Features

- **sdk:** list confidential tokens only from the token list and return addresses from registry lookups ([#1111](https://github.com/zama-ai/sdk/issues/1111)) ([8dcbe7a]()), closes [zama-ai/confidential-defi#690]() [zama-ai/protocol-registry-internal#241]()

## [4.0.0-alpha.19](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.18...v4.0.0-alpha.19) (2026-12-21)

### Features

- **sdk:** report the adapter in telemetry ([#1116](https://github.com/zama-ai/sdk/issues/1116)) ([35cf35f]())

## [4.0.0-alpha.18](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.17...v4.0.0-alpha.18) (2026-12-18)

### Features

- **sdk:** list confidential tokens from the token list and read upgraded registries ([#1110](https://github.com/zama-ai/sdk/issues/1110)) ([1571b07]())

## [4.0.0-alpha.17](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.16...v4.0.0-alpha.17) (2026-12-17)

### ⚠ BREAKING CHANGES

- **sdk:** cache public decryption by default, add decryptPublicValuesWithProof (#1094)

### Features

- **sdk:** cache public decryption by default, add decryptPublicValuesWithProof ([#1094](https://github.com/zama-ai/sdk/issues/1094)) ([ebeb32b]()), closes [#1072]()

## [4.0.0-alpha.16](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.15...v4.0.0-alpha.16) (2026-12-15)

### Features

- **sdk:** refuse a write when the wallet switches account after its checks ([#1092](https://github.com/zama-ai/sdk/issues/1092)) ([6f23045]())

### Bug Fixes

- **sdk:** do not cache a decrypted value after its cache was cleared ([#1091](https://github.com/zama-ai/sdk/issues/1091)) ([ac4a77e]())
- **sdk:** fail the write when the smart account's user operation failed ([#1093](https://github.com/zama-ai/sdk/issues/1093)) ([0fd5b1f]())
- **sdk:** pin one wallet account through decrypts, permits and balance reads ([#1096](https://github.com/zama-ai/sdk/issues/1096)) ([e56e42b]())
- **sdk:** read a revoked KMS context only from host-chain errors ([#1090](https://github.com/zama-ai/sdk/issues/1090)) ([e4c1f3b]())
- **sdk:** report a transaction the user rejects in the wallet as SigningRejectedError ([#1079](https://github.com/zama-ai/sdk/issues/1079)) ([f4563dd]())

## [3.11.0-beta.4](https://github.com/zama-ai/sdk/compare/v3.11.0-beta.3...v3.11.0-beta.4) (2026-12-28)

### Bug Fixes

- **sdk:** batch balance and delegation reads in batchDecryptBalancesAs ([#1167](https://github.com/zama-ai/sdk/issues/1167)) ([1f2d510]())

## [3.11.0-beta.3](https://github.com/zama-ai/sdk/compare/v3.11.0-beta.2...v3.11.0-beta.3) (2026-12-28)

### Bug Fixes

- **sdk:** map the delegation-check denial to DelegationNotPropagatedError ([#1164](https://github.com/zama-ai/sdk/issues/1164)) ([7debc1b]())

### Performance Improvements

- **sdk:** read registry page metadata in one multicall ([#1162](https://github.com/zama-ai/sdk/issues/1162)) ([e79390e]())

## [3.11.0-beta.2](https://github.com/zama-ai/sdk/compare/v3.11.0-beta.1...v3.11.0-beta.2) (2026-12-23)

### Features

- **sdk:** add a staking client and hooks ([#1150](https://github.com/zama-ai/sdk/issues/1150)) ([0912eae]())
- **sdk:** report when an asynchronous vault releases a dispatched batch ([#1149](https://github.com/zama-ai/sdk/issues/1149)) ([c10f4a1]())

## [3.11.0-beta.1](https://github.com/zama-ai/sdk/compare/v3.10.0...v3.11.0-beta.1) (2026-12-22)

### Features

- **sdk:** test against the protocol-apps v3.2.0 wrapper and drop forge-fhevm ([#1114](https://github.com/zama-ai/sdk/issues/1114)) ([2d0c7be]())

### Bug Fixes

- **sdk:** serve the default token lists from registry.zama.org ([#1148](https://github.com/zama-ai/sdk/issues/1148)) ([cbf2030]())

## [3.10.0](https://github.com/zama-ai/sdk/compare/v3.9.2...v3.10.0) (2026-12-21)

### Features

- **sdk:** cache public clear values with decryptPublicValues({ proof: false }) ([#1072](https://github.com/zama-ai/sdk/issues/1072)) ([ef0c576]())
- **sdk:** list confidential tokens from the token list and read upgraded registries ([#1110](https://github.com/zama-ai/sdk/issues/1110)) ([1571b07]())
- **sdk:** refuse a write when the wallet switches account after its checks ([#1092](https://github.com/zama-ai/sdk/issues/1092)) ([6f23045]())
- **sdk:** report the adapter in telemetry ([#1116](https://github.com/zama-ai/sdk/issues/1116)) ([35cf35f]())
- **vaults:** add prepareRecover to the vault client ([#1082](https://github.com/zama-ai/sdk/issues/1082)) ([4b07783]()), closes [zama-ai/super-app#1062]()

### Bug Fixes

- **react-sdk:** reset delegated decrypt hooks when the wallet account changes ([#1056](https://github.com/zama-ai/sdk/issues/1056)) ([52c3ffb]()), closes [zama-ai/sdk-internal#19]()
- **sdk:** do not cache a decrypted value after its cache was cleared ([#1091](https://github.com/zama-ai/sdk/issues/1091)) ([ac4a77e]())
- **sdk:** fail the receipt wait when the wallet cancels or replaces the transaction ([#1057](https://github.com/zama-ai/sdk/issues/1057)) ([c5bea1f]()), closes [zama-ai/sdk-internal#21]()
- **sdk:** fail the write when the smart account's user operation failed ([#1093](https://github.com/zama-ai/sdk/issues/1093)) ([0fd5b1f]())
- **sdk:** pin one wallet account through decrypts, permits and balance reads ([#1096](https://github.com/zama-ai/sdk/issues/1096)) ([e56e42b]())
- **sdk:** read a revoked KMS context only from host-chain errors ([#1090](https://github.com/zama-ai/sdk/issues/1090)) ([e4c1f3b]())
- **sdk:** report a transaction the user rejects in the wallet as SigningRejectedError ([#1079](https://github.com/zama-ai/sdk/issues/1079)) ([f4563dd]())
- **sdk:** sign and send with the account ViemSigner reports ([#1058](https://github.com/zama-ai/sdk/issues/1058)) ([b78d3fa]()), closes [zama-ai/sdk-internal#18]()

### Build System

- **sdk:** raise the zod floor to 4.6.6 ([#1089](https://github.com/zama-ai/sdk/issues/1089)) ([0b620dc]())

## [3.10.0-beta.9](https://github.com/zama-ai/sdk/compare/v3.10.0-beta.8...v3.10.0-beta.9) (2026-12-21)

### Features

- **sdk:** report the adapter in telemetry ([#1116](https://github.com/zama-ai/sdk/issues/1116)) ([35cf35f]())

## [3.10.0-beta.8](https://github.com/zama-ai/sdk/compare/v3.10.0-beta.7...v3.10.0-beta.8) (2026-12-21)

### Features

- **sdk:** list confidential tokens from the token list and read upgraded registries ([#1110](https://github.com/zama-ai/sdk/issues/1110)) ([1571b07]())

## [3.10.0-beta.7](https://github.com/zama-ai/sdk/compare/v3.10.0-beta.6...v3.10.0-beta.7) (2026-12-15)

### Bug Fixes

- **sdk:** fail the write when the smart account's user operation failed ([#1093](https://github.com/zama-ai/sdk/issues/1093)) ([0fd5b1f]())

## [3.10.0-beta.6](https://github.com/zama-ai/sdk/compare/v3.10.0-beta.5...v3.10.0-beta.6) (2026-12-10)

### Bug Fixes

- **sdk:** pin one wallet account through decrypts, permits and balance reads ([#1096](https://github.com/zama-ai/sdk/issues/1096)) ([e56e42b]())

## [4.0.0-alpha.15](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.14...v4.0.0-alpha.15) (2026-12-08)

### Features

- **sdk:** cache public clear values with decryptPublicValues({ proof: false }) ([#1072](https://github.com/zama-ai/sdk/issues/1072)) ([ef0c576]())
- **vaults:** add prepareRecover to the vault client ([#1082](https://github.com/zama-ai/sdk/issues/1082)) ([4b07783]()), closes [zama-ai/super-app#1062]()

### Bug Fixes

- **react-sdk:** reset delegated decrypt hooks when the wallet account changes ([#1056](https://github.com/zama-ai/sdk/issues/1056)) ([52c3ffb]()), closes [zama-ai/sdk-internal#19]()
- **sdk:** cache decrypted euint8/16/32 values ([#1055](https://github.com/zama-ai/sdk/issues/1055)) ([5b13ce7]())
- **sdk:** evict the transport key pair only when parsing rejects it ([#1059](https://github.com/zama-ai/sdk/issues/1059)) ([a2459a2]()), closes [zama-ai/sdk-internal#23]()
- **sdk:** fail the receipt wait when the wallet cancels or replaces the transaction ([#1057](https://github.com/zama-ai/sdk/issues/1057)) ([c5bea1f]()), closes [zama-ai/sdk-internal#21]()
- **sdk:** report a concurrent finalize in finalizeUnwrap as UnshieldAlreadyFinalizedError ([#1035](https://github.com/zama-ai/sdk/issues/1035)) ([92a4cd2]()), closes [#1034]()
- **sdk:** sign and send with the account ViemSigner reports ([#1058](https://github.com/zama-ai/sdk/issues/1058)) ([b78d3fa]()), closes [zama-ai/sdk-internal#18]()

### Build System

- **sdk:** raise the zod floor to 4.6.6 ([#1089](https://github.com/zama-ai/sdk/issues/1089)) ([0b620dc]())

## [3.10.0-beta.5](https://github.com/zama-ai/sdk/compare/v3.10.0-beta.4...v3.10.0-beta.5) (2026-12-08)

### Features

- **sdk:** refuse a write when the wallet switches account after its checks ([#1092](https://github.com/zama-ai/sdk/issues/1092)) ([6f23045]())

## [3.10.0-beta.4](https://github.com/zama-ai/sdk/compare/v3.10.0-beta.3...v3.10.0-beta.4) (2026-12-08)

### Bug Fixes

- **sdk:** do not cache a decrypted value after its cache was cleared ([#1091](https://github.com/zama-ai/sdk/issues/1091)) ([ac4a77e]())

## [3.10.0-beta.3](https://github.com/zama-ai/sdk/compare/v3.10.0-beta.2...v3.10.0-beta.3) (2026-12-08)

### Bug Fixes

- **sdk:** read a revoked KMS context only from host-chain errors ([#1090](https://github.com/zama-ai/sdk/issues/1090)) ([e4c1f3b]())
- **sdk:** report a transaction the user rejects in the wallet as SigningRejectedError ([#1079](https://github.com/zama-ai/sdk/issues/1079)) ([f4563dd]())

## [3.10.0-beta.2](https://github.com/zama-ai/sdk/compare/v3.10.0-beta.1...v3.10.0-beta.2) (2026-12-08)

### Features

- **sdk:** cache public clear values with decryptPublicValues({ proof: false }) ([#1072](https://github.com/zama-ai/sdk/issues/1072)) ([ef0c576]())

### Build System

- **sdk:** raise the zod floor to 4.6.6 ([#1089](https://github.com/zama-ai/sdk/issues/1089)) ([0b620dc]())

## [4.0.0-alpha.14](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.13...v4.0.0-alpha.14) (2026-12-07)

### Bug Fixes

- **sdk:** match the hardhat preset to the v0.14 stack and add smart-account e2e tests ([#1060](https://github.com/zama-ai/sdk/issues/1060)) ([870add4]())

## [3.10.0-beta.1](https://github.com/zama-ai/sdk/compare/v3.9.3-beta.1...v3.10.0-beta.1) (2026-12-07)

### Features

- **vaults:** add prepareRecover to the vault client ([#1082](https://github.com/zama-ai/sdk/issues/1082)) ([4b07783]()), closes [zama-ai/super-app#1062]()

### Bug Fixes

- **sdk:** fail the receipt wait when the wallet cancels or replaces the transaction ([#1057](https://github.com/zama-ai/sdk/issues/1057)) ([c5bea1f]()), closes [zama-ai/sdk-internal#21]()

## [3.9.3-beta.1](https://github.com/zama-ai/sdk/compare/v3.9.2...v3.9.3-beta.1) (2026-12-04)

### Bug Fixes

- **react-sdk:** reset delegated decrypt hooks when the wallet account changes ([#1056](https://github.com/zama-ai/sdk/issues/1056)) ([52c3ffb]()), closes [zama-ai/sdk-internal#19]()
- **sdk:** sign and send with the account ViemSigner reports ([#1058](https://github.com/zama-ai/sdk/issues/1058)) ([b78d3fa]()), closes [zama-ai/sdk-internal#18]()

## [3.9.2](https://github.com/zama-ai/sdk/compare/v3.9.1...v3.9.2) (2026-12-04)

### Bug Fixes

- **sdk:** cache decrypted euint8/16/32 values ([#1055](https://github.com/zama-ai/sdk/issues/1055)) ([5b13ce7]())
- **sdk:** evict the transport key pair only when parsing rejects it ([#1059](https://github.com/zama-ai/sdk/issues/1059)) ([a2459a2]()), closes [zama-ai/sdk-internal#23]()

## [3.9.2-beta.2](https://github.com/zama-ai/sdk/compare/v3.9.2-beta.1...v3.9.2-beta.2) (2026-12-04)

### Bug Fixes

- **sdk:** evict the transport key pair only when parsing rejects it ([#1059](https://github.com/zama-ai/sdk/issues/1059)) ([a2459a2]()), closes [zama-ai/sdk-internal#23]()

## [3.9.2-beta.1](https://github.com/zama-ai/sdk/compare/v3.9.1...v3.9.2-beta.1) (2026-12-03)

### Bug Fixes

- **sdk:** cache decrypted euint8/16/32 values ([#1055](https://github.com/zama-ai/sdk/issues/1055)) ([5b13ce7]())

## [3.9.1](https://github.com/zama-ai/sdk/compare/v3.9.0...v3.9.1) (2026-12-03)

### Bug Fixes

- **sdk:** check the socket peer's UID in the Go and Rust clients ([#1025](https://github.com/zama-ai/sdk/issues/1025)) ([1bbb2ad]())
- **sdk:** key delegated decrypt cache by signer and verify stored permits ([#1027](https://github.com/zama-ai/sdk/issues/1027)) ([e6531dd]())
- **sdk:** only load stored permits signed for their scope ([#1023](https://github.com/zama-ai/sdk/issues/1023)) ([1d71627]())
- **sdk:** remove the T-Rex Zenith testnet preset ([#1028](https://github.com/zama-ai/sdk/issues/1028)) ([5765656]()), closes [#854]() [#854]() [#1025]()
- **sdk:** report a concurrent finalize in finalizeUnwrap as UnshieldAlreadyFinalizedError ([#1035](https://github.com/zama-ai/sdk/issues/1035)) ([92a4cd2]()), closes [#1034]()
- **sdk:** report a failed receipt wait after broadcast as TransactionOutcomeUnknownError ([#1034](https://github.com/zama-ai/sdk/issues/1034)) ([b093bce]())
- **sdk:** tag cached decrypted values when a derivation secret is set ([#1024](https://github.com/zama-ai/sdk/issues/1024)) ([00e4626]())
- **sdk:** verify prepared offline transaction matches the checked chain and calldata ([#1021](https://github.com/zama-ai/sdk/issues/1021)) ([6e0ad6a]())

## [4.0.0-alpha.13](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.12...v4.0.0-alpha.13) (2026-12-02)

### Bug Fixes

- **sdk:** bump @fhevm/sdk to 0.14.8 ([#1039](https://github.com/zama-ai/sdk/issues/1039)) ([1330f04]()), closes [1023/#1027]()

## [4.0.0-alpha.12](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.11...v4.0.0-alpha.12) (2026-12-02)

### Build System

- **sdk:** raise the ws floor to 8.23.0 ([#1040](https://github.com/zama-ai/sdk/issues/1040)) ([f973a27]())

## [4.0.0-alpha.11](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.10...v4.0.0-alpha.11) (2026-12-02)

### Features

- **examples:** split react-wagmi into Tokens, Delegation and Vaults tabs ([#914](https://github.com/zama-ai/sdk/issues/914)) ([811b3bd]())
- **sdk:** update bsc testnet addresses ([#944](https://github.com/zama-ai/sdk/issues/944)) ([4272f44]()), closes [zama-ai/fhevm#4723]()

### Bug Fixes

- **react-sdk:** refresh balances when someone else finalizes the unshield ([#984](https://github.com/zama-ai/sdk/issues/984)) ([2af12db]()), closes [#967]()
- **react-sdk:** stop leaking a non-exported sdk path into published types ([#1006](https://github.com/zama-ai/sdk/issues/1006)) ([fd0687d]())
- route daemon ownership to security team ([#981](https://github.com/zama-ai/sdk/issues/981)) ([d7590db]())
- **sdk:** check the socket peer's UID in the Go and Rust clients ([#1025](https://github.com/zama-ai/sdk/issues/1025)) ([1bbb2ad]())
- **sdk:** key delegated decrypt cache by signer and verify stored permits ([#1027](https://github.com/zama-ai/sdk/issues/1027)) ([e6531dd]())
- **sdk:** only load stored permits signed for their scope ([#1023](https://github.com/zama-ai/sdk/issues/1023)) ([1d71627]())
- **sdk:** remove the T-Rex Zenith testnet preset ([#1028](https://github.com/zama-ai/sdk/issues/1028)) ([5765656]()), closes [#854]() [#854]() [#1025]()
- **sdk:** report a failed receipt wait after broadcast as TransactionOutcomeUnknownError ([#1034](https://github.com/zama-ai/sdk/issues/1034)) ([b093bce]())
- **sdk:** tag cached decrypted values when a derivation secret is set ([#1024](https://github.com/zama-ai/sdk/issues/1024)) ([00e4626]())
- **sdk:** verify prepared offline transaction matches the checked chain and calldata ([#1021](https://github.com/zama-ai/sdk/issues/1021)) ([6e0ad6a]())
- **vaults:** leave a paused member out of a group join instead of refusing the group ([#978](https://github.com/zama-ai/sdk/issues/978)) ([0c34f7b]())
- **vaults:** lower MAX_GROUP_VAULTS from 8 to 4 ([#1001](https://github.com/zama-ai/sdk/issues/1001)) ([d9bf684]())
- **vaults:** read the batch before a batcher's first one as the contract does ([#998](https://github.com/zama-ai/sdk/issues/998)) ([13b0283]()), closes [zama-ai/super-app#874]()

### Code Refactoring

- **sdk:** decrypt one public uint through one internal helper ([#1004](https://github.com/zama-ai/sdk/issues/1004)) ([f35e3ed]()), closes [#961]()

## [3.9.1-beta.8](https://github.com/zama-ai/sdk/compare/v3.9.1-beta.7...v3.9.1-beta.8) (2026-12-02)

### Bug Fixes

- **sdk:** report a concurrent finalize in finalizeUnwrap as UnshieldAlreadyFinalizedError ([#1035](https://github.com/zama-ai/sdk/issues/1035)) ([92a4cd2]()), closes [#1034]()

## [3.9.1-beta.7](https://github.com/zama-ai/sdk/compare/v3.9.1-beta.6...v3.9.1-beta.7) (2026-12-02)

### Build System

- **sdk:** raise the ws floor to 8.23.0 ([#1040](https://github.com/zama-ai/sdk/issues/1040)) ([f973a27]())

## [3.9.1-beta.6](https://github.com/zama-ai/sdk/compare/v3.9.1-beta.5...v3.9.1-beta.6) (2026-12-01)

### Bug Fixes

- **sdk:** key delegated decrypt cache by signer and verify stored permits ([#1027](https://github.com/zama-ai/sdk/issues/1027)) ([e6531dd]())
- **sdk:** report a failed receipt wait after broadcast as TransactionOutcomeUnknownError ([#1034](https://github.com/zama-ai/sdk/issues/1034)) ([b093bce]())

## [3.9.1-beta.5](https://github.com/zama-ai/sdk/compare/v3.9.1-beta.4...v3.9.1-beta.5) (2026-11-30)

### Bug Fixes

- **sdk:** remove the T-Rex Zenith testnet preset ([#1028](https://github.com/zama-ai/sdk/issues/1028)) ([5765656]()), closes [#854]() [#854]() [#1025]()

## [3.9.1-beta.4](https://github.com/zama-ai/sdk/compare/v3.9.1-beta.3...v3.9.1-beta.4) (2026-11-30)

### Bug Fixes

- **sdk:** tag cached decrypted values when a derivation secret is set ([#1024](https://github.com/zama-ai/sdk/issues/1024)) ([00e4626]())

## [3.9.1-beta.3](https://github.com/zama-ai/sdk/compare/v3.9.1-beta.2...v3.9.1-beta.3) (2026-11-27)

### Bug Fixes

- **sdk:** check the socket peer's UID in the Go and Rust clients ([#1025](https://github.com/zama-ai/sdk/issues/1025)) ([1bbb2ad]())

## [3.9.1-beta.2](https://github.com/zama-ai/sdk/compare/v3.9.1-beta.1...v3.9.1-beta.2) (2026-11-27)

### Bug Fixes

- **sdk:** only load stored permits signed for their scope ([#1023](https://github.com/zama-ai/sdk/issues/1023)) ([1d71627]())

## [3.9.1-beta.1](https://github.com/zama-ai/sdk/compare/v3.9.0...v3.9.1-beta.1) (2026-11-26)

### Bug Fixes

- **sdk:** verify prepared offline transaction matches the checked chain and calldata ([#1021](https://github.com/zama-ai/sdk/issues/1021)) ([6e0ad6a]())

## [4.0.0-alpha.10](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.9...v4.0.0-alpha.10) (2026-11-26)

### Bug Fixes

- **sdk:** wire the bscTestnet ProtocolConfig address ([#1020](https://github.com/zama-ai/sdk/issues/1020)) ([d4d3046]())

## [3.9.0](https://github.com/zama-ai/sdk/compare/v3.8.0...v3.9.0) (2026-11-26)

### Features

- **daemon:** report daemon traffic in telemetry ([#947](https://github.com/zama-ai/sdk/issues/947)) ([d640d72]())
- **examples:** offer Sepolia alongside the custom environment in react-wagmi ([#952](https://github.com/zama-ai/sdk/issues/952)) ([59d9236]())
- **examples:** split react-wagmi into Tokens, Delegation and Vaults tabs ([#914](https://github.com/zama-ai/sdk/issues/914)) ([811b3bd]())
- **sdk:** update bsc testnet addresses ([#944](https://github.com/zama-ai/sdk/issues/944)) ([4272f44]()), closes [zama-ai/fhevm#4723]()
- **sdk:** verify the FHE public key and CRS against KMSGeneration (beta, @fhevm/sdk 0.13.9) ([#974](https://github.com/zama-ai/sdk/issues/974)) ([011ef7c]()), closes [#943]() [zama-ai/fhevm#5028]() [#943]()
- **vaults:** route a join to the next batch among several batchers ([#959](https://github.com/zama-ai/sdk/issues/959)) ([5bbc963]())

### Bug Fixes

- **daemon:** drop the CVE-2026-76844 waiver from the image scan ([#980](https://github.com/zama-ai/sdk/issues/980)) ([59ca2d3]()), closes [#906]() [#931]()
- **daemon:** risk-accept CVE-2026-124709 in the image scan ([#979](https://github.com/zama-ai/sdk/issues/979)) ([d5ea321]())
- **deps:** raise the Next.js floor to 16.4.6 in the examples and test app ([#955](https://github.com/zama-ai/sdk/issues/955)) ([c83d715]())
- **react-sdk:** refresh balances when someone else finalizes the unshield ([#984](https://github.com/zama-ai/sdk/issues/984)) ([2af12db]()), closes [#967]()
- **react-sdk:** stop leaking a non-exported sdk path into published types ([#1006](https://github.com/zama-ai/sdk/issues/1006)) ([fd0687d]())
- route daemon ownership to security team ([#981](https://github.com/zama-ai/sdk/issues/981)) ([d7590db]())
- **sdk:** keep interrupted unshields recoverable, checked under every interleaving ([#967](https://github.com/zama-ai/sdk/issues/967)) ([03c80c6]()), closes [unshield#1]() [#956]()
- **vaults:** leave a paused member out of a group join instead of refusing the group ([#978](https://github.com/zama-ai/sdk/issues/978)) ([0c34f7b]())
- **vaults:** lower MAX_GROUP_VAULTS from 8 to 4 ([#1001](https://github.com/zama-ai/sdk/issues/1001)) ([d9bf684]())
- **vaults:** read the batch before a batcher's first one as the contract does ([#998](https://github.com/zama-ai/sdk/issues/998)) ([13b0283]()), closes [zama-ai/super-app#874]()

### Code Refactoring

- **sdk:** decrypt one public uint through one internal helper ([#1004](https://github.com/zama-ai/sdk/issues/1004)) ([f35e3ed]()), closes [#961]()

### Build System

- **sdk:** bump @fhevm/sdk from 0.13.2 to 0.13.7 ([#971](https://github.com/zama-ai/sdk/issues/971)) ([3985b7c]())

## [3.9.0-beta.16](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.15...v3.9.0-beta.16) (2026-11-26)

### Bug Fixes

- **react-sdk:** stop leaking a non-exported sdk path into published types ([#1006](https://github.com/zama-ai/sdk/issues/1006)) ([fd0687d]())
- **vaults:** lower MAX_GROUP_VAULTS from 8 to 4 ([#1001](https://github.com/zama-ai/sdk/issues/1001)) ([d9bf684]())

### Code Refactoring

- **sdk:** decrypt one public uint through one internal helper ([#1004](https://github.com/zama-ai/sdk/issues/1004)) ([f35e3ed]()), closes [#961]()

## [3.9.0-beta.15](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.14...v3.9.0-beta.15) (2026-11-24)

### Features

- **examples:** split react-wagmi into Tokens, Delegation and Vaults tabs ([#914](https://github.com/zama-ai/sdk/issues/914)) ([811b3bd]())

## [3.9.0-beta.14](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.13...v3.9.0-beta.14) (2026-11-24)

### Bug Fixes

- **vaults:** read the batch before a batcher's first one as the contract does ([#998](https://github.com/zama-ai/sdk/issues/998)) ([13b0283]()), closes [zama-ai/super-app#874]()

## [3.9.0-beta.13](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.12...v3.9.0-beta.13) (2026-11-24)

### Bug Fixes

- **react-sdk:** refresh balances when someone else finalizes the unshield ([#984](https://github.com/zama-ai/sdk/issues/984)) ([2af12db]()), closes [#967]()

## [4.0.0-alpha.9](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.8...v4.0.0-alpha.9) (2026-11-23)

### Features

- **sdk:** verify the FHE public key and CRS against KMSGeneration (beta, @fhevm/sdk 0.13.9) ([#974](https://github.com/zama-ai/sdk/issues/974)) ([011ef7c]()), closes [#943]() [zama-ai/fhevm#5028]() [#943]()

## [4.0.0-alpha.8](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.7...v4.0.0-alpha.8) (2026-11-23)

### Features

- **sdk:** reject a chain without a KMSGeneration contract at createConfig ([#975](https://github.com/zama-ai/sdk/issues/975)) ([dea9ab7]())

## [4.0.0-alpha.7](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.6...v4.0.0-alpha.7) (2026-11-23)

### Features

- **vaults:** route a join to the next batch among several batchers ([#959](https://github.com/zama-ai/sdk/issues/959)) ([5bbc963]())

### Bug Fixes

- **daemon:** drop the CVE-2026-76844 waiver from the image scan ([#980](https://github.com/zama-ai/sdk/issues/980)) ([59ca2d3]()), closes [#906]() [#931]()
- **daemon:** risk-accept CVE-2026-124709 in the image scan ([#979](https://github.com/zama-ai/sdk/issues/979)) ([d5ea321]())
- **sdk:** keep interrupted unshields recoverable, checked under every interleaving ([#967](https://github.com/zama-ai/sdk/issues/967)) ([03c80c6]()), closes [unshield#1]() [#956]()

### Build System

- **sdk:** bump @fhevm/sdk from 0.13.2 to 0.13.7 ([#971](https://github.com/zama-ai/sdk/issues/971)) ([3985b7c]())

## [3.9.0-beta.12](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.11...v3.9.0-beta.12) (2026-11-23)

### Bug Fixes

- **vaults:** leave a paused member out of a group join instead of refusing the group ([#978](https://github.com/zama-ai/sdk/issues/978)) ([0c34f7b]())

## [3.9.0-beta.11](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.10...v3.9.0-beta.11) (2026-11-23)

### Features

- **sdk:** update bsc testnet addresses ([#944](https://github.com/zama-ai/sdk/issues/944)) ([4272f44]()), closes [zama-ai/fhevm#4723]()

## [3.9.0-beta.10](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.9...v3.9.0-beta.10) (2026-11-23)

### Bug Fixes

- route daemon ownership to security team ([#981](https://github.com/zama-ai/sdk/issues/981)) ([d7590db]())

## [3.9.0-beta.9](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.8...v3.9.0-beta.9) (2026-11-23)

### Features

- **sdk:** verify the FHE public key and CRS against KMSGeneration (beta, @fhevm/sdk 0.13.9) ([#974](https://github.com/zama-ai/sdk/issues/974)) ([011ef7c]()), closes [#943]() [zama-ai/fhevm#5028]() [#943]()

## [3.9.0-beta.8](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.7...v3.9.0-beta.8) (2026-11-23)

### Bug Fixes

- **daemon:** drop the CVE-2026-76844 waiver from the image scan ([#980](https://github.com/zama-ai/sdk/issues/980)) ([59ca2d3]()), closes [#906]() [#931]()

## [3.9.0-beta.7](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.6...v3.9.0-beta.7) (2026-11-23)

### Bug Fixes

- **daemon:** risk-accept CVE-2026-124709 in the image scan ([#979](https://github.com/zama-ai/sdk/issues/979)) ([d5ea321]())

## [3.9.0-beta.6](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.5...v3.9.0-beta.6) (2026-11-20)

### Build System

- **sdk:** bump @fhevm/sdk from 0.13.2 to 0.13.7 ([#971](https://github.com/zama-ai/sdk/issues/971)) ([3985b7c]())

## [3.9.0-beta.5](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.4...v3.9.0-beta.5) (2026-11-20)

### Bug Fixes

- **sdk:** keep interrupted unshields recoverable, checked under every interleaving ([#967](https://github.com/zama-ai/sdk/issues/967)) ([03c80c6]()), closes [unshield#1]() [#956]()

## [3.9.0-beta.4](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.3...v3.9.0-beta.4) (2026-11-19)

### Features

- **vaults:** route a join to the next batch among several batchers ([#959](https://github.com/zama-ai/sdk/issues/959)) ([5bbc963]())

## [4.0.0-alpha.6](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.5...v4.0.0-alpha.6) (2026-11-19)

### Features

- **daemon:** report daemon traffic in telemetry ([#947](https://github.com/zama-ai/sdk/issues/947)) ([d640d72]())
- **examples:** offer Sepolia alongside the custom environment in react-wagmi ([#952](https://github.com/zama-ai/sdk/issues/952)) ([59d9236]())

### Bug Fixes

- **deps:** raise the Next.js floor to 16.4.6 in the examples and test app ([#955](https://github.com/zama-ai/sdk/issues/955)) ([c83d715]())

## [3.9.0-beta.3](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.2...v3.9.0-beta.3) (2026-11-19)

### Features

- **examples:** offer Sepolia alongside the custom environment in react-wagmi ([#952](https://github.com/zama-ai/sdk/issues/952)) ([59d9236]())

## [3.9.0-beta.2](https://github.com/zama-ai/sdk/compare/v3.9.0-beta.1...v3.9.0-beta.2) (2026-11-17)

### Bug Fixes

- **deps:** raise the Next.js floor to 16.4.6 in the examples and test app ([#955](https://github.com/zama-ai/sdk/issues/955)) ([c83d715]())

## [3.9.0-beta.1](https://github.com/zama-ai/sdk/compare/v3.8.0...v3.9.0-beta.1) (2026-11-17)

### Features

- **daemon:** report daemon traffic in telemetry ([#947](https://github.com/zama-ai/sdk/issues/947)) ([d640d72]())

## [4.0.0-alpha.5](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.4...v4.0.0-alpha.5) (2026-11-17)

### Features

- **sdk:** verify the FHE public key and CRS against KMSGeneration ([#943](https://github.com/zama-ai/sdk/issues/943)) ([6997ff7]())

## [4.0.0-alpha.4](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.3...v4.0.0-alpha.4) (2026-11-16)

### ⚠ BREAKING CHANGES

- **deps-dev:** Disables CSS and IFrame loading by default (<a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2502">#2502</a>)</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/f21dbd7d0a0c63cdd41954ba5d0f05def4e0f2b3"><code>f21dbd7</code></a>
fix: Fixes cookie scope forgery vulnerability (<a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2477">#2477</a>)</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/0d4cdbe7442af49d16b49ddf1acf7cc9684ed318"><code>0d4cdbe</code></a>
fix: <a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2409">#2409</a>
Preserve character references in comment data (<a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2410">#2410</a>)</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/9c920a414a0e27a9c8f279a2be59beaaefd754e0"><code>9c920a4</code></a>
fix: <a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2407">#2407</a>
End comments at the first comment end tag when it overlaps a com...</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/5fb1df3df8fcbd037341e848bfd33e5a35c6d910"><code>5fb1df3</code></a>
fix: <a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2363">#2363</a>
Avoids cloning all properties in CSSPropertyManager.toString() (...</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/de0a1e9107f75dc089cf72853257c83818e1874b"><code>de0a1e9</code></a>
fix: <a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2344">#2344</a>
Resolve every var() in a value, not only the first one (<a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2395">#2395</a>)</li>
<li>Additional commits viewable in <a
href="https://github.com/capricorn86/happy-dom/compare/v20.14.0...v21.0.3">compare
view</a></li>
</ul>
</details>
<br />


[![Dependabot compatibility
score](https://dependabot-badges.githubapp.com/badges/compatibility_score?dependency-name=happy-dom&package-manager=npm_and_yarn&previous-version=20.14.0&new-version=21.0.3)](https://docs.github.com/en/github/managing-security-vulnerabilities/about-dependabot-security-updates#about-compatibility-scores)

Dependabot will resolve any conflicts with this PR as long as you don't
alter it yourself. You can also trigger a rebase manually by commenting
`@dependabot rebase`.

[//]: # (dependabot-automerge-start)
[//]: # (dependabot-automerge-end)

- **deps-dev:** bump happy-dom from 20.14.0 to 21.0.3 ([#850](https://github.com/zama-ai/sdk/issues/850)) ([035114c]())

### Features

- **errors:** typed errors for HCU limit reverts ([#885](https://github.com/zama-ai/sdk/issues/885)) ([145adbf]())
- **examples:** add Privy wallet modal to react-wagmi ([#882](https://github.com/zama-ai/sdk/issues/882)) ([5651f50]())
- **examples:** consolidate the per-chain example apps behind a network picker ([#873](https://github.com/zama-ai/sdk/issues/873)) ([9982fd5]())
- **examples:** harden react-wagmi for public hosting ([#878](https://github.com/zama-ai/sdk/issues/878)) ([4b16f16]())
- **examples:** replace Privy with Dynamic in react-wagmi ([#910](https://github.com/zama-ai/sdk/issues/910)) ([f7c728b]())
- **examples:** wallet modal and custom environment in react-wagmi ([#881](https://github.com/zama-ai/sdk/issues/881)) ([7bb84fe]()), closes [#882]() [#873]() [#878]() [#880]() [#882]()
- **sdk:** add an optional multicall read to GenericProvider ([#926](https://github.com/zama-ai/sdk/issues/926)) ([0c9f830]())
- **vaults:** batch status, open batches, and reads on another chain ([#911](https://github.com/zama-ai/sdk/issues/911)) ([e38322f]()), closes [#915]()
- **vaults:** join batchers with confidentialTransferAndCall and check group routers against the configured chain ([#902](https://github.com/zama-ai/sdk/issues/902)) ([1ac7e64]())
- **vaults:** multi-vault groups over the batcher router ([#781](https://github.com/zama-ai/sdk/issues/781)) ([998f941]()), closes [#748]()
- **vaults:** prepare seam for group joins, user-driven finalize, and router call builders ([#898](https://github.com/zama-ai/sdk/issues/898)) ([57f4240]()), closes [#781]() [#748]()
- **vaults:** replace the vault classes with a vault client ([#924](https://github.com/zama-ai/sdk/issues/924)) ([58bf7c4]())

### Bug Fixes

- **daemon:** risk-accept CVE-2026-76844 in the image scan ([#906](https://github.com/zama-ai/sdk/issues/906)) ([13418ba]())
- **deps:** raise the uuid floor in the react-wagmi example ([#923](https://github.com/zama-ai/sdk/issues/923)) ([80ba309]())
- **deps:** update dev tooling advisories and pin the CI Safe Chain installer ([#886](https://github.com/zama-ai/sdk/issues/886)) ([4c5ea28]())
- drop-amoy-mock-registry ([#883](https://github.com/zama-ai/sdk/issues/883)) ([2fd030a]())
- **react-sdk:** refetch the registry chain id when a wallet connects on another chain ([#872](https://github.com/zama-ai/sdk/issues/872)) ([ea0ce57]()), closes [#873]() [#873]() [#873]()
- **react-sdk:** resolve Safe and EIP-5792 wallet hashes to receipts in WagmiProvider ([#880](https://github.com/zama-ai/sdk/issues/880)) ([95ef735]())
- remove ApiKeyCookie relayer auth ([#913](https://github.com/zama-ai/sdk/issues/913)) ([0fd0350]())
- revoked wrapper discovery ([#912](https://github.com/zama-ai/sdk/issues/912)) ([86270d9]())
- **sdk:** freeze exported chain presets at runtime ([#900](https://github.com/zama-ai/sdk/issues/900)) ([38457f7]())

### Build System

- **deps:** bump turbo from 2.11.2 to 2.11.10 ([#871](https://github.com/zama-ai/sdk/issues/871)) ([25c5dfa]())
- update Node to 24.22.3 ([#928](https://github.com/zama-ai/sdk/issues/928)) ([d6f96b1]())

## [3.8.0](https://github.com/zama-ai/sdk/compare/v3.7.2...v3.8.0) (2026-11-16)

### ⚠ BREAKING CHANGES

- **deps-dev:** Disables CSS and IFrame loading by default (<a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2502">#2502</a>)</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/f21dbd7d0a0c63cdd41954ba5d0f05def4e0f2b3"><code>f21dbd7</code></a>
fix: Fixes cookie scope forgery vulnerability (<a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2477">#2477</a>)</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/0d4cdbe7442af49d16b49ddf1acf7cc9684ed318"><code>0d4cdbe</code></a>
fix: <a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2409">#2409</a>
Preserve character references in comment data (<a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2410">#2410</a>)</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/9c920a414a0e27a9c8f279a2be59beaaefd754e0"><code>9c920a4</code></a>
fix: <a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2407">#2407</a>
End comments at the first comment end tag when it overlaps a com...</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/5fb1df3df8fcbd037341e848bfd33e5a35c6d910"><code>5fb1df3</code></a>
fix: <a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2363">#2363</a>
Avoids cloning all properties in CSSPropertyManager.toString() (...</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/de0a1e9107f75dc089cf72853257c83818e1874b"><code>de0a1e9</code></a>
fix: <a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2344">#2344</a>
Resolve every var() in a value, not only the first one (<a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2395">#2395</a>)</li>
<li>Additional commits viewable in <a
href="https://github.com/capricorn86/happy-dom/compare/v20.14.0...v21.0.3">compare
view</a></li>
</ul>
</details>
<br />


[![Dependabot compatibility
score](https://dependabot-badges.githubapp.com/badges/compatibility_score?dependency-name=happy-dom&package-manager=npm_and_yarn&previous-version=20.14.0&new-version=21.0.3)](https://docs.github.com/en/github/managing-security-vulnerabilities/about-dependabot-security-updates#about-compatibility-scores)

Dependabot will resolve any conflicts with this PR as long as you don't
alter it yourself. You can also trigger a rebase manually by commenting
`@dependabot rebase`.

[//]: # (dependabot-automerge-start)
[//]: # (dependabot-automerge-end)

- **deps-dev:** bump happy-dom from 20.14.0 to 21.0.3 ([#850](https://github.com/zama-ai/sdk/issues/850)) ([035114c]())

### Features

- **daemon:** add the SDK daemon with Rust and Go clients ([#813](https://github.com/zama-ai/sdk/issues/813)) ([a52315f]())
- **errors:** typed errors for HCU limit reverts ([#885](https://github.com/zama-ai/sdk/issues/885)) ([145adbf]())
- **examples:** add Privy wallet modal to react-wagmi ([#882](https://github.com/zama-ai/sdk/issues/882)) ([5651f50]())
- **examples:** consolidate the per-chain example apps behind a network picker ([#873](https://github.com/zama-ai/sdk/issues/873)) ([9982fd5]())
- **examples:** harden react-wagmi for public hosting ([#878](https://github.com/zama-ai/sdk/issues/878)) ([4b16f16]())
- **examples:** replace Privy with Dynamic in react-wagmi ([#910](https://github.com/zama-ai/sdk/issues/910)) ([f7c728b]())
- **examples:** wallet modal and custom environment in react-wagmi ([#881](https://github.com/zama-ai/sdk/issues/881)) ([7bb84fe]()), closes [#882]() [#873]() [#878]() [#880]() [#882]()
- **sdk:** add an optional multicall read to GenericProvider ([#926](https://github.com/zama-ai/sdk/issues/926)) ([0c9f830]())
- stop-auto-clearing-credentials-and-decrypt-cache-on-wallet ([#859](https://github.com/zama-ai/sdk/issues/859)) ([17db9c5]())
- telemetry-query-params ([#858](https://github.com/zama-ai/sdk/issues/858)) ([f642cfb]())
- **vaults:** batch status, open batches, and reads on another chain ([#911](https://github.com/zama-ai/sdk/issues/911)) ([e38322f]()), closes [#915]()
- **vaults:** join batchers with confidentialTransferAndCall and check group routers against the configured chain ([#902](https://github.com/zama-ai/sdk/issues/902)) ([1ac7e64]())
- **vaults:** multi-vault groups over the batcher router ([#781](https://github.com/zama-ai/sdk/issues/781)) ([998f941]()), closes [#748]()
- **vaults:** prepare seam for group joins, user-driven finalize, and router call builders ([#898](https://github.com/zama-ai/sdk/issues/898)) ([57f4240]()), closes [#781]() [#748]()
- **vaults:** replace the vault classes with a vault client ([#924](https://github.com/zama-ai/sdk/issues/924)) ([58bf7c4]())

### Bug Fixes

- bigint free permit signing ([#834](https://github.com/zama-ai/sdk/issues/834)) ([825f6bc]()), closes [#701]()
- **daemon:** risk-accept CVE-2026-76844 in the image scan ([#906](https://github.com/zama-ai/sdk/issues/906)) ([13418ba]())
- **deps:** raise the uuid floor in the react-wagmi example ([#923](https://github.com/zama-ai/sdk/issues/923)) ([80ba309]())
- **deps:** update dev tooling advisories and pin the CI Safe Chain installer ([#886](https://github.com/zama-ai/sdk/issues/886)) ([4c5ea28]())
- drop-amoy-mock-registry ([#883](https://github.com/zama-ai/sdk/issues/883)) ([2fd030a]())
- **react-sdk:** refetch the registry chain id when a wallet connects on another chain ([#872](https://github.com/zama-ai/sdk/issues/872)) ([ea0ce57]()), closes [#873]() [#873]() [#873]()
- **react-sdk:** resolve Safe and EIP-5792 wallet hashes to receipts in WagmiProvider ([#880](https://github.com/zama-ai/sdk/issues/880)) ([95ef735]())
- remove ApiKeyCookie relayer auth ([#913](https://github.com/zama-ai/sdk/issues/913)) ([0fd0350]())
- remove the InGen testnet preset and example ([#854](https://github.com/zama-ai/sdk/issues/854)) ([4136b52]())
- **sdk:** freeze exported chain presets at runtime ([#900](https://github.com/zama-ai/sdk/issues/900)) ([38457f7]())

### Build System

- **daemon:** scan the daemon image with Trivy and bump dependencies ([#835](https://github.com/zama-ai/sdk/issues/835)) ([7fb932b]())
- **deps:** bump turbo from 2.11.2 to 2.11.10 ([#871](https://github.com/zama-ai/sdk/issues/871)) ([25c5dfa]())
- **security:** refresh container base images and toolchains ([#865](https://github.com/zama-ai/sdk/issues/865)) ([18ff429]())
- update Node to 24.22.3 ([#928](https://github.com/zama-ai/sdk/issues/928)) ([d6f96b1]())

## [3.8.0-beta.22](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.21...v3.8.0-beta.22) (2026-11-16)

### Bug Fixes

- **deps:** raise the uuid floor in the react-wagmi example ([#923](https://github.com/zama-ai/sdk/issues/923)) ([80ba309]())

## [3.8.0-beta.21](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.20...v3.8.0-beta.21) (2026-11-13)

### Features

- **sdk:** add an optional multicall read to GenericProvider ([#926](https://github.com/zama-ai/sdk/issues/926)) ([0c9f830]())
- **vaults:** replace the vault classes with a vault client ([#924](https://github.com/zama-ai/sdk/issues/924)) ([58bf7c4]())

## [3.8.0-beta.20](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.19...v3.8.0-beta.20) (2026-11-12)

### Build System

- update Node to 24.22.3 ([#928](https://github.com/zama-ai/sdk/issues/928)) ([d6f96b1]())

## [3.8.0-beta.19](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.18...v3.8.0-beta.19) (2026-11-10)

### Features

- **vaults:** batch status, open batches, and reads on another chain ([#911](https://github.com/zama-ai/sdk/issues/911)) ([e38322f]()), closes [#915]()

## [3.8.0-beta.18](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.17...v3.8.0-beta.18) (2026-11-10)

### Features

- **examples:** replace Privy with Dynamic in react-wagmi ([#910](https://github.com/zama-ai/sdk/issues/910)) ([f7c728b]())

## [3.8.0-beta.17](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.16...v3.8.0-beta.17) (2026-11-10)

### Features

- **errors:** typed errors for HCU limit reverts ([#885](https://github.com/zama-ai/sdk/issues/885)) ([145adbf]())

### Bug Fixes

- remove ApiKeyCookie relayer auth ([#913](https://github.com/zama-ai/sdk/issues/913)) ([0fd0350]())

## [3.7.2](https://github.com/zama-ai/sdk/compare/v3.7.1...v3.7.2) (2026-11-09)

### Bug Fixes

- revoked wrapper discovery ([#912](https://github.com/zama-ai/sdk/issues/912)) ([86270d9]())

## [3.8.0-beta.16](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.15...v3.8.0-beta.16) (2026-11-05)

### Features

- **examples:** wallet modal and custom environment in react-wagmi ([#881](https://github.com/zama-ai/sdk/issues/881)) ([7bb84fe]()), closes [#882]() [#873]() [#878]() [#880]() [#882]()

## [3.8.0-beta.15](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.14...v3.8.0-beta.15) (2026-11-05)

### Features

- **vaults:** join batchers with confidentialTransferAndCall and check group routers against the configured chain ([#902](https://github.com/zama-ai/sdk/issues/902)) ([1ac7e64]())

## [3.8.0-beta.14](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.13...v3.8.0-beta.14) (2026-11-05)

### Features

- **vaults:** prepare seam for group joins, user-driven finalize, and router call builders ([#898](https://github.com/zama-ai/sdk/issues/898)) ([57f4240]()), closes [#781]() [#748]()

## [3.8.0-beta.13](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.12...v3.8.0-beta.13) (2026-11-05)

### Features

- **examples:** add Privy wallet modal to react-wagmi ([#882](https://github.com/zama-ai/sdk/issues/882)) ([5651f50]())
- **examples:** consolidate the per-chain example apps behind a network picker ([#873](https://github.com/zama-ai/sdk/issues/873)) ([9982fd5]())
- **examples:** harden react-wagmi for public hosting ([#878](https://github.com/zama-ai/sdk/issues/878)) ([4b16f16]())

### Bug Fixes

- **daemon:** risk-accept CVE-2026-76844 in the image scan ([#906](https://github.com/zama-ai/sdk/issues/906)) ([13418ba]())
- **react-sdk:** resolve Safe and EIP-5792 wallet hashes to receipts in WagmiProvider ([#880](https://github.com/zama-ai/sdk/issues/880)) ([95ef735]())

## [3.8.0-beta.12](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.11...v3.8.0-beta.12) (2026-11-04)

### Bug Fixes

- **sdk:** freeze exported chain presets at runtime ([#900](https://github.com/zama-ai/sdk/issues/900)) ([38457f7]())

## [3.8.0-beta.11](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.10...v3.8.0-beta.11) (2026-11-02)

### Bug Fixes

- **deps:** update dev tooling advisories and pin the CI Safe Chain installer ([#886](https://github.com/zama-ai/sdk/issues/886)) ([4c5ea28]())

## [3.8.0-beta.10](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.9...v3.8.0-beta.10) (2026-11-02)

### Bug Fixes

- **react-sdk:** refetch the registry chain id when a wallet connects on another chain ([#872](https://github.com/zama-ai/sdk/issues/872)) ([ea0ce57]()), closes [#873]() [#873]() [#873]()

## [3.8.0-beta.9](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.8...v3.8.0-beta.9) (2026-11-02)

### Bug Fixes

- drop-amoy-mock-registry ([#883](https://github.com/zama-ai/sdk/issues/883)) ([2fd030a]())

## [3.8.0-beta.8](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.7...v3.8.0-beta.8) (2026-10-26)

### ⚠ BREAKING CHANGES

- **deps-dev:** Disables CSS and IFrame loading by default (<a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2502">#2502</a>)</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/f21dbd7d0a0c63cdd41954ba5d0f05def4e0f2b3"><code>f21dbd7</code></a>
fix: Fixes cookie scope forgery vulnerability (<a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2477">#2477</a>)</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/0d4cdbe7442af49d16b49ddf1acf7cc9684ed318"><code>0d4cdbe</code></a>
fix: <a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2409">#2409</a>
Preserve character references in comment data (<a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2410">#2410</a>)</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/9c920a414a0e27a9c8f279a2be59beaaefd754e0"><code>9c920a4</code></a>
fix: <a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2407">#2407</a>
End comments at the first comment end tag when it overlaps a com...</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/5fb1df3df8fcbd037341e848bfd33e5a35c6d910"><code>5fb1df3</code></a>
fix: <a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2363">#2363</a>
Avoids cloning all properties in CSSPropertyManager.toString() (...</li>
<li><a
href="https://github.com/capricorn86/happy-dom/commit/de0a1e9107f75dc089cf72853257c83818e1874b"><code>de0a1e9</code></a>
fix: <a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2344">#2344</a>
Resolve every var() in a value, not only the first one (<a
href="https://redirect.github.com/capricorn86/happy-dom/issues/2395">#2395</a>)</li>
<li>Additional commits viewable in <a
href="https://github.com/capricorn86/happy-dom/compare/v20.14.0...v21.0.3">compare
view</a></li>
</ul>
</details>
<br />


[![Dependabot compatibility
score](https://dependabot-badges.githubapp.com/badges/compatibility_score?dependency-name=happy-dom&package-manager=npm_and_yarn&previous-version=20.14.0&new-version=21.0.3)](https://docs.github.com/en/github/managing-security-vulnerabilities/about-dependabot-security-updates#about-compatibility-scores)

Dependabot will resolve any conflicts with this PR as long as you don't
alter it yourself. You can also trigger a rebase manually by commenting
`@dependabot rebase`.

[//]: # (dependabot-automerge-start)
[//]: # (dependabot-automerge-end)

- **deps-dev:** bump happy-dom from 20.14.0 to 21.0.3 ([#850](https://github.com/zama-ai/sdk/issues/850)) ([035114c]())

### Features

- **vaults:** multi-vault groups over the batcher router ([#781](https://github.com/zama-ai/sdk/issues/781)) ([998f941]()), closes [#748]()

### Build System

- **deps:** bump turbo from 2.11.2 to 2.11.10 ([#871](https://github.com/zama-ai/sdk/issues/871)) ([25c5dfa]())

## [3.8.0-beta.7](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.6...v3.8.0-beta.7) (2026-10-22)

### Bug Fixes

- **security:** patch handlebars, vite, vitest, markdown-it, undici, brace-expansion, source-map-js ([#867](https://github.com/zama-ai/sdk/issues/867)) ([5a7c31d]()), closes [#864]() [#845]() [#846]() [#861]()

### Build System

- **security:** update Node to 24.22.1 and Next to 16.4 and remove InGen testnet ([#864](https://github.com/zama-ai/sdk/issues/864)) ([7ab9a07]())

## [4.0.0-alpha.3](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.2...v4.0.0-alpha.3) (2026-10-22)

### Features

- telemetry-query-params ([#858](https://github.com/zama-ai/sdk/issues/858)) ([f642cfb]())

### Bug Fixes

- **security:** patch handlebars, vite, vitest, markdown-it, undici, brace-expansion, source-map-js ([#867](https://github.com/zama-ai/sdk/issues/867)) ([5a7c31d]()), closes [#864]() [#845]() [#846]() [#861]()

### Build System

- **security:** refresh container base images and toolchains ([#865](https://github.com/zama-ai/sdk/issues/865)) ([18ff429]())
- **security:** update Node to 24.22.1 and Next to 16.4 and remove InGen testnet ([#864](https://github.com/zama-ai/sdk/issues/864)) ([7ab9a07]())

## [4.0.0-alpha.2](https://github.com/zama-ai/sdk/compare/v4.0.0-alpha.1...v4.0.0-alpha.2) (2026-10-21)

### Features

- add confidential ERC-4626 vault support (batched deposits/withdrawals) ([#748](https://github.com/zama-ai/sdk/issues/748)) ([426198a]())
- **daemon:** add the SDK daemon with Rust and Go clients ([#813](https://github.com/zama-ai/sdk/issues/813)) ([a52315f]())
- expose wildcard delegation ([#703](https://github.com/zama-ai/sdk/issues/703)) ([#819](https://github.com/zama-ai/sdk/issues/819)) ([8a7cc3d]())
- offline permit chunking ([#820](https://github.com/zama-ai/sdk/issues/820)) ([957a58e]())
- stop-auto-clearing-credentials-and-decrypt-cache-on-wallet ([#859](https://github.com/zama-ai/sdk/issues/859)) ([17db9c5]())
- telemetry ([#826](https://github.com/zama-ai/sdk/issues/826)) ([a65488b]())
- zenith trex testnet ([#812](https://github.com/zama-ai/sdk/issues/812)) ([860acf4]())

### Bug Fixes

- bigint free permit signing ([#834](https://github.com/zama-ai/sdk/issues/834)) ([825f6bc]()), closes [#701]()
- **go:** bump the Go module path to v4 ([#863](https://github.com/zama-ai/sdk/issues/863)) ([b522872]())
- remove the InGen testnet preset and example ([#854](https://github.com/zama-ai/sdk/issues/854)) ([4136b52]())
- **sdk:** normalize permit signature recovery byte to 27/28 ([#806](https://github.com/zama-ai/sdk/issues/806)) ([9de6352]())

### Build System

- **daemon:** scan the daemon image with Trivy and bump dependencies ([#835](https://github.com/zama-ai/sdk/issues/835)) ([7fb932b]())

## [4.0.0-alpha.1](https://github.com/zama-ai/sdk/compare/v3.7.0-alpha.2...v4.0.0-alpha.1) (2026-09-24)

### ⚠ BREAKING CHANGES

- bump major for the @fhevm/sdk 0.14 upgrade (#809)

### Features

- bump major for the @fhevm/sdk 0.14 upgrade ([#809](https://github.com/zama-ai/sdk/issues/809)) ([f78242f]())

## [3.7.0-alpha.2](https://github.com/zama-ai/sdk/compare/v3.7.0-alpha.1...v3.7.0-alpha.2) (2026-09-15)

### Features

- extend KMS recovery & invalidation to V2 permits ([#727](https://github.com/zama-ai/sdk/issues/727)) ([e3eec34]())

## [3.7.0-alpha.1](https://github.com/zama-ai/sdk/compare/v3.6.0...v3.7.0-alpha.1) (2026-09-14)

### Features

- expose wildcard delegation ([#703](https://github.com/zama-ai/sdk/issues/703)) ([c9749fb]())
- unified-decryption-for-offline-permit-flow ([#705](https://github.com/zama-ai/sdk/issues/705)) ([e570253]())
- v2 wildcard permits ([#653](https://github.com/zama-ai/sdk/issues/653)) ([8b07926]())
- wire v1v2 permit branching into decryption ([#684](https://github.com/zama-ai/sdk/issues/684)) ([4957a0c]())

## [3.7.1](https://github.com/zama-ai/sdk/compare/v3.7.0...v3.7.1) (2026-10-22)

### Bug Fixes

- **security:** patch handlebars, vite, vitest, markdown-it, undici, brace-expansion, source-map-js ([#867](https://github.com/zama-ai/sdk/issues/867)) ([5a7c31d]()), closes [#864]() [#845]() [#846]() [#861]()

### Build System

- **security:** update Node to 24.22.1 and Next to 16.4 and remove InGen testnet ([#864](https://github.com/zama-ai/sdk/issues/864)) ([7ab9a07]())

## [3.8.0-beta.6](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.5...v3.8.0-beta.6) (2026-10-22)

### Build System

- **security:** refresh container base images and toolchains ([#865](https://github.com/zama-ai/sdk/issues/865)) ([18ff429]())

## [3.8.0-beta.5](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.4...v3.8.0-beta.5) (2026-10-21)

### Features

- telemetry-query-params ([#858](https://github.com/zama-ai/sdk/issues/858)) ([f642cfb]())

## [3.8.0-beta.4](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.3...v3.8.0-beta.4) (2026-10-21)

### Features

- stop-auto-clearing-credentials-and-decrypt-cache-on-wallet ([#859](https://github.com/zama-ai/sdk/issues/859)) ([17db9c5]())

## [3.8.0-beta.3](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.2...v3.8.0-beta.3) (2026-10-20)

### Bug Fixes

- bigint free permit signing ([#834](https://github.com/zama-ai/sdk/issues/834)) ([825f6bc]()), closes [#701]()

## [3.8.0-beta.2](https://github.com/zama-ai/sdk/compare/v3.8.0-beta.1...v3.8.0-beta.2) (2026-10-19)

### Bug Fixes

- remove the InGen testnet preset and example ([#854](https://github.com/zama-ai/sdk/issues/854)) ([4136b52]())

## [3.8.0-beta.1](https://github.com/zama-ai/sdk/compare/v3.7.0...v3.8.0-beta.1) (2026-10-19)

### Features

- **daemon:** add the SDK daemon with Rust and Go clients ([#813](https://github.com/zama-ai/sdk/issues/813)) ([a52315f]())

### Build System

- **daemon:** scan the daemon image with Trivy and bump dependencies ([#835](https://github.com/zama-ai/sdk/issues/835)) ([7fb932b]())

## [3.7.0](https://github.com/zama-ai/sdk/compare/v3.6.0...v3.7.0) (2026-10-19)

### Features

- add confidential ERC-4626 vault support (batched deposits/withdrawals) ([#748](https://github.com/zama-ai/sdk/issues/748)) ([426198a]())
- expose wildcard delegation ([#703](https://github.com/zama-ai/sdk/issues/703)) ([#819](https://github.com/zama-ai/sdk/issues/819)) ([8a7cc3d]())
- offline permit chunking ([#820](https://github.com/zama-ai/sdk/issues/820)) ([957a58e]())
- telemetry ([#826](https://github.com/zama-ai/sdk/issues/826)) ([a65488b]())
- zenith trex testnet ([#812](https://github.com/zama-ai/sdk/issues/812)) ([860acf4]())

### Bug Fixes

- **sdk:** normalize permit signature recovery byte to 27/28 ([#806](https://github.com/zama-ai/sdk/issues/806)) ([9de6352]())

## [3.7.0-beta.8](https://github.com/zama-ai/sdk/compare/v3.7.0-beta.7...v3.7.0-beta.8) (2026-10-09)

### Build System

- **daemon:** scan the daemon image with Trivy and bump dependencies ([#835](https://github.com/zama-ai/sdk/issues/835)) ([7fb932b]())

## [3.7.0-beta.7](https://github.com/zama-ai/sdk/compare/v3.7.0-beta.6...v3.7.0-beta.7) (2026-10-08)

### Features

- **daemon:** add the SDK daemon with Rust and Go clients ([#813](https://github.com/zama-ai/sdk/issues/813)) ([a52315f]())

## [3.7.0-beta.6](https://github.com/zama-ai/sdk/compare/v3.7.0-beta.5...v3.7.0-beta.6) (2026-10-06)

### Features

- telemetry ([#826](https://github.com/zama-ai/sdk/issues/826)) ([a65488b]())

## [3.7.0-beta.5](https://github.com/zama-ai/sdk/compare/v3.7.0-beta.4...v3.7.0-beta.5) (2026-10-01)

### Features

- offline permit chunking ([#820](https://github.com/zama-ai/sdk/issues/820)) ([957a58e]())

## [3.7.0-beta.4](https://github.com/zama-ai/sdk/compare/v3.7.0-beta.3...v3.7.0-beta.4) (2026-09-30)

### Features

- expose wildcard delegation ([#703](https://github.com/zama-ai/sdk/issues/703)) ([#819](https://github.com/zama-ai/sdk/issues/819)) ([8a7cc3d]())

## [3.7.0-beta.3](https://github.com/zama-ai/sdk/compare/v3.7.0-beta.2...v3.7.0-beta.3) (2026-09-28)

### Features

- zenith trex testnet ([#812](https://github.com/zama-ai/sdk/issues/812)) ([860acf4]())

## [3.7.0-beta.2](https://github.com/zama-ai/sdk/compare/v3.7.0-beta.1...v3.7.0-beta.2) (2026-09-24)

### Bug Fixes

- **sdk:** normalize permit signature recovery byte to 27/28 ([#806](https://github.com/zama-ai/sdk/issues/806)) ([9de6352]())

## [3.7.0-beta.1](https://github.com/zama-ai/sdk/compare/v3.6.0...v3.7.0-beta.1) (2026-09-23)

### Features

- add confidential ERC-4626 vault support (batched deposits/withdrawals) ([#748](https://github.com/zama-ai/sdk/issues/748)) ([426198a]())

## [3.6.0](https://github.com/zama-ai/sdk/compare/v3.5.1...v3.6.0) (2026-09-11)

### Features

- **sdk:** offload encryption to a web worker in the web() transport ([#683](https://github.com/zama-ai/sdk/issues/683)) ([981d351]())

### Bug Fixes

- relayers chains validation ([#730](https://github.com/zama-ai/sdk/issues/730)) ([e6fa940]())
- **sdk:** structured events + metadata for wallet signing/permit fai… ([#701](https://github.com/zama-ai/sdk/issues/701)) ([ca21b77]())
- self-heal stale pending-unshield pointer ([#645](https://github.com/zama-ai/sdk/issues/645)) ([6bc356d]())

## [3.6.0-beta.3](https://github.com/zama-ai/sdk/compare/v3.6.0-beta.2...v3.6.0-beta.3) (2026-09-11)

### Bug Fixes

- relayers chains validation ([#730](https://github.com/zama-ai/sdk/issues/730)) ([e6fa940]())

## [3.6.0-alpha.3](https://github.com/zama-ai/sdk/compare/v3.6.0-alpha.2...v3.6.0-alpha.3) (2026-09-04)

### Features

- expose wildcard delegation ([#703](https://github.com/zama-ai/sdk/issues/703)) ([c9749fb]())

## [3.6.0-alpha.2](https://github.com/zama-ai/sdk/compare/v3.6.0-alpha.1...v3.6.0-alpha.2) (2026-09-04)

### Features

- wire v1v2 permit branching into decryption ([#684](https://github.com/zama-ai/sdk/issues/684)) ([4957a0c]())

## [3.6.0-beta.2](https://github.com/zama-ai/sdk/compare/v3.6.0-beta.1...v3.6.0-beta.2) (2026-09-03)

### Bug Fixes

- **sdk:** structured events + metadata for wallet signing/permit fai… ([#701](https://github.com/zama-ai/sdk/issues/701)) ([ca21b77]())

## [3.6.0-beta.1](https://github.com/zama-ai/sdk/compare/v3.5.2-beta.1...v3.6.0-beta.1) (2026-09-02)

### Features

- **sdk:** offload encryption to a web worker in the web() transport ([#683](https://github.com/zama-ai/sdk/issues/683)) ([981d351]())

## [3.6.0-alpha.1](https://github.com/zama-ai/sdk/compare/v3.5.1...v3.6.0-alpha.1) (2026-08-28)

### Features

- v2 wildcard permits ([#653](https://github.com/zama-ai/sdk/issues/653)) ([8b07926]())

## [3.5.2-beta.1](https://github.com/zama-ai/sdk/compare/v3.5.1...v3.5.2-beta.1) (2026-08-28)

### Bug Fixes

- self-heal stale pending-unshield pointer ([#645](https://github.com/zama-ai/sdk/issues/645)) ([6bc356d]())

## [3.5.1](https://github.com/zama-ai/sdk/compare/v3.5.0...v3.5.1) (2026-08-27)

### Build System

- trigger Build ([#651](https://github.com/zama-ai/sdk/issues/651)) ([34a4240]())

## [3.5.1-alpha.1](https://github.com/zama-ai/sdk/compare/v3.5.0...v3.5.1-alpha.1) (2026-08-26)

### Build System

- trigger Build ([#651](https://github.com/zama-ai/sdk/issues/651)) ([34a4240]())

## [3.5.0](https://github.com/zama-ai/sdk/compare/v3.4.0...v3.5.0) (2026-08-26)

### Features

- add polygon support ([#638](https://github.com/zama-ai/sdk/issues/638)) ([f97f9f6]())
- **credentials:** optional derivationSecret wrapping for at-rest private key protection [SDK-135] ([#547](https://github.com/zama-ai/sdk/issues/547)) ([65a60eb]())
- **examples:** add example-polygon-amoy app ([#603](https://github.com/zama-ai/sdk/issues/603)) ([be7fbac]())
- offline permit flow ([#634](https://github.com/zama-ai/sdk/issues/634)) ([bbfae74]())
- revoked kms context recovery ([#633](https://github.com/zama-ai/sdk/issues/633)) ([8f1e9d1]())
- **sdk:** add Polygon Amoy (80002) chain preset ([#602](https://github.com/zama-ai/sdk/issues/602)) ([bf6157b]())
- **sdk:** offline signing `prepare` for out-of-process custody (SDK-75) ([#345](https://github.com/zama-ai/sdk/issues/345)) ([66b8b40]()), closes [#7]()

### Bug Fixes

- add browser compatibility lint ([#625](https://github.com/zama-ai/sdk/issues/625)) ([cb27545]())
- **examples:** derive relayer proxy URL from window origin ([#635](https://github.com/zama-ai/sdk/issues/635)) ([e676154]())
- **examples:** switch Sepolia/Hoodi explorer links to BlockScout [SDK-297] ([#636](https://github.com/zama-ai/sdk/issues/636)) ([6540368]())
- **examples:** use bare relayer host in proxy default ([#601](https://github.com/zama-ai/sdk/issues/601)) ([081bb9c]())
- **sdk:** bind confidentialTransferFrom input proof to the tx sender ([#611](https://github.com/zama-ai/sdk/issues/611)) ([d51c627]())
- **sdk:** guard ACL revert lookup against prototype-chain error names ([#624](https://github.com/zama-ai/sdk/issues/624)) ([f871a2c]()), closes [#130]() [#130]()

## [3.5.0-alpha.12](https://github.com/zama-ai/sdk/compare/v3.5.0-alpha.11...v3.5.0-alpha.12) (2026-08-25)

### Features

- add polygon support ([#638](https://github.com/zama-ai/sdk/issues/638)) ([f97f9f6]())

## [3.5.0-alpha.11](https://github.com/zama-ai/sdk/compare/v3.5.0-alpha.10...v3.5.0-alpha.11) (2026-08-25)

### Features

- revoked kms context recovery ([#633](https://github.com/zama-ai/sdk/issues/633)) ([8f1e9d1]())

## [3.5.0-alpha.10](https://github.com/zama-ai/sdk/compare/v3.5.0-alpha.9...v3.5.0-alpha.10) (2026-08-24)

### Features

- offline permit flow ([#634](https://github.com/zama-ai/sdk/issues/634)) ([bbfae74]())

## [3.5.0-alpha.9](https://github.com/zama-ai/sdk/compare/v3.5.0-alpha.8...v3.5.0-alpha.9) (2026-08-20)

### Bug Fixes

- **examples:** switch Sepolia/Hoodi explorer links to BlockScout [SDK-297] ([#636](https://github.com/zama-ai/sdk/issues/636)) ([6540368]())

## [3.5.0-alpha.8](https://github.com/zama-ai/sdk/compare/v3.5.0-alpha.7...v3.5.0-alpha.8) (2026-08-20)

### Bug Fixes

- **examples:** derive relayer proxy URL from window origin ([#635](https://github.com/zama-ai/sdk/issues/635)) ([e676154]())

## [3.5.0-alpha.7](https://github.com/zama-ai/sdk/compare/v3.5.0-alpha.6...v3.5.0-alpha.7) (2026-08-18)

### Features

- **credentials:** optional derivationSecret wrapping for at-rest private key protection [SDK-135] ([#547](https://github.com/zama-ai/sdk/issues/547)) ([65a60eb]())

## [3.5.0-alpha.6](https://github.com/zama-ai/sdk/compare/v3.5.0-alpha.5...v3.5.0-alpha.6) (2026-08-14)

### Bug Fixes

- **sdk:** guard ACL revert lookup against prototype-chain error names ([#624](https://github.com/zama-ai/sdk/issues/624)) ([f871a2c]()), closes [#130]() [#130]()

## [3.5.0-alpha.5](https://github.com/zama-ai/sdk/compare/v3.5.0-alpha.4...v3.5.0-alpha.5) (2026-08-14)

### Bug Fixes

- add browser compatibility lint ([#625](https://github.com/zama-ai/sdk/issues/625)) ([cb27545]())

## [3.5.0-alpha.4](https://github.com/zama-ai/sdk/compare/v3.5.0-alpha.3...v3.5.0-alpha.4) (2026-08-05)

### Bug Fixes

- **sdk:** bind confidentialTransferFrom input proof to the tx sender ([#611](https://github.com/zama-ai/sdk/issues/611)) ([d51c627]())

## [3.5.0-alpha.3](https://github.com/zama-ai/sdk/compare/v3.5.0-alpha.2...v3.5.0-alpha.3) (2026-08-05)

### Features

- **sdk:** offline signing `prepare` for out-of-process custody (SDK-75) ([#345](https://github.com/zama-ai/sdk/issues/345)) ([66b8b40]()), closes [#7]()

## [3.5.0-alpha.2](https://github.com/zama-ai/sdk/compare/v3.5.0-alpha.1...v3.5.0-alpha.2) (2026-07-31)

### Features

- **examples:** add example-polygon-amoy app ([#603](https://github.com/zama-ai/sdk/issues/603)) ([be7fbac]())

## [3.5.0-alpha.1](https://github.com/zama-ai/sdk/compare/v3.4.1-alpha.1...v3.5.0-alpha.1) (2026-07-31)

### Features

- **sdk:** add Polygon Amoy (80002) chain preset ([#602](https://github.com/zama-ai/sdk/issues/602)) ([bf6157b]())

## [3.4.1-alpha.1](https://github.com/zama-ai/sdk/compare/v3.4.0...v3.4.1-alpha.1) (2026-07-31)

### Bug Fixes

- **examples:** use bare relayer host in proxy default ([#601](https://github.com/zama-ai/sdk/issues/601)) ([081bb9c]())

## [3.4.0](https://github.com/zama-ai/sdk/compare/v3.3.0...v3.4.0) (2026-07-30)

### Features

- **credentials:** opt-in shared ML-KEM keypair scope for shared-tenant operators [SDK-142] ([#546](https://github.com/zama-ai/sdk/issues/546)) ([aee2db4]()), closes [#458]()
- **sdk:** add DelegationService.getStatus ([#572](https://github.com/zama-ai/sdk/issues/572)) ([2f91c58]())
- **sdk:** chunk decryption requests to respect the relayer's per-request bit budget ([#541](https://github.com/zama-ai/sdk/issues/541)) ([d1717a9]())
- **sdk:** expose wrap() + useWrap for two-signature shield ([#522](https://github.com/zama-ai/sdk/issues/522)) ([5bb88a9]())
- **sdk:** uniform retryability signal across decryption error causes [SDK-248] ([#536](https://github.com/zama-ai/sdk/issues/536)) ([d3b6ea9]())

### Bug Fixes

- **sdk:** correct Hoodi KMSVerifier preset address ([#540](https://github.com/zama-ai/sdk/issues/540)) ([18d2422]())
- **sdk:** normalize ethers readContract integers to match viem ([#580](https://github.com/zama-ai/sdk/issues/580)) ([b60b86e]()), closes [#576]() [#576]()
- **sdk:** unbundle unshield into request + finalize phases ([#530](https://github.com/zama-ai/sdk/issues/530)) ([b3b5835]())

### Code Refactoring

- **codemod:** rewrite renamed credentials config keys, flag silent drops [SDK-249] ([#544](https://github.com/zama-ai/sdk/issues/544)) ([c0c54ca]())
- **examples:** improve example apps — viem/wagmi, React 19 form actions, a11y ([#576](https://github.com/zama-ai/sdk/issues/576)) ([14d385b]())
- **sdk:** API surface audit — resolve all ae-forgotten-export leaks [SDK-209] ([#539](https://github.com/zama-ai/sdk/issues/539)) ([c01102c]()), closes [#406]() [#458]()
- **sdk:** extract duplicated decrypt-cache invalidation in Permits ([#573](https://github.com/zama-ai/sdk/issues/573)) ([33f44cd]())
- **sdk:** replace @zama-fhe/relayer-sdk with @fhevm/sdk ([#458](https://github.com/zama-ai/sdk/issues/458)) ([f9b79c9]())

### Build System

- **sdk:** bump @fhevm/sdk to 1.1.0-alpha.9 ([#566](https://github.com/zama-ai/sdk/issues/566)) ([66ca1ad]())

## [3.4.0-alpha.12](https://github.com/zama-ai/sdk/compare/v3.4.0-alpha.11...v3.4.0-alpha.12) (2026-07-29)

### Bug Fixes

- **sdk:** normalize ethers readContract integers to match viem ([#580](https://github.com/zama-ai/sdk/issues/580)) ([b60b86e]()), closes [#576]() [#576]()

## [3.4.0-alpha.11](https://github.com/zama-ai/sdk/compare/v3.4.0-alpha.10...v3.4.0-alpha.11) (2026-07-23)

### Code Refactoring

- **examples:** improve example apps — viem/wagmi, React 19 form actions, a11y ([#576](https://github.com/zama-ai/sdk/issues/576)) ([14d385b]())

## [3.4.0-alpha.10](https://github.com/zama-ai/sdk/compare/v3.4.0-alpha.9...v3.4.0-alpha.10) (2026-07-21)

### Code Refactoring

- **sdk:** API surface audit — resolve all ae-forgotten-export leaks [SDK-209] ([#539](https://github.com/zama-ai/sdk/issues/539)) ([c01102c]()), closes [#406]() [#458]()

## [3.4.0-alpha.9](https://github.com/zama-ai/sdk/compare/v3.4.0-alpha.8...v3.4.0-alpha.9) (2026-07-20)

### Features

- **sdk:** add DelegationService.getStatus ([#572](https://github.com/zama-ai/sdk/issues/572)) ([2f91c58]())

## [3.4.0-alpha.8](https://github.com/zama-ai/sdk/compare/v3.4.0-alpha.7...v3.4.0-alpha.8) (2026-07-20)

### Code Refactoring

- **sdk:** extract duplicated decrypt-cache invalidation in Permits ([#573](https://github.com/zama-ai/sdk/issues/573)) ([33f44cd]())

## [3.4.0-alpha.7](https://github.com/zama-ai/sdk/compare/v3.4.0-alpha.6...v3.4.0-alpha.7) (2026-07-20)

### Build System

- **sdk:** bump @fhevm/sdk to 1.1.0-alpha.9 ([#566](https://github.com/zama-ai/sdk/issues/566)) ([66ca1ad]())

## [3.4.0-alpha.6](https://github.com/zama-ai/sdk/compare/v3.4.0-alpha.5...v3.4.0-alpha.6) (2026-07-16)

### Code Refactoring

- **codemod:** rewrite renamed credentials config keys, flag silent drops [SDK-249] ([#544](https://github.com/zama-ai/sdk/issues/544)) ([c0c54ca]())

## [3.4.0-alpha.5](https://github.com/zama-ai/sdk/compare/v3.4.0-alpha.4...v3.4.0-alpha.5) (2026-07-16)

### Features

- **sdk:** expose wrap() + useWrap for two-signature shield ([#522](https://github.com/zama-ai/sdk/issues/522)) ([5bb88a9]())

## [3.4.0-alpha.4](https://github.com/zama-ai/sdk/compare/v3.4.0-alpha.3...v3.4.0-alpha.4) (2026-07-16)

### Features

- **credentials:** opt-in shared ML-KEM keypair scope for shared-tenant operators [SDK-142] ([#546](https://github.com/zama-ai/sdk/issues/546)) ([aee2db4]()), closes [#458]()

## [3.4.0-alpha.3](https://github.com/zama-ai/sdk/compare/v3.4.0-alpha.2...v3.4.0-alpha.3) (2026-07-16)

### Bug Fixes

- **sdk:** unbundle unshield into request + finalize phases ([#530](https://github.com/zama-ai/sdk/issues/530)) ([b3b5835]())

## [3.4.0-alpha.2](https://github.com/zama-ai/sdk/compare/v3.4.0-alpha.1...v3.4.0-alpha.2) (2026-07-15)

### Features

- **sdk:** uniform retryability signal across decryption error causes [SDK-248] ([#536](https://github.com/zama-ai/sdk/issues/536)) ([d3b6ea9]())

## [3.4.0-alpha.1](https://github.com/zama-ai/sdk/compare/v3.3.1-alpha.2...v3.4.0-alpha.1) (2026-07-15)

### Features

- **sdk:** chunk decryption requests to respect the relayer's per-request bit budget ([#541](https://github.com/zama-ai/sdk/issues/541)) ([d1717a9]())

## [3.3.1-alpha.2](https://github.com/zama-ai/sdk/compare/v3.3.1-alpha.1...v3.3.1-alpha.2) (2026-07-13)

### Code Refactoring

- **sdk:** replace @zama-fhe/relayer-sdk with @fhevm/sdk ([#458](https://github.com/zama-ai/sdk/issues/458)) ([f9b79c9]())

## [3.3.1-alpha.1](https://github.com/zama-ai/sdk/compare/v3.3.0...v3.3.1-alpha.1) (2026-07-09)

### Bug Fixes

- **sdk:** correct Hoodi KMSVerifier preset address ([#540](https://github.com/zama-ai/sdk/issues/540)) ([18d2422]())

## [3.3.0](https://github.com/zama-ai/sdk/compare/v3.2.0...v3.3.0) (2026-07-08)

### Features

- **examples:** demonstrate confidentialTransferAndCall vault deposit [SDK-244] ([#495](https://github.com/zama-ai/sdk/issues/495)) ([f2af503]())
- **sdk:** add confidentialTransferAndCall to Token methods [SDK-168] ([#423](https://github.com/zama-ai/sdk/issues/423)) ([7b2b916]())
- **sdk:** persist pending unshield state internally ([#497](https://github.com/zama-ai/sdk/issues/497)) ([3523b53]())
- **sdk:** typed decryption error causes — not-entitled, RPC rate-limit, relayer back-pressure [SDK-239][SDK-236] ([#489](https://github.com/zama-ai/sdk/issues/489)) ([09d244d]()), closes [#482]() [#492]() [#488]() [#482]() [#492]()

### Bug Fixes

- **sdk:** configurable + diagnosable Node worker timeouts with self-healing [SDK-237] ([#494](https://github.com/zama-ai/sdk/issues/494)) ([e572582]())
- **sdk:** resolve node worker without import.meta.resolve for SSR bundlers [SDK-235] ([#490](https://github.com/zama-ai/sdk/issues/490)) ([7ce975b]()), closes [#285]()

### Reverts

- pin conventional-changelog-conventionalcommits back to ^9.3.1 ([#514](https://github.com/zama-ai/sdk/issues/514)) ([c5db065]()), closes [#505]() [#495]()

### Code Refactoring

- **examples:** migrate off pending-unshield helpers [SDK-251] ([#531](https://github.com/zama-ai/sdk/issues/531)) ([848d61f]()), closes [#497]() [#497]() [#497]() [#497]()
- **sdk:** absorb the delegation-propagation window internally [SDK-241] ([#486](https://github.com/zama-ai/sdk/issues/486)) ([1bd102f]()), closes [#489]()
- **sdk:** single source of truth for WrappersRegistry config [SDK-127] ([#517](https://github.com/zama-ai/sdk/issues/517)) ([e7feeb0]())
- **sdk:** type matchZamaError handlers by matched error subclass [SDK-231] ([#488](https://github.com/zama-ai/sdk/issues/488)) ([9c98fbc]())

### Build System

- integrate Turborepo for cached build/typecheck/api-report/size ([#523](https://github.com/zama-ai/sdk/issues/523)) ([fb5c6b7]())

## [3.3.0-alpha.11](https://github.com/zama-ai/sdk/compare/v3.3.0-alpha.10...v3.3.0-alpha.11) (2026-07-07)

### Build System

- integrate Turborepo for cached build/typecheck/api-report/size ([#523](https://github.com/zama-ai/sdk/issues/523)) ([fb5c6b7]())

## [3.3.0-alpha.10](https://github.com/zama-ai/sdk/compare/v3.3.0-alpha.9...v3.3.0-alpha.10) (2026-07-07)

### Code Refactoring

- **examples:** migrate off pending-unshield helpers [SDK-251] ([#531](https://github.com/zama-ai/sdk/issues/531)) ([848d61f]()), closes [#497]() [#497]() [#497]() [#497]()

## [3.3.0-alpha.9](https://github.com/zama-ai/sdk/compare/v3.3.0-alpha.8...v3.3.0-alpha.9) (2026-07-06)

### Features

- **sdk:** persist pending unshield state internally ([#497](https://github.com/zama-ai/sdk/issues/497)) ([3523b53]())

## [3.3.0-alpha.8](https://github.com/zama-ai/sdk/compare/v3.3.0-alpha.7...v3.3.0-alpha.8) (2026-07-03)

### Code Refactoring

- **sdk:** absorb the delegation-propagation window internally [SDK-241] ([#486](https://github.com/zama-ai/sdk/issues/486)) ([1bd102f]()), closes [#489]()

## [3.3.0-alpha.7](https://github.com/zama-ai/sdk/compare/v3.3.0-alpha.6...v3.3.0-alpha.7) (2026-07-02)

### Code Refactoring

- **sdk:** single source of truth for WrappersRegistry config [SDK-127] ([#517](https://github.com/zama-ai/sdk/issues/517)) ([e7feeb0]())

## [3.3.0-alpha.6](https://github.com/zama-ai/sdk/compare/v3.3.0-alpha.5...v3.3.0-alpha.6) (2026-07-02)

### Bug Fixes

- **sdk:** configurable + diagnosable Node worker timeouts with self-healing [SDK-237] ([#494](https://github.com/zama-ai/sdk/issues/494)) ([e572582]())

## [3.3.0-alpha.5](https://github.com/zama-ai/sdk/compare/v3.3.0-alpha.4...v3.3.0-alpha.5) (2026-07-01)

### Features

- **sdk:** typed decryption error causes — not-entitled, RPC rate-limit, relayer back-pressure [SDK-239][SDK-236] ([#489](https://github.com/zama-ai/sdk/issues/489)) ([09d244d]()), closes [#482]() [#492]() [#488]() [#482]() [#492]()

## [3.3.0-alpha.4](https://github.com/zama-ai/sdk/compare/v3.3.0-alpha.3...v3.3.0-alpha.4) (2026-07-01)

### Features

- **examples:** demonstrate confidentialTransferAndCall vault deposit [SDK-244] ([#495](https://github.com/zama-ai/sdk/issues/495)) ([f2af503]())

### Reverts

- pin conventional-changelog-conventionalcommits back to ^9.3.1 ([#514](https://github.com/zama-ai/sdk/issues/514)) ([c5db065]()), closes [#505]() [#495]()

## [3.3.0-alpha.3](https://github.com/zama-ai/sdk/compare/v3.3.0-alpha.2...v3.3.0-alpha.3) (2026-06-29)

### Code Refactoring

- **sdk:** type matchZamaError handlers by matched error subclass [SDK-231] ([#488](https://github.com/zama-ai/sdk/issues/488)) ([9c98fbc]())

## [3.3.0-alpha.2](https://github.com/zama-ai/sdk/compare/v3.3.0-alpha.1...v3.3.0-alpha.2) (2026-06-26)

### Bug Fixes

- **sdk:** resolve node worker without import.meta.resolve for SSR bundlers [SDK-235] ([#490](https://github.com/zama-ai/sdk/issues/490)) ([7ce975b]()), closes [#285]()

## [3.3.0-alpha.1](https://github.com/zama-ai/sdk/compare/v3.2.0...v3.3.0-alpha.1) (2026-06-25)

### Features

- **sdk:** add confidentialTransferAndCall to Token methods [SDK-168] ([#423](https://github.com/zama-ai/sdk/issues/423)) ([7b2b916]())

## [3.2.0](https://github.com/zama-ai/sdk/compare/v3.1.0...v3.2.0) (2026-06-24)

### Features

- **codemod:** SDK upgrade codemods (Codemod-OSS / JSSG) for 3.1.0 ([#447](https://github.com/zama-ai/sdk/issues/447)) ([2d51aad]())
- **sdk:** configurable, silent-by-default logging via LoggerService [SDK-232] ([#453](https://github.com/zama-ai/sdk/issues/453)) ([8ce6eed]()), closes [#449]()

### Bug Fixes

- **sdk:** decode 3-field Wrap event, not legacy 2-field Wrapped [SDK-240] ([#481](https://github.com/zama-ai/sdk/issues/481)) ([239015e]())
- **sdk:** stop workers logging console.error on handled failures [SDK-230] ([#449](https://github.com/zama-ai/sdk/issues/449)) ([08e80b7]())

### Code Refactoring

- **examples:** upgrade example apps to @zama-fhe/sdk 3.1.0 ([#451](https://github.com/zama-ai/sdk/issues/451)) ([f9d233f]()), closes [#447]()
- **examples:** upgrade example-hoodi to @zama-fhe/sdk 3.1.0 ([#475](https://github.com/zama-ai/sdk/issues/475)) ([a74666d]())
- **examples:** upgrade node-ethers & node-viem to @zama-fhe/sdk 3.1.0 ([#456](https://github.com/zama-ai/sdk/issues/456)) ([4cb6bc2]()), closes [#451]() [#447]()

## [3.2.0-alpha.3](https://github.com/zama-ai/sdk/compare/v3.2.0-alpha.2...v3.2.0-alpha.3) (2026-06-24)

### Bug Fixes

- **sdk:** decode 3-field Wrap event, not legacy 2-field Wrapped [SDK-240] ([#481](https://github.com/zama-ai/sdk/issues/481)) ([239015e]())

## [3.2.0-alpha.2](https://github.com/zama-ai/sdk/compare/v3.2.0-alpha.1...v3.2.0-alpha.2) (2026-06-24)

### Features

- **codemod:** SDK upgrade codemods (Codemod-OSS / JSSG) for 3.1.0 ([#447](https://github.com/zama-ai/sdk/issues/447)) ([2d51aad]())

## [3.2.0-alpha.1](https://github.com/zama-ai/sdk/compare/v3.1.1-alpha.4...v3.2.0-alpha.1) (2026-06-23)

### Features

- **sdk:** configurable, silent-by-default logging via LoggerService [SDK-232] ([#453](https://github.com/zama-ai/sdk/issues/453)) ([8ce6eed]()), closes [#449]()

## [3.1.1-alpha.4](https://github.com/zama-ai/sdk/compare/v3.1.1-alpha.3...v3.1.1-alpha.4) (2026-06-23)

### Code Refactoring

- **examples:** upgrade example-hoodi to @zama-fhe/sdk 3.1.0 ([#475](https://github.com/zama-ai/sdk/issues/475)) ([a74666d]())

## [3.1.1-alpha.3](https://github.com/zama-ai/sdk/compare/v3.1.1-alpha.2...v3.1.1-alpha.3) (2026-06-23)

### Code Refactoring

- **examples:** upgrade node-ethers & node-viem to @zama-fhe/sdk 3.1.0 ([#456](https://github.com/zama-ai/sdk/issues/456)) ([4cb6bc2]()), closes [#451]() [#447]()

## [3.1.1-alpha.2](https://github.com/zama-ai/sdk/compare/v3.1.1-alpha.1...v3.1.1-alpha.2) (2026-06-23)

### Code Refactoring

- **examples:** upgrade example apps to @zama-fhe/sdk 3.1.0 ([#451](https://github.com/zama-ai/sdk/issues/451)) ([f9d233f]()), closes [#447]()

## [3.1.1-alpha.1](https://github.com/zama-ai/sdk/compare/v3.1.0...v3.1.1-alpha.1) (2026-06-22)

### Bug Fixes

- **sdk:** stop workers logging console.error on handled failures [SDK-230] ([#449](https://github.com/zama-ai/sdk/issues/449)) ([08e80b7]())

## [3.1.0](https://github.com/zama-ai/sdk/compare/v3.0.1...v3.1.0) (2026-06-22)

### ⚠ BREAKING CHANGES

- **sdk:** buildRelayer removed from public API.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* chore(sdk): update API reports after wagmi-inspired config improvements

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* fix(sdk): update CompositeRelayer tests for lazy init API

Tests now construct CompositeRelayer with config map instead of promise
map, using temporary transport handlers to provide mock relayers.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* refactor(sdk): self-register node transport handler in node() factory

Move the transport handler registration from a top-level side-effect
into the node() factory itself (lazy, runs once on first call).
No separate `import "@zama-fhe/sdk/node"` needed — just calling
node() in the transports map handles everything.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* refactor(sdk): use static import for RelayerNode in node transport

Replace dynamic import("../relayer/relayer-node") with a direct static
import. The /node entry point is Node-only so there's no risk of pulling
node:worker_threads into browser bundles.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* refactor(sdk): self-register web and cleartext transport handlers in factories

Move handler registrations from relayers.ts into the web() and cleartext()
factories with static imports. Each factory self-registers on first call.
relayers.ts now only provides the registry infrastructure.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* refactor(sdk): replace relayer registry with createRelayer on transport configs

Each transport factory (web, node, cleartext) now attaches a createRelayer
function directly to the config object. CompositeRelayer calls it on first
use — no registry, no handler lookup, no async.

- Delete config/relayers.ts (registry infrastructure)
- Remove relayersMap/registerRelayer from all files
- Simplify CompositeRelayer — sync createRelayer, no pending map
- Move node() exclusively to @zama-fhe/sdk/node
- Update all tests

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* fix(sdk): address PR review findings

- Wrap createRelayer in try-catch with chain context in CompositeRelayer
- Document sync invariant on createRelayer (prevents duplicate relayers)
- Remove dead types from config/types.ts (old union types, CustomSigner)
- Deduplicate AtLeastOneChain — single definition in chains/types.ts
- Add never guards to ZamaConfigEthers for mutual exclusion enforcement

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* refactor(sdk): rename createZamaConfig to createConfig

The package path already namespaces it — no need for the Zama prefix.

- Rename in all entry points: /viem, /ethers, react-sdk/wagmi
- Update test apps to alias as createZamaConfig where wagmi clash exists
- Update test assertions and describe blocks
- Fix JSDoc reference in ZamaConfig type
- Minor formatting from linter (transports.ts union, assertCondition)

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* fix(sdk): update tests for relayer→options field rename on transport configs

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* refactor(sdk): rename relayer param to options on transport factories

Rename the relayer-pool options parameter from `relayer` to `options`
on web(), node(), and their transport config interfaces.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* fix(sdk): update stale JSDoc refs and regenerate API reports

- Fix JSDoc references to old `relayer` field name in transports.ts
- Fix JSDoc and error message referencing createZamaConfig in provider.tsx
- Regenerate all API report files (etc/*.api.md)

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* docs(sdk): update gitbook docs for createConfig API and entry-point imports

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* chore: remove superseded design specs and implementation plans

These docs were written during brainstorming and are now fully
implemented — the code is the source of truth.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* fix(sdk): propagate transport registryAddress to chains and check delegation before cache

- Merge registryAddress from transport chain overrides into FheChain definitions
  in buildZamaConfig so the WrappersRegistry resolves correctly for local chains
- Simplify resolveChainTransports by deriving chainIds from chains directly
- Move delegation check before cache lookup in decryptBalanceAs so revoked
  delegations are caught even when a stale cached value exists
- Update example-hoodi to use the new createConfig API

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* chore(sdk): update API report for resolveChainTransports signature change

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* revert(example-hoodi): restore prerelease version to fix e2e CI

The example uses published SDK versions (2.2.0-alpha.4) which don't have
the new createConfig/chains APIs yet, causing e2e failures. Also add
Turbopack resolveAlias to test-nextjs to avoid rolldown ?iife imports.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* fix(sdk): update resolve tests for 2-arg resolveChainTransports signature

The chainIds parameter was removed from resolveChainTransports but the
tests still passed a third argument. Update all call sites and error
message expectations to match the current implementation.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

* fix(sdk): address PR review findings across config, relayer, and examples

- Sweep createZamaConfig→createConfig in all examples, READMEs, and docs
- Fix examples to use flat config props (no more viem:{}/ethers:{} wrappers)
- Fix react-sdk test-fixtures.tsx broken import from non-existent "./config"
- Make anvil a strict alias for hardhat + runtime duplicate chain id detection
- The following exports are removed:
- @zama-fhe/sdk: parseActivityFeed, applyDecryptedValues, activity types
  (ActivityItem, ActivityDirection, ActivityAmount, ActivityType),
  activityFeedQueryOptions, queryKeys.activityFeed
- @zama-fhe/react-sdk: useActivityFeed

* fmt

### Features

- **credentials:** widen permits on overlap (SDK-136) ([#372](https://github.com/zama-ai/sdk/issues/372)) ([0ede286]())
- **docs:** add LLM-ready SDK docs corpus ([#248](https://github.com/zama-ai/sdk/issues/248)) ([964bd5d]())
- **examples:** add example-bnb — cleartext SDK demo on BSC Testnet [chain 97] ([#405](https://github.com/zama-ai/sdk/issues/405)) ([8af927b]())
- **examples:** example-ingen — T-Rex InGen cleartext demo [SDK-184] ([#375](https://github.com/zama-ai/sdk/issues/375)) ([5aaf973]())
- introduce concrete signer / provider split ([#268](https://github.com/zama-ai/sdk/issues/268)) ([ae45dfd]())
- optional signer [SDK-109] ([#283](https://github.com/zama-ai/sdk/issues/283)) ([0b900e8]())
- remove auto-signer resolving in hooks ([#281](https://github.com/zama-ai/sdk/issues/281)) ([6c74d9c]())
- **sdk-61:** replace WrappersRegistry with protocol ConfidentialTokenWrappersRegistry contracts ([#229](https://github.com/zama-ai/sdk/issues/229)) ([dd4364d]())
- **SDK-69:** support both old and new wrapper interfaceIds during transition ([#235](https://github.com/zama-ai/sdk/issues/235)) ([93c7d8a]())
- **sdk:** add handles and result fields to decrypt events [SDK-85] ([85dd3dc]())
- **sdk:** add inferred total supply contract builder ([#243](https://github.com/zama-ai/sdk/issues/243)) ([f63355f]())
- **sdk:** add SDK-level delegation primitives [SDK-95] ([#307](https://github.com/zama-ai/sdk/issues/307)) ([08ac396]())
- **sdk:** add sdk.delegatedUserDecrypt() top-level entrypoint [SDK-125] ([#301](https://github.com/zama-ai/sdk/issues/301)) ([359ec05]())
- **sdk:** add sdk.encrypt() top-level entrypoint [SDK-124] ([#287](https://github.com/zama-ai/sdk/issues/287)) ([72301f1]())
- **sdk:** add sdk.publicDecrypt() as the primitive for public decryptions ([#250](https://github.com/zama-ai/sdk/issues/250)) ([fca0c80]())
- **sdk:** detect ERC-1363 support and route Token.shield() accordingly [SDK-145] ([#320](https://github.com/zama-ai/sdk/issues/320)) ([36f6923]()), closes [#shieldViaTransferAndCall]() [#shieldViaApproveAndWrap]() [#resolveShieldingPath]() [#erc1363Supported]() [#resolveShieldingPath]() [#shieldViaTransferAndCall]()
- **sdk:** require explicit owner on token reads ([#282](https://github.com/zama-ai/sdk/issues/282)) ([82e6487]())
- **sdk:** support upgraded unwrap events ([#239](https://github.com/zama-ai/sdk/issues/239)) ([4f4116a]()), closes [#249]()
- **sdk:** update code to sdk latest version ([#291](https://github.com/zama-ai/sdk/issues/291)) ([2b5908a]())

### Bug Fixes

- align example apps with scoped isAllowed checks ([#233](https://github.com/zama-ai/sdk/issues/233)) ([4f50086]())
- align ManifestShape with actual /keyurl endpoint response ([2cde790]())
- centralize ZERO_HANDLE, use isZeroHandle checks ([#251](https://github.com/zama-ai/sdk/issues/251)) ([ffd5e3d]())
- **chains:** add ingenTestnet + bscTestnet presets ([#442](https://github.com/zama-ai/sdk/issues/442)) ([5bdd545]())
- **docs:** favour prerelease content; adopt Yuxi uncollapsed SUMMARY format ([71e9bd0]())
- **examples:** add Turnkey × Zama confidential tokens example [SDK-76] ([#302](https://github.com/zama-ai/sdk/issues/302)) ([c5a074d]())
- **react-sdk:** accept enabled option and empty contract list in useHasPermit ([#391](https://github.com/zama-ai/sdk/issues/391)) ([a35386b]())
- **sdk:** address PR review comments on userDecrypt [SDK-85] ([7c36283]())
- **sdk:** choose total supply method via ERC-165 ([#270](https://github.com/zama-ai/sdk/issues/270)) ([7fb55c4]())
- **sdk:** correct legacy wrapper interface ID ([#271](https://github.com/zama-ai/sdk/issues/271)) ([f347198]())
- **sdk:** invalidate confidentialBalanceOf and batched readContracts balance reads [SDK-201] ([#395](https://github.com/zama-ai/sdk/issues/395)) ([77c5d20]())
- **sdk:** run delegation check before cache lookup in decryptBalanceAs ([#278](https://github.com/zama-ai/sdk/issues/278)) ([ce6b85e]())
- **sdk:** use x-api-key for the Zama-hosted relayer; keep & document all three auth methods [SDK-210] ([#412](https://github.com/zama-ai/sdk/issues/412)) ([825a705]())
- SSR warmup + wrong-chain keypair warmup ([#378](https://github.com/zama-ai/sdk/issues/378)) ([2f47124]())
- **token:** await approval receipt before wrap in [#ensure](https://github.com/zama-ai/sdk/issues/ensure)Allowance ([#286](https://github.com/zama-ai/sdk/issues/286)) ([4b744c1]()), closes [#ensureAllowance]() [#ensureAllowance]() [#ensureAllowance]()
- **wrappers:** sync wrapper ABI with protocol-apps wrapper (unwrapRequestId shape) [SDK-213] ([#418](https://github.com/zama-ai/sdk/issues/418)) ([f455685]())

### Code Refactoring

- **contracts:** remove orphan IWrapperReceiver.sol [SDK-214] ([#420](https://github.com/zama-ai/sdk/issues/420)) ([3ba19e2]())
- **credentials:** replace credentials model with keypair vault + permission store [SDK-134] ([#303](https://github.com/zama-ai/sdk/issues/303)) ([f624d24]())
- factorize tx submission ([#353](https://github.com/zama-ai/sdk/issues/353)) ([ce4c0fc]())
- fan-out decryption/delegation/caches into services [SDK-161] ([#331](https://github.com/zama-ai/sdk/issues/331)) ([18a493d]())
- **react-sdk/tests:** convert cache-state helpers to custom matchers ([1891493]())
- **react-sdk/tests:** fold mutation-test-helpers and test-helpers into fixtures ([95fb032]())
- **react-sdk:** remove ZamaWagmiProvider [SDK-130] ([#296](https://github.com/zama-ai/sdk/issues/296)) ([2fb1e62]())
- reduce react-sdk api surface ([#260](https://github.com/zama-ai/sdk/issues/260)) ([b17634f]())
- remove activity feed from SDK and react-sdk ([#258](https://github.com/zama-ai/sdk/issues/258)) ([5784dba]())
- rename `account` to `accountAddress` for consistency ([b9e255b]())
- rename `owner` to `balanceHolder` in delegated decryption APIs ([3af6c89]())
- **sdk-115:** align token operator naming with ERC-7984 ([#304](https://github.com/zama-ai/sdk/issues/304)) ([a49377e]())
- **sdk-72:** remove old interfaceId, event decoders, and deprecated exports ([#366](https://github.com/zama-ai/sdk/issues/366)) ([097ea14]()), closes [#0]()
- **sdk/tests:** rename cache fixture to cachingService ([e432e65]())
- **sdk:** add zero-handle filter, events, and error wrapping to userDecrypt [SDK-85] ([1b01396]()), closes [#234]()
- **sdk:** align decrypt wording with the Zama glossary [SDK-205] ([#386](https://github.com/zama-ai/sdk/issues/386)) ([52fc176]())
- **sdk:** align key/keypair naming with the FHEVM glossary [SDK-204] ([#413](https://github.com/zama-ai/sdk/issues/413)) ([3bf3bf1]())
- **sdk:** carve ZamaSDK into domain namespaces [SDK-169] ([#354](https://github.com/zama-ai/sdk/issues/354)) ([2242053]()), closes [#353]()
- **sdk:** dedupe types against @zama-fhe/relayer-sdk ([#259](https://github.com/zama-ai/sdk/issues/259)) ([8e1656d]())
- **sdk:** drop FinalizeUnwrapParams.burnAmount legacy alias [SDK-219] ([#444](https://github.com/zama-ai/sdk/issues/444)) ([e6bffcb]()), closes [#418]()
- **sdk:** drop unused FHE primitive hooks and query options ([ad592dc]())
- **sdk:** drop useCreateEIP712 / useCreateDelegatedUserDecryptEIP712 ([3549d5b]())
- **sdk:** extract EncryptionService from ZamaSDK ([#333](https://github.com/zama-ai/sdk/issues/333)) ([9e19fd3]())
- **sdk:** extract LifecycleService from ZamaSDK ([#337](https://github.com/zama-ai/sdk/issues/337)) ([9bda802]())
- **sdk:** migrate from zod to zod/mini ([#346](https://github.com/zama-ai/sdk/issues/346)) ([b566e8f]())
- **sdk:** migrate Token/ReadonlyToken to sdk.userDecrypt ([#242](https://github.com/zama-ai/sdk/issues/242)) ([0803653]())
- **sdk:** move concurrency util from token/ to utils/ [SDK-85] ([49e4de6]())
- **sdk:** move web() transport to @zama-fhe/sdk/web entry point ([#294](https://github.com/zama-ai/sdk/issues/294)) ([158ffdc]())
- **sdk:** multichain relayer architecture with shared worker runtime ([#285](https://github.com/zama-ai/sdk/issues/285)) ([532f46c]()), closes [#createRelayer]() [ensureWorker/#ensurePool]()
- **sdk:** read cache-identity params from context.queryKey ([#257](https://github.com/zama-ai/sdk/issues/257)) ([446668b]())
- **sdk:** rename remaining public *Handle fields to glossary terms [SDK-203] ([#415](https://github.com/zama-ai/sdk/issues/415)) ([b8c7779]()), closes [#386]()
- **sdk:** replace signer lifecycle callbacks with identity-change events ([#284](https://github.com/zama-ai/sdk/issues/284)) ([dca35de]())
- **sdk:** return encrypt handles and proof as contract-ready hex [SDK-200] ([#394](https://github.com/zama-ai/sdk/issues/394)) ([bfd3565]())
- **sdk:** use createSDK fixture in zama-sdk tests ([#288](https://github.com/zama-ai/sdk/issues/288)) ([6b33345]())
- split Token into Token + WrappedToken hierarchy [SDK-96] ([#323](https://github.com/zama-ai/sdk/issues/323)) ([1683d9e]())
- **tests:** collapse fixture builder chain into one .extend with spread ([653d52c]())
- **tests:** consume test-fixtures via .extend(), drop raw exports ([07b2514]())
- **tests:** drop TestAPI<...> annotations on test in fixture indexes ([4da02cb]())
- **tests:** expose mockQueryContext as a fixture ([6f7f788]())
- **tests:** rename SdkTestFixtures to SDKTestFixtures and expose for react-sdk ([c47ac65]())
- **tests:** split test-fixtures into folders with chained .extend() builder ([eb23086]())
- use `account` instead of `balanceHolder` to match on-chain naming ([72884dc]())
- use wagmi compat layer for connection APIs in WagmiSigner ([b795d40]())

### Build System

- **api-report:** keep committed API reports semantic-only ([#406](https://github.com/zama-ai/sdk/issues/406)) ([19f2b8b]()), closes [#401]() [#401]()
- **deps:** bump @zama-fhe/relayer-sdk 0.4.2 → 0.4.3, update dependencies [SDK-159] ([#376](https://github.com/zama-ai/sdk/issues/376)) ([4d2744c]())
- show refactor/build commits in release notes ([#373](https://github.com/zama-ai/sdk/issues/373)) ([4741260]())

## [3.1.0-alpha.15](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.14...v3.1.0-alpha.15) (2026-06-18)

### Code Refactoring

- **sdk:** align key/keypair naming with the FHEVM glossary [SDK-204] ([#413](https://github.com/zama-ai/sdk/issues/413)) ([3bf3bf1]())

## [3.1.0-alpha.14](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.13...v3.1.0-alpha.14) (2026-06-18)

### Bug Fixes

- **sdk:** use x-api-key for the Zama-hosted relayer; keep & document all three auth methods [SDK-210] ([#412](https://github.com/zama-ai/sdk/issues/412)) ([825a705]())

## [3.1.0-alpha.13](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.12...v3.1.0-alpha.13) (2026-06-18)

### Code Refactoring

- **sdk:** drop FinalizeUnwrapParams.burnAmount legacy alias [SDK-219] ([#444](https://github.com/zama-ai/sdk/issues/444)) ([e6bffcb]()), closes [#418]()

## [3.1.0-alpha.12](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.11...v3.1.0-alpha.12) (2026-06-18)

### Bug Fixes

- **wrappers:** sync wrapper ABI with protocol-apps wrapper (unwrapRequestId shape) [SDK-213] ([#418](https://github.com/zama-ai/sdk/issues/418)) ([f455685]())

## [3.1.0-alpha.11](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.10...v3.1.0-alpha.11) (2026-06-17)

### Bug Fixes

- **chains:** add ingenTestnet + bscTestnet presets ([#442](https://github.com/zama-ai/sdk/issues/442)) ([5bdd545]())

## [3.1.0-alpha.10](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.9...v3.1.0-alpha.10) (2026-06-16)

### Code Refactoring

- **contracts:** remove orphan IWrapperReceiver.sol [SDK-214] ([#420](https://github.com/zama-ai/sdk/issues/420)) ([3ba19e2]())

## [3.1.0-alpha.9](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.8...v3.1.0-alpha.9) (2026-06-16)

### Code Refactoring

- **sdk:** rename remaining public *Handle fields to glossary terms [SDK-203] ([#415](https://github.com/zama-ai/sdk/issues/415)) ([b8c7779]()), closes [#386]()

## [3.1.0-alpha.8](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.7...v3.1.0-alpha.8) (2026-06-15)

### Features

- **examples:** add example-bnb — cleartext SDK demo on BSC Testnet [chain 97] ([#405](https://github.com/zama-ai/sdk/issues/405)) ([8af927b]())

## [3.1.0-alpha.7](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.6...v3.1.0-alpha.7) (2026-06-15)

### Code Refactoring

- **sdk:** align decrypt wording with the Zama glossary [SDK-205] ([#386](https://github.com/zama-ai/sdk/issues/386)) ([52fc176]())

## [3.1.0-alpha.6](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.5...v3.1.0-alpha.6) (2026-06-15)

### Build System

- **api-report:** keep committed API reports semantic-only ([#406](https://github.com/zama-ai/sdk/issues/406)) ([19f2b8b]()), closes [#401]() [#401]()

## [3.1.0-alpha.5](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.4...v3.1.0-alpha.5) (2026-06-05)

### Bug Fixes

- **sdk:** invalidate confidentialBalanceOf and batched readContracts balance reads [SDK-201] ([#395](https://github.com/zama-ai/sdk/issues/395)) ([77c5d20]())

## [3.1.0-alpha.4](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.3...v3.1.0-alpha.4) (2026-06-04)

### Code Refactoring

- **sdk:** return encrypt handles and proof as contract-ready hex [SDK-200] ([#394](https://github.com/zama-ai/sdk/issues/394)) ([bfd3565]())

## [3.1.0-alpha.3](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.2...v3.1.0-alpha.3) (2026-06-04)

### Bug Fixes

- **react-sdk:** accept enabled option and empty contract list in useHasPermit ([#391](https://github.com/zama-ai/sdk/issues/391)) ([a35386b]())

## [3.1.0-alpha.2](https://github.com/zama-ai/sdk/compare/v3.1.0-alpha.1...v3.1.0-alpha.2) (2026-06-03)

### Build System

- show refactor/build commits in release notes ([#373](https://github.com/zama-ai/sdk/issues/373)) ([4741260]())

## [3.1.0-alpha.1](https://github.com/zama-ai/sdk/compare/v3.0.1...v3.1.0-alpha.1) (2026-06-02)

### ⚠ BREAKING CHANGES

- **sdk:** buildRelayer removed from public API.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- chore(sdk): update API reports after wagmi-inspired config improvements

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): update CompositeRelayer tests for lazy init API

Tests now construct CompositeRelayer with config map instead of promise
map, using temporary transport handlers to provide mock relayers.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk): self-register node transport handler in node() factory

Move the transport handler registration from a top-level side-effect
into the node() factory itself (lazy, runs once on first call).
No separate `import "@zama-fhe/sdk/node"` needed — just calling
node() in the transports map handles everything.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk): use static import for RelayerNode in node transport

Replace dynamic import("../relayer/relayer-node") with a direct static
import. The /node entry point is Node-only so there's no risk of pulling
node:worker_threads into browser bundles.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk): self-register web and cleartext transport handlers in factories

Move handler registrations from relayers.ts into the web() and cleartext()
factories with static imports. Each factory self-registers on first call.
relayers.ts now only provides the registry infrastructure.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk): replace relayer registry with createRelayer on transport configs

Each transport factory (web, node, cleartext) now attaches a createRelayer
function directly to the config object. CompositeRelayer calls it on first
use — no registry, no handler lookup, no async.

- Delete config/relayers.ts (registry infrastructure)
- Remove relayersMap/registerRelayer from all files
- Simplify CompositeRelayer — sync createRelayer, no pending map
- Move node() exclusively to @zama-fhe/sdk/node
- Update all tests

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): address PR review findings

* Wrap createRelayer in try-catch with chain context in CompositeRelayer
* Document sync invariant on createRelayer (prevents duplicate relayers)
* Remove dead types from config/types.ts (old union types, CustomSigner)
* Deduplicate AtLeastOneChain — single definition in chains/types.ts
* Add never guards to ZamaConfigEthers for mutual exclusion enforcement

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk): rename createZamaConfig to createConfig

The package path already namespaces it — no need for the Zama prefix.

- Rename in all entry points: /viem, /ethers, react-sdk/wagmi
- Update test apps to alias as createZamaConfig where wagmi clash exists
- Update test assertions and describe blocks
- Fix JSDoc reference in ZamaConfig type
- Minor formatting from linter (transports.ts union, assertCondition)

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): update tests for relayer→options field rename on transport configs

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk): rename relayer param to options on transport factories

Rename the relayer-pool options parameter from `relayer` to `options`
on web(), node(), and their transport config interfaces.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): update stale JSDoc refs and regenerate API reports

* Fix JSDoc references to old `relayer` field name in transports.ts
* Fix JSDoc and error message referencing createZamaConfig in provider.tsx
* Regenerate all API report files (etc/\*.api.md)

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- docs(sdk): update gitbook docs for createConfig API and entry-point imports

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- chore: remove superseded design specs and implementation plans

These docs were written during brainstorming and are now fully
implemented — the code is the source of truth.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): propagate transport registryAddress to chains and check delegation before cache

* Merge registryAddress from transport chain overrides into FheChain definitions
  in buildZamaConfig so the WrappersRegistry resolves correctly for local chains
* Simplify resolveChainTransports by deriving chainIds from chains directly
* Move delegation check before cache lookup in decryptBalanceAs so revoked
  delegations are caught even when a stale cached value exists
* Update example-hoodi to use the new createConfig API

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- chore(sdk): update API report for resolveChainTransports signature change

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- revert(example-hoodi): restore prerelease version to fix e2e CI

The example uses published SDK versions (2.2.0-alpha.4) which don't have
the new createConfig/chains APIs yet, causing e2e failures. Also add
Turbopack resolveAlias to test-nextjs to avoid rolldown ?iife imports.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): update resolve tests for 2-arg resolveChainTransports signature

The chainIds parameter was removed from resolveChainTransports but the
tests still passed a third argument. Update all call sites and error
message expectations to match the current implementation.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): address PR review findings across config, relayer, and examples

* Sweep createZamaConfig→createConfig in all examples, READMEs, and docs
* Fix examples to use flat config props (no more viem:{}/ethers:{} wrappers)
* Fix react-sdk test-fixtures.tsx broken import from non-existent "./config"
* Make anvil a strict alias for hardhat + runtime duplicate chain id detection
* The following exports are removed:
* @zama-fhe/sdk: parseActivityFeed, applyDecryptedValues, activity types
  (ActivityItem, ActivityDirection, ActivityAmount, ActivityType),
  activityFeedQueryOptions, queryKeys.activityFeed
* @zama-fhe/react-sdk: useActivityFeed

- fmt

### Features

- **credentials:** widen permits on overlap (SDK-136) ([#372](https://github.com/zama-ai/sdk/issues/372)) ([0ede286]())
- **docs:** add LLM-ready SDK docs corpus ([#248](https://github.com/zama-ai/sdk/issues/248)) ([964bd5d]())
- **examples:** example-ingen — T-Rex InGen cleartext demo [SDK-184] ([#375](https://github.com/zama-ai/sdk/issues/375)) ([5aaf973]())
- introduce concrete signer / provider split ([#268](https://github.com/zama-ai/sdk/issues/268)) ([ae45dfd]())
- optional signer [SDK-109] ([#283](https://github.com/zama-ai/sdk/issues/283)) ([0b900e8]())
- remove auto-signer resolving in hooks ([#281](https://github.com/zama-ai/sdk/issues/281)) ([6c74d9c]())
- **sdk-61:** replace WrappersRegistry with protocol ConfidentialTokenWrappersRegistry contracts ([#229](https://github.com/zama-ai/sdk/issues/229)) ([dd4364d]())
- **SDK-69:** support both old and new wrapper interfaceIds during transition ([#235](https://github.com/zama-ai/sdk/issues/235)) ([93c7d8a]())
- **sdk:** add handles and result fields to decrypt events [SDK-85] ([85dd3dc]())
- **sdk:** add inferred total supply contract builder ([#243](https://github.com/zama-ai/sdk/issues/243)) ([f63355f]())
- **sdk:** add SDK-level delegation primitives [SDK-95] ([#307](https://github.com/zama-ai/sdk/issues/307)) ([08ac396]())
- **sdk:** add sdk.delegatedUserDecrypt() top-level entrypoint [SDK-125] ([#301](https://github.com/zama-ai/sdk/issues/301)) ([359ec05]())
- **sdk:** add sdk.encrypt() top-level entrypoint [SDK-124] ([#287](https://github.com/zama-ai/sdk/issues/287)) ([72301f1]())
- **sdk:** add sdk.publicDecrypt() as the primitive for public decryptions ([#250](https://github.com/zama-ai/sdk/issues/250)) ([fca0c80]())
- **sdk:** detect ERC-1363 support and route Token.shield() accordingly [SDK-145] ([#320](https://github.com/zama-ai/sdk/issues/320)) ([36f6923]()), closes [#shieldViaTransferAndCall]() [#shieldViaApproveAndWrap]() [#resolveShieldingPath]() [#erc1363Supported]() [#resolveShieldingPath]() [#shieldViaTransferAndCall]()
- **sdk:** require explicit owner on token reads ([#282](https://github.com/zama-ai/sdk/issues/282)) ([82e6487]())
- **sdk:** support upgraded unwrap events ([#239](https://github.com/zama-ai/sdk/issues/239)) ([4f4116a]()), closes [#249]()
- **sdk:** update code to sdk latest version ([#291](https://github.com/zama-ai/sdk/issues/291)) ([2b5908a]())

### Bug Fixes

- align example apps with scoped isAllowed checks ([#233](https://github.com/zama-ai/sdk/issues/233)) ([4f50086]())
- align ManifestShape with actual /keyurl endpoint response ([2cde790]())
- centralize ZERO_HANDLE, use isZeroHandle checks ([#251](https://github.com/zama-ai/sdk/issues/251)) ([ffd5e3d]())
- **docs:** favour prerelease content; adopt Yuxi uncollapsed SUMMARY format ([71e9bd0]())
- **examples:** add Turnkey × Zama confidential tokens example [SDK-76] ([#302](https://github.com/zama-ai/sdk/issues/302)) ([c5a074d]())
- **sdk:** address PR review comments on userDecrypt [SDK-85] ([7c36283]())
- **sdk:** choose total supply method via ERC-165 ([#270](https://github.com/zama-ai/sdk/issues/270)) ([7fb55c4]())
- **sdk:** correct legacy wrapper interface ID ([#271](https://github.com/zama-ai/sdk/issues/271)) ([f347198]())
- **sdk:** run delegation check before cache lookup in decryptBalanceAs ([#278](https://github.com/zama-ai/sdk/issues/278)) ([ce6b85e]())
- SSR warmup + wrong-chain keypair warmup ([#378](https://github.com/zama-ai/sdk/issues/378)) ([2f47124]())
- **token:** await approval receipt before wrap in [#ensure](https://github.com/zama-ai/sdk/issues/ensure)Allowance ([#286](https://github.com/zama-ai/sdk/issues/286)) ([4b744c1]()), closes [#ensureAllowance]() [#ensureAllowance]() [#ensureAllowance]()

### Code Refactoring

- remove activity feed from SDK and react-sdk ([#258](https://github.com/zama-ai/sdk/issues/258)) ([5784dba]())
- **sdk:** multichain relayer architecture with shared worker runtime ([#285](https://github.com/zama-ai/sdk/issues/285)) ([532f46c]()), closes [#createRelayer]() [ensureWorker/#ensurePool]()

## [3.0.0-alpha.46](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.45...v3.0.0-alpha.46) (2026-06-02)

### Bug Fixes

- SSR warmup + wrong-chain keypair warmup ([#378](https://github.com/zama-ai/sdk/issues/378)) ([2f47124]())

## [3.0.1](https://github.com/zama-ai/sdk/compare/v3.0.0...v3.0.1) (2026-05-28)

### Bug Fixes

- **wrapper:** support upgraded wrapper + registry contracts [SDK-69] ([5a7781a]())

## [3.0.0-alpha.45](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.44...v3.0.0-alpha.45) (2026-05-25)

## [3.0.0-alpha.44](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.43...v3.0.0-alpha.44) (2026-05-22)

## [3.0.0-alpha.43](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.42...v3.0.0-alpha.43) (2026-05-21)

### Features

- **examples:** example-ingen — T-Rex InGen cleartext demo [SDK-184] ([#375](https://github.com/zama-ai/sdk/issues/375)) ([5aaf973]())

## [3.0.0-alpha.42](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.41...v3.0.0-alpha.42) (2026-05-21)

### Features

- **credentials:** widen permits on overlap (SDK-136) ([#372](https://github.com/zama-ai/sdk/issues/372)) ([0ede286]())

## [3.0.0-alpha.41](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.40...v3.0.0-alpha.41) (2026-05-19)

## [3.0.0-alpha.40](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.39...v3.0.0-alpha.40) (2026-05-19)

## [3.0.0-alpha.39](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.38...v3.0.0-alpha.39) (2026-05-18)

## [3.0.0-alpha.38](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.37...v3.0.0-alpha.38) (2026-05-14)

## [3.0.0-alpha.37](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.36...v3.0.0-alpha.37) (2026-05-12)

## [3.0.0-alpha.36](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.35...v3.0.0-alpha.36) (2026-05-12)

## [3.0.0-alpha.35](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.34...v3.0.0-alpha.35) (2026-05-12)

## [3.0.0-alpha.34](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.33...v3.0.0-alpha.34) (2026-05-07)

## [3.0.0-alpha.33](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.32...v3.0.0-alpha.33) (2026-05-07)

## [3.0.0-alpha.32](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.31...v3.0.0-alpha.32) (2026-05-06)

### Features

- **sdk:** detect ERC-1363 support and route Token.shield() accordingly [SDK-145] ([#320](https://github.com/zama-ai/sdk/issues/320)) ([36f6923]()), closes [#shieldViaTransferAndCall]() [#shieldViaApproveAndWrap]() [#resolveShieldingPath]() [#erc1363Supported]() [#resolveShieldingPath]() [#shieldViaTransferAndCall]()

## [3.0.0-alpha.31](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.30...v3.0.0-alpha.31) (2026-05-05)

## [3.0.0-alpha.30](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.29...v3.0.0-alpha.30) (2026-05-05)

### Features

- **sdk:** add SDK-level delegation primitives [SDK-95] ([#307](https://github.com/zama-ai/sdk/issues/307)) ([08ac396]())

## [3.0.0-alpha.29](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.28...v3.0.0-alpha.29) (2026-05-04)

## [3.0.0-alpha.28](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.27...v3.0.0-alpha.28) (2026-04-30)

### Bug Fixes

- **examples:** add Turnkey × Zama confidential tokens example [SDK-76] ([#302](https://github.com/zama-ai/sdk/issues/302)) ([c5a074d]())

## [3.0.0-alpha.27](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.26...v3.0.0-alpha.27) (2026-04-30)

### Features

- **sdk:** add sdk.delegatedUserDecrypt() top-level entrypoint [SDK-125] ([#301](https://github.com/zama-ai/sdk/issues/301)) ([359ec05]())

## [3.0.0-alpha.26](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.25...v3.0.0-alpha.26) (2026-04-29)

### Features

- **sdk:** add sdk.encrypt() top-level entrypoint [SDK-124] ([#287](https://github.com/zama-ai/sdk/issues/287)) ([72301f1]())

## [3.0.0-alpha.25](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.24...v3.0.0-alpha.25) (2026-04-28)

### Features

- **sdk:** update code to sdk latest version ([#291](https://github.com/zama-ai/sdk/issues/291)) ([2b5908a]())

## [3.0.0-alpha.24](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.23...v3.0.0-alpha.24) (2026-04-28)

## [3.0.0-alpha.23](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.22...v3.0.0-alpha.23) (2026-04-28)

## [3.0.0-alpha.22](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.21...v3.0.0-alpha.22) (2026-04-28)

### Features

- optional signer [SDK-109] ([#283](https://github.com/zama-ai/sdk/issues/283)) ([0b900e8]())

## [3.0.0-alpha.21](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.20...v3.0.0-alpha.21) (2026-04-28)

## [3.0.0-alpha.20](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.19...v3.0.0-alpha.20) (2026-04-27)

### ⚠ BREAKING CHANGES

- **sdk:** buildRelayer removed from public API.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- chore(sdk): update API reports after wagmi-inspired config improvements

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): update CompositeRelayer tests for lazy init API

Tests now construct CompositeRelayer with config map instead of promise
map, using temporary transport handlers to provide mock relayers.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk): self-register node transport handler in node() factory

Move the transport handler registration from a top-level side-effect
into the node() factory itself (lazy, runs once on first call).
No separate `import "@zama-fhe/sdk/node"` needed — just calling
node() in the transports map handles everything.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk): use static import for RelayerNode in node transport

Replace dynamic import("../relayer/relayer-node") with a direct static
import. The /node entry point is Node-only so there's no risk of pulling
node:worker_threads into browser bundles.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk): self-register web and cleartext transport handlers in factories

Move handler registrations from relayers.ts into the web() and cleartext()
factories with static imports. Each factory self-registers on first call.
relayers.ts now only provides the registry infrastructure.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk): replace relayer registry with createRelayer on transport configs

Each transport factory (web, node, cleartext) now attaches a createRelayer
function directly to the config object. CompositeRelayer calls it on first
use — no registry, no handler lookup, no async.

- Delete config/relayers.ts (registry infrastructure)
- Remove relayersMap/registerRelayer from all files
- Simplify CompositeRelayer — sync createRelayer, no pending map
- Move node() exclusively to @zama-fhe/sdk/node
- Update all tests

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): address PR review findings

* Wrap createRelayer in try-catch with chain context in CompositeRelayer
* Document sync invariant on createRelayer (prevents duplicate relayers)
* Remove dead types from config/types.ts (old union types, CustomSigner)
* Deduplicate AtLeastOneChain — single definition in chains/types.ts
* Add never guards to ZamaConfigEthers for mutual exclusion enforcement

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk): rename createZamaConfig to createConfig

The package path already namespaces it — no need for the Zama prefix.

- Rename in all entry points: /viem, /ethers, react-sdk/wagmi
- Update test apps to alias as createZamaConfig where wagmi clash exists
- Update test assertions and describe blocks
- Fix JSDoc reference in ZamaConfig type
- Minor formatting from linter (transports.ts union, assertCondition)

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): update tests for relayer→options field rename on transport configs

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk): rename relayer param to options on transport factories

Rename the relayer-pool options parameter from `relayer` to `options`
on web(), node(), and their transport config interfaces.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): update stale JSDoc refs and regenerate API reports

* Fix JSDoc references to old `relayer` field name in transports.ts
* Fix JSDoc and error message referencing createZamaConfig in provider.tsx
* Regenerate all API report files (etc/\*.api.md)

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- docs(sdk): update gitbook docs for createConfig API and entry-point imports

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- chore: remove superseded design specs and implementation plans

These docs were written during brainstorming and are now fully
implemented — the code is the source of truth.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): propagate transport registryAddress to chains and check delegation before cache

* Merge registryAddress from transport chain overrides into FheChain definitions
  in buildZamaConfig so the WrappersRegistry resolves correctly for local chains
* Simplify resolveChainTransports by deriving chainIds from chains directly
* Move delegation check before cache lookup in decryptBalanceAs so revoked
  delegations are caught even when a stale cached value exists
* Update example-hoodi to use the new createConfig API

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- chore(sdk): update API report for resolveChainTransports signature change

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- revert(example-hoodi): restore prerelease version to fix e2e CI

The example uses published SDK versions (2.2.0-alpha.4) which don't have
the new createConfig/chains APIs yet, causing e2e failures. Also add
Turbopack resolveAlias to test-nextjs to avoid rolldown ?iife imports.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): update resolve tests for 2-arg resolveChainTransports signature

The chainIds parameter was removed from resolveChainTransports but the
tests still passed a third argument. Update all call sites and error
message expectations to match the current implementation.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- fix(sdk): address PR review findings across config, relayer, and examples

* Sweep createZamaConfig→createConfig in all examples, READMEs, and docs
* Fix examples to use flat config props (no more viem:{}/ethers:{} wrappers)
* Fix react-sdk test-fixtures.tsx broken import from non-existent "./config"
* Make anvil a strict alias for hardhat + runtime duplicate chain id detection

### Code Refactoring

- **sdk:** multichain relayer architecture with shared worker runtime ([#285](https://github.com/zama-ai/sdk/issues/285)) ([532f46c]()), closes [#createRelayer]() [ensureWorker/#ensurePool]()

## [3.0.0-alpha.19](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.18...v3.0.0-alpha.19) (2026-04-27)

### Bug Fixes

- **token:** await approval receipt before wrap in [#ensure](https://github.com/zama-ai/sdk/issues/ensure)Allowance ([#286](https://github.com/zama-ai/sdk/issues/286)) ([4b744c1]()), closes [#ensureAllowance]() [#ensureAllowance]() [#ensureAllowance]()

## [3.0.0-alpha.18](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.17...v3.0.0-alpha.18) (2026-04-24)

### Features

- **sdk:** require explicit owner on token reads ([#282](https://github.com/zama-ai/sdk/issues/282)) ([82e6487]())

## [3.0.0-alpha.17](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.16...v3.0.0-alpha.17) (2026-04-24)

### Features

- remove auto-signer resolving in hooks ([#281](https://github.com/zama-ai/sdk/issues/281)) ([6c74d9c]())

## [3.0.0-alpha.16](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.15...v3.0.0-alpha.16) (2026-04-24)

### Features

- **docs:** add LLM-ready SDK docs corpus ([#248](https://github.com/zama-ai/sdk/issues/248)) ([964bd5d]())
- introduce concrete signer / provider split ([#268](https://github.com/zama-ai/sdk/issues/268)) ([ae45dfd]())

## [3.0.0-alpha.15](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.14...v3.0.0-alpha.15) (2026-04-23)

### Bug Fixes

- **sdk:** run delegation check before cache lookup in decryptBalanceAs ([#278](https://github.com/zama-ai/sdk/issues/278)) ([ce6b85e]())

## [3.0.0-alpha.14](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.13...v3.0.0-alpha.14) (2026-04-23)

## [3.0.0-alpha.13](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.12...v3.0.0-alpha.13) (2026-04-22)

## [3.0.0-alpha.12](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.11...v3.0.0-alpha.12) (2026-04-21)

## [3.0.0](https://github.com/zama-ai/sdk/compare/v2.5.0...v3.0.0) (2026-04-22)

## [2.5.0](https://github.com/zama-ai/sdk/compare/v2.4.0...v2.5.0) (2026-04-17)

### Features

- **sdk:** support upgraded unwrap events ([#239](https://github.com/zama-ai/sdk/issues/239)) ([4f4116a]()), closes [#249]()
- **sdk:** add handles and result fields to decrypt events [SDK-85] ([5d02da5]())
- **sdk:** add inferred total supply contract builder ([#243](https://github.com/zama-ai/sdk/issues/243)) ([24f2c1d]())
- **sdk:** add sdk.publicDecrypt() as the primitive for public decryptions ([#250](https://github.com/zama-ai/sdk/issues/250)) ([c38a578]())

### Bug Fixes

- align example apps with scoped isAllowed checks ([#233](https://github.com/zama-ai/sdk/issues/233)) ([111423b]())
- centralize ZERO_HANDLE, use isZeroHandle checks ([#251](https://github.com/zama-ai/sdk/issues/251)) ([4abb133]())
- **sdk:** address PR review comments on userDecrypt [SDK-85] ([b004949]())

## [3.0.0-alpha.11](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.10...v3.0.0-alpha.11) (2026-04-21)

### Bug Fixes

- **sdk:** choose total supply method via ERC-165 ([#270](https://github.com/zama-ai/sdk/issues/270)) ([7fb55c4]())

## [3.0.0-alpha.10](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.9...v3.0.0-alpha.10) (2026-04-20)

### Bug Fixes

- **sdk:** correct legacy wrapper interface ID ([#271](https://github.com/zama-ai/sdk/issues/271)) ([f347198]())

## [3.0.0-alpha.9](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.8...v3.0.0-alpha.9) (2026-04-20)

## [3.0.0-alpha.8](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.7...v3.0.0-alpha.8) (2026-04-20)

## [3.0.0-alpha.7](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.6...v3.0.0-alpha.7) (2026-04-18)

### Bug Fixes

- align ManifestShape with actual /keyurl endpoint response ([2cde790]())

## [3.0.0-alpha.6](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.5...v3.0.0-alpha.6) (2026-04-17)

## [3.0.0-alpha.5](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.4...v3.0.0-alpha.5) (2026-04-17)

### Features

- **SDK-69:** support both old and new wrapper interfaceIds during transition ([#235](https://github.com/zama-ai/sdk/issues/235)) ([93c7d8a]())

## [3.0.0-alpha.4](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.3...v3.0.0-alpha.4) (2026-04-17)

## [3.0.0-alpha.3](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.2...v3.0.0-alpha.3) (2026-04-17)

## [3.0.0-alpha.2](https://github.com/zama-ai/sdk/compare/v3.0.0-alpha.1...v3.0.0-alpha.2) (2026-04-17)

### Features

- **sdk-61:** replace WrappersRegistry with protocol ConfidentialTokenWrappersRegistry contracts ([#229](https://github.com/zama-ai/sdk/issues/229)) ([dd4364d]())

## [3.0.0-alpha.1](https://github.com/zama-ai/sdk/compare/v2.5.0-alpha.6...v3.0.0-alpha.1) (2026-04-17)

### ⚠ BREAKING CHANGES

- The following exports are removed:
- @zama-fhe/sdk: parseActivityFeed, applyDecryptedValues, activity types
  (ActivityItem, ActivityDirection, ActivityAmount, ActivityType),
  activityFeedQueryOptions, queryKeys.activityFeed
- @zama-fhe/react-sdk: useActivityFeed

* fmt

### Code Refactoring

- remove activity feed from SDK and react-sdk ([#258](https://github.com/zama-ai/sdk/issues/258)) ([5784dba]())

## [2.5.0-alpha.6](https://github.com/zama-ai/sdk/compare/v2.5.0-alpha.5...v2.5.0-alpha.6) (2026-04-16)

### Bug Fixes

- centralize ZERO_HANDLE, use isZeroHandle checks ([#251](https://github.com/zama-ai/sdk/issues/251)) ([ffd5e3d]())

## [2.5.0-alpha.5](https://github.com/zama-ai/sdk/compare/v2.5.0-alpha.4...v2.5.0-alpha.5) (2026-04-16)

### Features

- **sdk:** add sdk.publicDecrypt() as the primitive for public decryptions ([#250](https://github.com/zama-ai/sdk/issues/250)) ([fca0c80]())

## [2.5.0-alpha.4](https://github.com/zama-ai/sdk/compare/v2.5.0-alpha.3...v2.5.0-alpha.4) (2026-04-16)

## [2.5.0-alpha.3](https://github.com/zama-ai/sdk/compare/v2.5.0-alpha.2...v2.5.0-alpha.3) (2026-04-16)

### Bug Fixes

- align example apps with scoped isAllowed checks ([#233](https://github.com/zama-ai/sdk/issues/233)) ([4f50086]())

## [2.5.0-alpha.2](https://github.com/zama-ai/sdk/compare/v2.5.0-alpha.1...v2.5.0-alpha.2) (2026-04-16)

### Features

- **sdk:** add inferred total supply contract builder ([#243](https://github.com/zama-ai/sdk/issues/243)) ([f63355f]())

## [2.5.0-alpha.1](https://github.com/zama-ai/sdk/compare/v2.4.0...v2.5.0-alpha.1) (2026-04-15)

### Features

- **sdk:** add handles and result fields to decrypt events [SDK-85] ([85dd3dc]())

### Bug Fixes

- **sdk:** address PR review comments on userDecrypt [SDK-85] ([7c36283]())

## [2.4.0](https://github.com/zama-ai/sdk/compare/v2.3.0...v2.4.0) (2026-04-13)

### Features

- **example-node-ethers:** upgrade to SDK 2.x with full ERC-7984 flows ([#170](https://github.com/zama-ai/sdk/issues/170)) ([3cdddab]())
- **example-node-viem:** upgrade to SDK 2.x with full ERC-7984 flows ([#169](https://github.com/zama-ai/sdk/issues/169)) ([950756f]())
- **react-sdk:** unify useUserDecrypt with reactive cache and auto-decrypt ([#125](https://github.com/zama-ai/sdk/issues/125)) ([9e14f69]()), closes [#176]()
- **sdk:** remove Zaiffer-specific fee and admin features (SDK-39) ([#191](https://github.com/zama-ai/sdk/issues/191)) ([d4db0ae]())

### Bug Fixes

- **sdk:** cap keypairTTL at the fhevm 365-day maximum ([#212](https://github.com/zama-ai/sdk/issues/212)) ([d11986f]())

### Reverts

- **ci:** PR [#217](https://github.com/zama-ai/sdk/issues/217) ([16301d5]())

## [2.4.0-alpha.6](https://github.com/zama-ai/sdk/compare/v2.4.0-alpha.5...v2.4.0-alpha.6) (2026-04-13)

### Features

- **react-sdk:** unify useUserDecrypt with reactive cache and auto-decrypt ([#125](https://github.com/zama-ai/sdk/issues/125)) ([9e14f69]()), closes [#176]()

## [2.4.0-alpha.5](https://github.com/zama-ai/sdk/compare/v2.4.0-alpha.4...v2.4.0-alpha.5) (2026-04-13)

## [2.4.0-alpha.4](https://github.com/zama-ai/sdk/compare/v2.4.0-alpha.3...v2.4.0-alpha.4) (2026-04-10)

### Reverts

- **ci:** PR [#217](https://github.com/zama-ai/sdk/issues/217) ([16301d5]())

## [2.4.0-alpha.3](https://github.com/zama-ai/sdk/compare/v2.4.0-alpha.2...v2.4.0-alpha.3) (2026-04-10)

## [2.4.0-alpha.2](https://github.com/zama-ai/sdk/compare/v2.4.0-alpha.1...v2.4.0-alpha.2) (2026-04-10)

### Features

- **example-node-ethers:** upgrade to SDK 2.x with full ERC-7984 flows ([#170](https://github.com/zama-ai/sdk/issues/170)) ([3cdddab]())
- **example-node-viem:** upgrade to SDK 2.x with full ERC-7984 flows ([#169](https://github.com/zama-ai/sdk/issues/169)) ([950756f]())

## [2.4.0-alpha.1](https://github.com/zama-ai/sdk/compare/v2.3.1-alpha.4...v2.4.0-alpha.1) (2026-04-09)

### Features

- **sdk:** remove Zaiffer-specific fee and admin features (SDK-39) ([#191](https://github.com/zama-ai/sdk/issues/191)) ([d4db0ae]())

## [2.3.1-alpha.4](https://github.com/zama-ai/sdk/compare/v2.3.1-alpha.3...v2.3.1-alpha.4) (2026-04-08)

## [2.3.1-alpha.3](https://github.com/zama-ai/sdk/compare/v2.3.1-alpha.2...v2.3.1-alpha.3) (2026-04-08)

### Bug Fixes

- **sdk:** cap keypairTTL at the fhevm 365-day maximum ([#212](https://github.com/zama-ai/sdk/issues/212)) ([d11986f]())

## [2.3.1-alpha.2](https://github.com/zama-ai/sdk/compare/v2.3.1-alpha.1...v2.3.1-alpha.2) (2026-04-08)

## [2.3.1-alpha.1](https://github.com/zama-ai/sdk/compare/v2.3.0...v2.3.1-alpha.1) (2026-04-07)

## [2.3.0](https://github.com/zama-ai/sdk/compare/v2.2.0...v2.3.0) (2026-04-07)

### Features

- Node+Web SDK E2E test infrastructure ([#178](https://github.com/zama-ai/sdk/issues/178)) ([09bf2f7]())
- **sdk:** align delegation API with Delegated User Decryption spec ([#135](https://github.com/zama-ai/sdk/issues/135)) ([a80ad1f]())
- **sdk:** validate balances before transfer, shield, and unshield (SDK-52) ([#147](https://github.com/zama-ai/sdk/issues/147)) ([d31ae17]()), closes [#assertConfidentialBalance]() [#waitAndFinalizeUnshield]() [#assertConfidentialBalance]() [#assertConfidentialBalance]() [#assertConfidentialBalance]()

### Bug Fixes

- align keypairTTL default with sessionTTL (30 days) ([#190](https://github.com/zama-ai/sdk/issues/190)) ([9c9791a]())
- improve error handling and code quality ([#193](https://github.com/zama-ai/sdk/issues/193)) ([87e09d6]())

## [2.3.0-alpha.4](https://github.com/zama-ai/sdk/compare/v2.3.0-alpha.3...v2.3.0-alpha.4) (2026-04-02)

### Features

- Node+Web SDK E2E test infrastructure ([#178](https://github.com/zama-ai/sdk/issues/178)) ([09bf2f7]())

## [2.3.0-alpha.3](https://github.com/zama-ai/sdk/compare/v2.3.0-alpha.2...v2.3.0-alpha.3) (2026-04-02)

### Bug Fixes

- improve error handling and code quality ([#193](https://github.com/zama-ai/sdk/issues/193)) ([87e09d6]())

## [2.3.0-alpha.2](https://github.com/zama-ai/sdk/compare/v2.3.0-alpha.1...v2.3.0-alpha.2) (2026-04-01)

### Bug Fixes

- align keypairTTL default with sessionTTL (30 days) ([#190](https://github.com/zama-ai/sdk/issues/190)) ([9c9791a]())

## [2.3.0-alpha.1](https://github.com/zama-ai/sdk/compare/v2.2.0...v2.3.0-alpha.1) (2026-03-31)

### Features

- **sdk:** align delegation API with Delegated User Decryption spec ([#135](https://github.com/zama-ai/sdk/issues/135)) ([a80ad1f]())

## [2.2.0](https://github.com/zama-ai/sdk/compare/v2.1.0...v2.2.0) (2026-03-30)

### Features

- **example-hoodi:** upgrade to SDK 2.2.0-alpha.4 + registry + ERC-7984 flows ([#179](https://github.com/zama-ai/sdk/issues/179)) ([6819c13]())
- **example-react-wagmi:** upgrade to wagmi v3 with full ERC-7984 flows (SDK-37) ([#160](https://github.com/zama-ai/sdk/issues/160)) ([a6386f8]())
- **react-ethers:** upgrade to SDK 2.1.0-alpha.2 + Sepolia + delegation flows (SDK-35) ([#148](https://github.com/zama-ai/sdk/issues/148)) ([44ce6ee]())
- **react-sdk:** improve query wrappers types ([#168](https://github.com/zama-ai/sdk/issues/168)) ([db616c7]())
- **react-viem:** upgrade to SDK 2.1.0-alpha.2 + Sepolia + delegation flows (SDK-36) ([#150](https://github.com/zama-ai/sdk/issues/150)) ([fe7dfc0]()), closes [#1]() [#4]() [#6]() [#7]() [#9]() [#10]()
- **sdk,react-sdk:** add WrappersRegistry class and on-chain registry hooks ([#116](https://github.com/zama-ai/sdk/issues/116)) ([06bc94b]()), closes [#registryTTL]() [#registryInstance]() [#registry]() [#enrichPair]() [#pairWithMetadata]()

### Bug Fixes

- rename useAllowTokens/useRevokeTokens back to useAllow/useRevoke ([#167](https://github.com/zama-ai/sdk/issues/167)) ([f9d6b1a]())
- **sdk:** add DelegationNotPropagatedError for gateway sync delay ([#177](https://github.com/zama-ai/sdk/issues/177)) ([f451fa2]())

## [2.2.0-alpha.10](https://github.com/zama-ai/sdk/compare/v2.2.0-alpha.9...v2.2.0-alpha.10) (2026-03-30)

## [2.2.0-alpha.9](https://github.com/zama-ai/sdk/compare/v2.2.0-alpha.8...v2.2.0-alpha.9) (2026-03-30)

## [2.2.0-alpha.8](https://github.com/zama-ai/sdk/compare/v2.2.0-alpha.7...v2.2.0-alpha.8) (2026-03-30)

### Features

- **example-hoodi:** upgrade to SDK 2.2.0-alpha.4 + registry + ERC-7984 flows ([#179](https://github.com/zama-ai/sdk/issues/179)) ([6819c13]())

## [2.2.0-alpha.7](https://github.com/zama-ai/sdk/compare/v2.2.0-alpha.6...v2.2.0-alpha.7) (2026-03-30)

## [2.2.0-alpha.6](https://github.com/zama-ai/sdk/compare/v2.2.0-alpha.5...v2.2.0-alpha.6) (2026-03-27)

### Bug Fixes

- **sdk:** add DelegationNotPropagatedError for gateway sync delay ([#177](https://github.com/zama-ai/sdk/issues/177)) ([f451fa2]())

## [2.2.0-alpha.5](https://github.com/zama-ai/sdk/compare/v2.2.0-alpha.4...v2.2.0-alpha.5) (2026-03-27)

### Features

- **example-react-wagmi:** upgrade to wagmi v3 with full ERC-7984 flows (SDK-37) ([#160](https://github.com/zama-ai/sdk/issues/160)) ([a6386f8]())

## [2.2.0-alpha.4](https://github.com/zama-ai/sdk/compare/v2.2.0-alpha.3...v2.2.0-alpha.4) (2026-03-27)

### Features

- **react-viem:** upgrade to SDK 2.1.0-alpha.2 + Sepolia + delegation flows (SDK-36) ([#150](https://github.com/zama-ai/sdk/issues/150)) ([fe7dfc0]()), closes [#1]() [#4]() [#6]() [#7]() [#9]() [#10]()

## [2.2.0-alpha.3](https://github.com/zama-ai/sdk/compare/v2.2.0-alpha.2...v2.2.0-alpha.3) (2026-03-27)

### Features

- **react-ethers:** upgrade to SDK 2.1.0-alpha.2 + Sepolia + delegation flows (SDK-35) ([#148](https://github.com/zama-ai/sdk/issues/148)) ([44ce6ee]())

## [2.2.0-alpha.2](https://github.com/zama-ai/sdk/compare/v2.2.0-alpha.1...v2.2.0-alpha.2) (2026-03-26)

- **wrapper-discovery:** `coordinatorAddress` has been renamed to `erc20Address` in `wrapperDiscoveryQueryOptions`, `UseWrapperDiscoveryConfig`, and `UseWrapperDiscoverySuspenseConfig`. Update call sites accordingly.
- **wrapper-discovery:** `tokenAddress` in `UseWrapperDiscoveryConfig` is now required (`Address`, not `Address | undefined`). To disable the query conditionally, pass `erc20Address: undefined` instead.
- **readonly-token:** `ReadonlyToken.discoverWrapper()` has been removed. Use `sdk.registry.getConfidentialToken(erc20Address)` or `sdk.registry.getUnderlyingToken(confidentialTokenAddress)` instead.

### Features

- **sdk,react-sdk:** add WrappersRegistry class and on-chain registry hooks ([#116](https://github.com/zama-ai/sdk/issues/116)) ([06bc94b]()), closes [#registryTTL]() [#registryInstance]() [#registry]() [#enrichPair]() [#pairWithMetadata]()

## [2.2.0-alpha.1](https://github.com/zama-ai/sdk/compare/v2.1.1-alpha.2...v2.2.0-alpha.1) (2026-03-25)

### Features

- **react-sdk:** improve query wrappers types ([#168](https://github.com/zama-ai/sdk/issues/168)) ([db616c7]())

## [2.1.1-alpha.2](https://github.com/zama-ai/sdk/compare/v2.1.1-alpha.1...v2.1.1-alpha.2) (2026-03-25)

### Bug Fixes

- rename useAllowTokens/useRevokeTokens back to useAllow/useRevoke ([#167](https://github.com/zama-ai/sdk/issues/167)) ([f9d6b1a]())

## [2.1.1-alpha.1](https://github.com/zama-ai/sdk/compare/v2.1.0...v2.1.1-alpha.1) (2026-03-25)

## [2.1.0](https://github.com/zama-ai/sdk/compare/v2.0.0...v2.1.0) (2026-03-24)

### Features

- **example-hoodi:** add on-chain ACL delegation flows (SDK-41) ([#126](https://github.com/zama-ai/sdk/issues/126)) ([2ea2349]())

### Bug Fixes

- exclude logger from web worker init payload ([#146](https://github.com/zama-ai/sdk/issues/146)) ([1b8d50f]()), closes [#145]()
- gate queries on undefined tokenAddress ([#163](https://github.com/zama-ai/sdk/issues/163)) ([5803e78]())
- **sdk:** colocate node worker with node entrypoint ([#138](https://github.com/zama-ai/sdk/issues/138)) ([294d76e]())

## [2.1.0-alpha.5](https://github.com/zama-ai/sdk/compare/v2.1.0-alpha.4...v2.1.0-alpha.5) (2026-03-24)

### Bug Fixes

- exclude logger from web worker init payload ([#146](https://github.com/zama-ai/sdk/issues/146)) ([1b8d50f]()), closes [#145]()

## [2.1.0-alpha.4](https://github.com/zama-ai/sdk/compare/v2.1.0-alpha.3...v2.1.0-alpha.4) (2026-03-24)

### Bug Fixes

- gate queries on undefined tokenAddress ([#163](https://github.com/zama-ai/sdk/issues/163)) ([5803e78]())

## [2.1.0-alpha.3](https://github.com/zama-ai/sdk/compare/v2.1.0-alpha.2...v2.1.0-alpha.3) (2026-03-24)

## [2.1.0-alpha.2](https://github.com/zama-ai/sdk/compare/v2.1.0-alpha.1...v2.1.0-alpha.2) (2026-03-20)

## [2.1.0-alpha.1](https://github.com/zama-ai/sdk/compare/v2.0.1-alpha.1...v2.1.0-alpha.1) (2026-03-20)

### Features

- **example-hoodi:** add on-chain ACL delegation flows (SDK-41) ([#126](https://github.com/zama-ai/sdk/issues/126)) ([2ea2349](https://github.com/zama-ai/sdk/commit/2ea2349dbc868c16763e1e000f3d6057e7d0a14a))

## [2.0.1-alpha.1](https://github.com/zama-ai/sdk/compare/v2.0.0...v2.0.1-alpha.1) (2026-03-20)

### Bug Fixes

- **sdk:** colocate node worker with node entrypoint ([#138](https://github.com/zama-ai/sdk/issues/138)) ([294d76e](https://github.com/zama-ai/sdk/commit/294d76eb9a753b663857e29dd7d4267dca7c3801))

## [2.0.0](https://github.com/zama-ai/sdk/compare/v1.1.0...v2.0.0) (2026-03-20)

### ⚠ BREAKING CHANGES

- useUserDecryptFlow removed, useUserDecrypt now has the
  flow hook's signature. Old low-level useUserDecrypt accepting
  UserDecryptParams is removed.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- docs(react-sdk): fix stale JSDoc example in useEncrypt

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk,react-sdk): extract userDecryptMutationOptions and remove decryptionKeys wrapper

Move the user-decrypt orchestration logic (credential resolution, handle
grouping, relayer calls) into `userDecryptMutationOptions` in the SDK query
module so it can be shared. The react-sdk `useUserDecrypt` hook now delegates
to these options instead of reimplementing the logic inline.

Also remove the `decryptionKeys` indirection — all code now uses
`zamaQueryKeys.decryption.handle()` directly from `@zama-fhe/sdk/query`.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk,react-sdk): extract all relayer mutation options into SDK query module

Move all remaining inline relayer mutation logic from react-sdk hooks into
shared mutation option factories in `@zama-fhe/sdk/query`. Hooks now delegate
to these options instead of calling `sdk.relayer.*` directly.

New SDK mutation options:

- generateKeypairMutationOptions
- createEIP712MutationOptions
- createDelegatedUserDecryptEIP712MutationOptions
- delegatedUserDecryptMutationOptions
- publicDecryptMutationOptions
- requestZKProofVerificationMutationOptions

Also adds `onSuccess` to `MutationFactoryOptions` using TanStack Query v5's
`MutationFunctionContext` — decrypt mutations now populate the query cache via
`context.client.setQueryData()` directly in the options, removing the need for
hooks to manage cache population.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- chore: regenerate API reports after mutation options refactor

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

### Features

- add delegated decryption support [SDK-12] ([#72](https://github.com/zama-ai/sdk/issues/72)) ([7bcaeb6](https://github.com/zama-ai/sdk/commit/7bcaeb612b3268a3b94fa71217c09b8763391735)), closes [#batchDelegationOp](https://github.com/zama-ai/sdk/issues/batchDelegationOp) [#storage](https://github.com/zama-ai/sdk/issues/storage) [#batchDecryptCore](https://github.com/zama-ai/sdk/issues/batchDecryptCore)
- **examples:** add example-hoodi — ERC-7984 demo on Hoodi testnet ([#111](https://github.com/zama-ai/sdk/issues/111)) ([438f90a](https://github.com/zama-ai/sdk/commit/438f90aff0d16056ba03d78dd20731a3ac5cb8d8))
- **sdk:** persist FHE public key and params with artifact-level revalidation ([#110](https://github.com/zama-ai/sdk/issues/110)) ([e2dd6ae](https://github.com/zama-ai/sdk/commit/e2dd6aef7af39975981fc511a4d6f649b2adf93b))

### Bug Fixes

- remove ABI re-exports from react-sdk that are no longer in sdk public API ([ad24185](https://github.com/zama-ai/sdk/commit/ad24185280469a363e293ed65249667e5333d8ff))
- **sdk:** auto-detect browser extensions and fall back to file-based worker URL ([292bd3b](https://github.com/zama-ai/sdk/commit/292bd3bacd18bdadbf04985f053c43e873b6378a))
- **sdk:** detect session expiry with 30s staleTime on isAllowed query ([#124](https://github.com/zama-ai/sdk/issues/124)) ([532fb92](https://github.com/zama-ai/sdk/commit/532fb9298a5e2ff333b7bf72cd4256b3a9db05ba))
- **sdk:** fix extension runtime fallback and revoke blob URL after worker creation ([e7c6d07](https://github.com/zama-ai/sdk/commit/e7c6d074bcbe8c0bed3565db3243fab0b52b3218))
- **sdk:** inline worker code via blob URL to eliminate Vite optimizeDeps workaround ([60f09b1](https://github.com/zama-ai/sdk/commit/60f09b1a833e98852c0abd5982ff14019dd26c04))
- **sdk:** make worker blob URL creation lazy to avoid SSR crashes ([9a9311a](https://github.com/zama-ai/sdk/commit/9a9311a6ef03420d311b4092d4fbc3d9c9a8986c))
- **sdk:** support browser extensions and lazy worker creation ([c0fcd44](https://github.com/zama-ai/sdk/commit/c0fcd44f7d8884dc4f580066f83ef5e6cd18eea4))
- **sdk:** use proper TypeScript assertion type narrowing in utility guards ([632bb80](https://github.com/zama-ai/sdk/commit/632bb80d27e6390c4effd795b0fcb29e6b4d0277))
- **test:** use forks pool for react-sdk in CI instead of default ([4eca9aa](https://github.com/zama-ai/sdk/commit/4eca9aa3df6ad8285e8d096421aa75dcf5678149))

### Performance Improvements

- reduce bundle size by inlining slim ABI fragments ([613321c](https://github.com/zama-ai/sdk/commit/613321c09eb73d560a2aeb36cf77956870e584d9))
- **test:** use vmForks locally, vmThreads in CI for both test projects ([d6f9de9](https://github.com/zama-ai/sdk/commit/d6f9de9e5d03ca4e2dab982afcd2460a0dd01f19))

### Documentation

- improve documentation for useEncrypt and useUserDecrypt ([#81](https://github.com/zama-ai/sdk/issues/81)) ([5ce5f2e](https://github.com/zama-ai/sdk/commit/5ce5f2ede175f14813b9c1c663ab7696d754d787)), closes [#114](https://github.com/zama-ai/sdk/issues/114)

## [2.0.0-alpha.4](https://github.com/zama-ai/sdk/compare/v2.0.0-alpha.3...v2.0.0-alpha.4) (2026-03-19)

### Features

- **sdk:** persist FHE public key and params with artifact-level revalidation ([#110](https://github.com/zama-ai/sdk/issues/110)) ([e2dd6ae](https://github.com/zama-ai/sdk/commit/e2dd6aef7af39975981fc511a4d6f649b2adf93b))

## [2.0.0-alpha.3](https://github.com/zama-ai/sdk/compare/v2.0.0-alpha.2...v2.0.0-alpha.3) (2026-03-19)

### Features

- **examples:** add example-hoodi — ERC-7984 demo on Hoodi testnet ([#111](https://github.com/zama-ai/sdk/issues/111)) ([438f90a](https://github.com/zama-ai/sdk/commit/438f90aff0d16056ba03d78dd20731a3ac5cb8d8))

## [2.0.0-alpha.2](https://github.com/zama-ai/sdk/compare/v2.0.0-alpha.1...v2.0.0-alpha.2) (2026-03-18)

### Bug Fixes

- **sdk:** detect session expiry with 30s staleTime on isAllowed query ([#124](https://github.com/zama-ai/sdk/issues/124)) ([532fb92](https://github.com/zama-ai/sdk/commit/532fb9298a5e2ff333b7bf72cd4256b3a9db05ba))

## [2.0.0-alpha.1](https://github.com/zama-ai/sdk/compare/v1.2.0-alpha.5...v2.0.0-alpha.1) (2026-03-18)

### ⚠ BREAKING CHANGES

- useUserDecryptFlow removed, useUserDecrypt now has the
  flow hook's signature. Old low-level useUserDecrypt accepting
  UserDecryptParams is removed.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- docs(react-sdk): fix stale JSDoc example in useEncrypt

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk,react-sdk): extract userDecryptMutationOptions and remove decryptionKeys wrapper

Move the user-decrypt orchestration logic (credential resolution, handle
grouping, relayer calls) into `userDecryptMutationOptions` in the SDK query
module so it can be shared. The react-sdk `useUserDecrypt` hook now delegates
to these options instead of reimplementing the logic inline.

Also remove the `decryptionKeys` indirection — all code now uses
`zamaQueryKeys.decryption.handle()` directly from `@zama-fhe/sdk/query`.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- refactor(sdk,react-sdk): extract all relayer mutation options into SDK query module

Move all remaining inline relayer mutation logic from react-sdk hooks into
shared mutation option factories in `@zama-fhe/sdk/query`. Hooks now delegate
to these options instead of calling `sdk.relayer.*` directly.

New SDK mutation options:

- generateKeypairMutationOptions
- createEIP712MutationOptions
- createDelegatedUserDecryptEIP712MutationOptions
- delegatedUserDecryptMutationOptions
- publicDecryptMutationOptions
- requestZKProofVerificationMutationOptions

Also adds `onSuccess` to `MutationFactoryOptions` using TanStack Query v5's
`MutationFunctionContext` — decrypt mutations now populate the query cache via
`context.client.setQueryData()` directly in the options, removing the need for
hooks to manage cache population.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

- chore: regenerate API reports after mutation options refactor

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

### Documentation

- improve documentation for useEncrypt and useUserDecrypt ([#81](https://github.com/zama-ai/sdk/issues/81)) ([5ce5f2e](https://github.com/zama-ai/sdk/commit/5ce5f2ede175f14813b9c1c663ab7696d754d787)), closes [#114](https://github.com/zama-ai/sdk/issues/114)

## [1.2.0-alpha.5](https://github.com/zama-ai/sdk/compare/v1.2.0-alpha.4...v1.2.0-alpha.5) (2026-03-18)

## [1.2.0-alpha.4](https://github.com/zama-ai/sdk/compare/v1.2.0-alpha.3...v1.2.0-alpha.4) (2026-03-18)

## [1.2.0-alpha.3](https://github.com/zama-ai/sdk/compare/v1.2.0-alpha.2...v1.2.0-alpha.3) (2026-03-17)

### Bug Fixes

- **sdk:** auto-detect browser extensions and fall back to file-based worker URL ([292bd3b](https://github.com/zama-ai/sdk/commit/292bd3bacd18bdadbf04985f053c43e873b6378a))
- **sdk:** fix extension runtime fallback and revoke blob URL after worker creation ([e7c6d07](https://github.com/zama-ai/sdk/commit/e7c6d074bcbe8c0bed3565db3243fab0b52b3218))
- **sdk:** inline worker code via blob URL to eliminate Vite optimizeDeps workaround ([60f09b1](https://github.com/zama-ai/sdk/commit/60f09b1a833e98852c0abd5982ff14019dd26c04))
- **sdk:** make worker blob URL creation lazy to avoid SSR crashes ([9a9311a](https://github.com/zama-ai/sdk/commit/9a9311a6ef03420d311b4092d4fbc3d9c9a8986c))
- **sdk:** support browser extensions and lazy worker creation ([c0fcd44](https://github.com/zama-ai/sdk/commit/c0fcd44f7d8884dc4f580066f83ef5e6cd18eea4))
- **sdk:** use proper TypeScript assertion type narrowing in utility guards ([632bb80](https://github.com/zama-ai/sdk/commit/632bb80d27e6390c4effd795b0fcb29e6b4d0277))
- **test:** use forks pool for react-sdk in CI instead of default ([4eca9aa](https://github.com/zama-ai/sdk/commit/4eca9aa3df6ad8285e8d096421aa75dcf5678149))

### Performance Improvements

- **test:** use vmForks locally, vmThreads in CI for both test projects ([d6f9de9](https://github.com/zama-ai/sdk/commit/d6f9de9e5d03ca4e2dab982afcd2460a0dd01f19))

## [1.2.0-alpha.2](https://github.com/zama-ai/sdk/compare/v1.2.0-alpha.1...v1.2.0-alpha.2) (2026-03-16)

### Bug Fixes

- remove ABI re-exports from react-sdk that are no longer in sdk public API ([ad24185](https://github.com/zama-ai/sdk/commit/ad24185280469a363e293ed65249667e5333d8ff))

### Performance Improvements

- reduce bundle size by inlining slim ABI fragments ([613321c](https://github.com/zama-ai/sdk/commit/613321c09eb73d560a2aeb36cf77956870e584d9))

## [1.2.0-alpha.1](https://github.com/zama-ai/sdk/compare/v1.1.0...v1.2.0-alpha.1) (2026-03-16)

### Features

- add delegated decryption support [SDK-12] ([#72](https://github.com/zama-ai/sdk/issues/72)) ([7bcaeb6](https://github.com/zama-ai/sdk/commit/7bcaeb612b3268a3b94fa71217c09b8763391735)), closes [#batchDelegationOp](https://github.com/zama-ai/sdk/issues/batchDelegationOp) [#storage](https://github.com/zama-ai/sdk/issues/storage) [#batchDecryptCore](https://github.com/zama-ai/sdk/issues/batchDecryptCore)

## [1.1.0](https://github.com/zama-ai/sdk/compare/v1.0.1...v1.1.0) (2026-03-13)

### Features

- add activity feed, batch transfer, and resume unshield e2e tests ([0b05774](https://github.com/zama-ai/sdk/commit/0b05774be738da6b0051238fc6f867944c8d83b2))
- add cleartext fhEVM feature ([#51](https://github.com/zama-ai/sdk/issues/51)) ([f951673](https://github.com/zama-ai/sdk/commit/f951673a86e975c06dcd41527c5401c365a7d2d5))
- add wagmi v2 compatibility shim for useConnection/getConnection ([0741649](https://github.com/zama-ai/sdk/commit/0741649d6e984de6362d024cb7e1b5ebfb6db605))
- cache decrypted balances in storage to eliminate spinner on reload ([f90d649](https://github.com/zama-ai/sdk/commit/f90d6495d28aabcd2bf5e210a9cfe741cc10de1b))
- expose WASM thread pool option for RelayerWeb [SDK-10] ([#28](https://github.com/zama-ai/sdk/issues/28)) ([11dae99](https://github.com/zama-ai/sdk/commit/11dae99a2801378aca1d36dd2be64b061b039669))
- implement 10 SDK backlog items — types, hooks, callbacks, status tracking (Vibe Kanban) ([#57](https://github.com/zama-ai/sdk/issues/57)) ([b59e222](https://github.com/zama-ai/sdk/commit/b59e222fa522c7fd0e137b9be418eb59b8a1cc55)), closes [#ensureAllowance](https://github.com/zama-ai/sdk/issues/ensureAllowance)
- **react-sdk:** audit improvements — consistent imports, optimistic shieldETH, error docs, mergeEnabled (Vibe Kanban) ([#100](https://github.com/zama-ai/sdk/issues/100)) ([d6efb4f](https://github.com/zama-ai/sdk/commit/d6efb4f76092f83078772cea463ad845c07b7f36))
- read-only signer mode & gitbook import audit ([#65](https://github.com/zama-ai/sdk/issues/65)) ([03366c2](https://github.com/zama-ai/sdk/commit/03366c265ed51e4e9fa86355196ca935a576d586))
- **sdk:** add configurable session TTL for wallet sessions [SDK-11] ([#56](https://github.com/zama-ai/sdk/issues/56)) ([f6655d0](https://github.com/zama-ai/sdk/commit/f6655d0376d20c87388db4a70653bd36e8b52c19)), closes [#hasLegacySignature](https://github.com/zama-ai/sdk/issues/hasLegacySignature)
- **sdk:** cleartext flat config refactor ([#78](https://github.com/zama-ai/sdk/issues/78)) ([b052bb9](https://github.com/zama-ai/sdk/commit/b052bb926c007c10dfccfd891a9ff995facc521d))
- session-scoped signatures & SDK API improvements [SDK-6] ([#25](https://github.com/zama-ai/sdk/issues/25)) ([116ae85](https://github.com/zama-ai/sdk/commit/116ae85a8d4c1a592563e6d5f3a1f65cabb7711f)), closes [CredentialsManager#sessionSignatures](https://github.com/zama-ai/CredentialsManager/issues/sessionSignatures) [#reSign](https://github.com/zama-ai/sdk/issues/reSign) [#storeKey](https://github.com/zama-ai/sdk/issues/storeKey) [#onEvent](https://github.com/zama-ai/sdk/issues/onEvent) [#lastChainId](https://github.com/zama-ai/sdk/issues/lastChainId) [#unsubscribeSigner](https://github.com/zama-ai/sdk/issues/unsubscribeSigner)
- **test-components:** add 11 shared form/panel components ([28a29c2](https://github.com/zama-ai/sdk/commit/28a29c2a5ad14de175b803d21f4f9c08bac1cb9f))
- **test-components:** add shared responsive sidebar nav ([ded5823](https://github.com/zama-ai/sdk/commit/ded582358c5a87cc2540d1e19a4de2f94d521e52))
- **test-components:** add token-table with framework-agnostic LinkComponent prop ([df48d0f](https://github.com/zama-ai/sdk/commit/df48d0fd717cc70d11e5b3a5bab783206fc37fb2))
- **test-components:** scaffold shared test components package ([3ff61a9](https://github.com/zama-ai/sdk/commit/3ff61a957fd8166825b797530d0c8c45255b7f39))
- **test-vite:** add React Router, Tailwind CSS, and extract pages ([8c8c2fa](https://github.com/zama-ai/sdk/commit/8c8c2fa4a518ebc48f76cf5a54ce4be67e96e7b5))
- **test-vite:** migrate to rolldown-vite ([7488eef](https://github.com/zama-ai/sdk/commit/7488eefcb0ba917e50f599d883a49e00fd1cd008))

### Bug Fixes

- add `viem` as dep of sdk, fix examples ([#74](https://github.com/zama-ai/sdk/issues/74)) ([3cf92cd](https://github.com/zama-ai/sdk/commit/3cf92cd8bb69d1188530e49fd9dbf77ab62c13da))
- address integrator friction — gas limits, worker IIFE, CDN localhost, StrictMode restart, Sepolia /v2 ([a18079c](https://github.com/zama-ai/sdk/commit/a18079c8a766db5ee9e730a8d2513ed76115315a))
- **ci:** add Vite build step before running e2e tests ([66ee3d8](https://github.com/zama-ai/sdk/commit/66ee3d8b453a23ddee374eed9ea3a0ad605f4864))
- **deps:** pin minimatch to 10.2.4 to resolve ReDoS vulnerabilities ([#69](https://github.com/zama-ai/sdk/issues/69)) ([3861748](https://github.com/zama-ai/sdk/commit/3861748d8fffd756cf76eab0dbc055f73e6181f5))
- **playwright:** drain in-flight route handlers before reverting chain state ([de35aab](https://github.com/zama-ai/sdk/commit/de35aabde4573ce91e7853dbc39cf64ee6d02620))
- **playwright:** use uniform 30s timeout for nextjs project ([d65cd82](https://github.com/zama-ai/sdk/commit/d65cd82b3120882b02f5bbf70a057635fe0f934c))
- **release:** remove registry-url to fix npm trusted publishing ([aa515ee](https://github.com/zama-ai/sdk/commit/aa515ee4329e83347049513aa1435f89d8a13df8))
- replace `< 2M` with prose in JSDoc to silence tsdoc-malformed-html-name ([2a777b4](https://github.com/zama-ai/sdk/commit/2a777b41ae140d177fe43a37072915044c1fde94))
- replace importScripts with fetch+eval in worker to fix MIME-type errors ([54dbee8](https://github.com/zama-ai/sdk/commit/54dbee8cd3d2f8dade1f4c2a66454ce6fc779a03))
- **sdk:** add /v2 path to mainnet relayer URL ([84978f1](https://github.com/zama-ai/sdk/commit/84978f1e737f60717237284b474d85c45212f7f3))
- **security:** resolve 3 high-severity Dependabot alerts ([#41](https://github.com/zama-ai/sdk/issues/41)) ([9c81b97](https://github.com/zama-ai/sdk/commit/9c81b979e2a0f312f1543604dcfd4c3299f30f3a)), closes [#3](https://github.com/zama-ai/sdk/issues/3) [#4](https://github.com/zama-ai/sdk/issues/4) [#2](https://github.com/zama-ai/sdk/issues/2)
- **security:** resolve CodeQL code scanning alerts ([#42](https://github.com/zama-ai/sdk/issues/42)) ([27d54b6](https://github.com/zama-ai/sdk/commit/27d54b6ca1148a2db114bad7748e39ac340cbd62))
- **test-components:** add non-null assertion for array index access ([7e3efec](https://github.com/zama-ai/sdk/commit/7e3efecb996536cbf2ae8500477a930c07441972))
- **test-nextjs:** correct theme.css import path in globals.css ([2b52c60](https://github.com/zama-ai/sdk/commit/2b52c602acc191c89c3748902011b28808e59050))
- **test-nextjs:** correct USDT contract address to match hardhat deployment ([3e40812](https://github.com/zama-ai/sdk/commit/3e40812f82a02ab9576cea8e76fbd822f1f74421))
- **test-nextjs:** replace CONTRACTS.confidentialToken with CONTRACTS.cUSDT ([8762b14](https://github.com/zama-ai/sdk/commit/8762b141be7d56c42130359fb53c53205e88da24))
- use real hardhat-deployed addresses, add missing transferBatcher approval ([#50](https://github.com/zama-ai/sdk/issues/50)) ([06c6428](https://github.com/zama-ai/sdk/commit/06c64286ca1e4a8b6d9cf0f3485bd530829b0eef))

### Performance Improvements

- speed up vitest by 40% ([#88](https://github.com/zama-ai/sdk/issues/88)) ([33a9b68](https://github.com/zama-ai/sdk/commit/33a9b68b6c86e2b176f78caca23c721884a1ef8b))

### Reverts

- remove premature localhost CDN validation & document balance cache ([a17f191](https://github.com/zama-ai/sdk/commit/a17f191f16155bb29d8e6bf42ce00554afe18c1b))

## [1.1.0-alpha.3](https://github.com/zama-ai/sdk/compare/v1.1.0-alpha.2...v1.1.0-alpha.3) (2026-03-12)

### Features

- **react-sdk:** audit improvements — consistent imports, optimistic shieldETH, error docs, mergeEnabled (Vibe Kanban) ([#100](https://github.com/zama-ai/sdk/issues/100)) ([d6efb4f](https://github.com/zama-ai/sdk/commit/d6efb4f76092f83078772cea463ad845c07b7f36))

## [1.1.0-alpha.2](https://github.com/zama-ai/sdk/compare/v1.1.0-alpha.1...v1.1.0-alpha.2) (2026-03-11)

## [1.1.0-alpha.1](https://github.com/zama-ai/sdk/compare/v1.0.1...v1.1.0-alpha.1) (2026-03-10)

### Features

- add activity feed, batch transfer, and resume unshield e2e tests ([0b05774](https://github.com/zama-ai/sdk/commit/0b05774be738da6b0051238fc6f867944c8d83b2))
- add cleartext fhEVM feature ([#51](https://github.com/zama-ai/sdk/issues/51)) ([f951673](https://github.com/zama-ai/sdk/commit/f951673a86e975c06dcd41527c5401c365a7d2d5))
- add wagmi v2 compatibility shim for useConnection/getConnection ([0741649](https://github.com/zama-ai/sdk/commit/0741649d6e984de6362d024cb7e1b5ebfb6db605))
- cache decrypted balances in storage to eliminate spinner on reload ([f90d649](https://github.com/zama-ai/sdk/commit/f90d6495d28aabcd2bf5e210a9cfe741cc10de1b))
- expose WASM thread pool option for RelayerWeb [SDK-10] ([#28](https://github.com/zama-ai/sdk/issues/28)) ([11dae99](https://github.com/zama-ai/sdk/commit/11dae99a2801378aca1d36dd2be64b061b039669))
- implement 10 SDK backlog items — types, hooks, callbacks, status tracking (Vibe Kanban) ([#57](https://github.com/zama-ai/sdk/issues/57)) ([b59e222](https://github.com/zama-ai/sdk/commit/b59e222fa522c7fd0e137b9be418eb59b8a1cc55)), closes [#ensureAllowance](https://github.com/zama-ai/sdk/issues/ensureAllowance)
- read-only signer mode & gitbook import audit ([#65](https://github.com/zama-ai/sdk/issues/65)) ([03366c2](https://github.com/zama-ai/sdk/commit/03366c265ed51e4e9fa86355196ca935a576d586))
- **sdk:** add configurable session TTL for wallet sessions [SDK-11] ([#56](https://github.com/zama-ai/sdk/issues/56)) ([f6655d0](https://github.com/zama-ai/sdk/commit/f6655d0376d20c87388db4a70653bd36e8b52c19)), closes [#hasLegacySignature](https://github.com/zama-ai/sdk/issues/hasLegacySignature)
- **sdk:** cleartext flat config refactor ([#78](https://github.com/zama-ai/sdk/issues/78)) ([b052bb9](https://github.com/zama-ai/sdk/commit/b052bb926c007c10dfccfd891a9ff995facc521d))
- session-scoped signatures & SDK API improvements [SDK-6] ([#25](https://github.com/zama-ai/sdk/issues/25)) ([116ae85](https://github.com/zama-ai/sdk/commit/116ae85a8d4c1a592563e6d5f3a1f65cabb7711f)), closes [CredentialsManager#sessionSignatures](https://github.com/zama-ai/CredentialsManager/issues/sessionSignatures) [#reSign](https://github.com/zama-ai/sdk/issues/reSign) [#storeKey](https://github.com/zama-ai/sdk/issues/storeKey) [#onEvent](https://github.com/zama-ai/sdk/issues/onEvent) [#lastChainId](https://github.com/zama-ai/sdk/issues/lastChainId) [#unsubscribeSigner](https://github.com/zama-ai/sdk/issues/unsubscribeSigner)
- **test-components:** add 11 shared form/panel components ([28a29c2](https://github.com/zama-ai/sdk/commit/28a29c2a5ad14de175b803d21f4f9c08bac1cb9f))
- **test-components:** add shared responsive sidebar nav ([ded5823](https://github.com/zama-ai/sdk/commit/ded582358c5a87cc2540d1e19a4de2f94d521e52))
- **test-components:** add token-table with framework-agnostic LinkComponent prop ([df48d0f](https://github.com/zama-ai/sdk/commit/df48d0fd717cc70d11e5b3a5bab783206fc37fb2))
- **test-components:** scaffold shared test components package ([3ff61a9](https://github.com/zama-ai/sdk/commit/3ff61a957fd8166825b797530d0c8c45255b7f39))
- **test-vite:** add React Router, Tailwind CSS, and extract pages ([8c8c2fa](https://github.com/zama-ai/sdk/commit/8c8c2fa4a518ebc48f76cf5a54ce4be67e96e7b5))
- **test-vite:** migrate to rolldown-vite ([7488eef](https://github.com/zama-ai/sdk/commit/7488eefcb0ba917e50f599d883a49e00fd1cd008))

### Bug Fixes

- add `viem` as dep of sdk, fix examples ([#74](https://github.com/zama-ai/sdk/issues/74)) ([3cf92cd](https://github.com/zama-ai/sdk/commit/3cf92cd8bb69d1188530e49fd9dbf77ab62c13da))
- address integrator friction — gas limits, worker IIFE, CDN localhost, StrictMode restart, Sepolia /v2 ([a18079c](https://github.com/zama-ai/sdk/commit/a18079c8a766db5ee9e730a8d2513ed76115315a))
- **ci:** add Vite build step before running e2e tests ([66ee3d8](https://github.com/zama-ai/sdk/commit/66ee3d8b453a23ddee374eed9ea3a0ad605f4864))
- **deps:** pin minimatch to 10.2.4 to resolve ReDoS vulnerabilities ([#69](https://github.com/zama-ai/sdk/issues/69)) ([3861748](https://github.com/zama-ai/sdk/commit/3861748d8fffd756cf76eab0dbc055f73e6181f5))
- **playwright:** drain in-flight route handlers before reverting chain state ([de35aab](https://github.com/zama-ai/sdk/commit/de35aabde4573ce91e7853dbc39cf64ee6d02620))
- **playwright:** use uniform 30s timeout for nextjs project ([d65cd82](https://github.com/zama-ai/sdk/commit/d65cd82b3120882b02f5bbf70a057635fe0f934c))
- **release:** remove registry-url to fix npm trusted publishing ([aa515ee](https://github.com/zama-ai/sdk/commit/aa515ee4329e83347049513aa1435f89d8a13df8))
- replace `< 2M` with prose in JSDoc to silence tsdoc-malformed-html-name ([2a777b4](https://github.com/zama-ai/sdk/commit/2a777b41ae140d177fe43a37072915044c1fde94))
- replace importScripts with fetch+eval in worker to fix MIME-type errors ([54dbee8](https://github.com/zama-ai/sdk/commit/54dbee8cd3d2f8dade1f4c2a66454ce6fc779a03))
- **sdk:** add /v2 path to mainnet relayer URL ([84978f1](https://github.com/zama-ai/sdk/commit/84978f1e737f60717237284b474d85c45212f7f3))
- **security:** resolve 3 high-severity Dependabot alerts ([#41](https://github.com/zama-ai/sdk/issues/41)) ([9c81b97](https://github.com/zama-ai/sdk/commit/9c81b979e2a0f312f1543604dcfd4c3299f30f3a)), closes [#3](https://github.com/zama-ai/sdk/issues/3) [#4](https://github.com/zama-ai/sdk/issues/4) [#2](https://github.com/zama-ai/sdk/issues/2)
- **security:** resolve CodeQL code scanning alerts ([#42](https://github.com/zama-ai/sdk/issues/42)) ([27d54b6](https://github.com/zama-ai/sdk/commit/27d54b6ca1148a2db114bad7748e39ac340cbd62))
- **test-components:** add non-null assertion for array index access ([7e3efec](https://github.com/zama-ai/sdk/commit/7e3efecb996536cbf2ae8500477a930c07441972))
- **test-nextjs:** correct theme.css import path in globals.css ([2b52c60](https://github.com/zama-ai/sdk/commit/2b52c602acc191c89c3748902011b28808e59050))
- **test-nextjs:** correct USDT contract address to match hardhat deployment ([3e40812](https://github.com/zama-ai/sdk/commit/3e40812f82a02ab9576cea8e76fbd822f1f74421))
- **test-nextjs:** replace CONTRACTS.confidentialToken with CONTRACTS.cUSDT ([8762b14](https://github.com/zama-ai/sdk/commit/8762b141be7d56c42130359fb53c53205e88da24))
- use real hardhat-deployed addresses, add missing transferBatcher approval ([#50](https://github.com/zama-ai/sdk/issues/50)) ([06c6428](https://github.com/zama-ai/sdk/commit/06c64286ca1e4a8b6d9cf0f3485bd530829b0eef))

### Performance Improvements

- speed up vitest by 40% ([#88](https://github.com/zama-ai/sdk/issues/88)) ([33a9b68](https://github.com/zama-ai/sdk/commit/33a9b68b6c86e2b176f78caca23c721884a1ef8b))

### Reverts

- remove premature localhost CDN validation & document balance cache ([a17f191](https://github.com/zama-ai/sdk/commit/a17f191f16155bb29d8e6bf42ce00554afe18c1b))

## [1.0.0-alpha.20](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.19...v1.0.0-alpha.20) (2026-03-10)

### Features

- **sdk:** cleartext flat config refactor ([#78](https://github.com/zama-ai/sdk/issues/78)) ([b052bb9](https://github.com/zama-ai/sdk/commit/b052bb926c007c10dfccfd891a9ff995facc521d))

## [1.0.0-alpha.19](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.18...v1.0.0-alpha.19) (2026-03-10)

## [1.0.0-alpha.18](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.17...v1.0.0-alpha.18) (2026-03-10)

### Performance Improvements

- speed up vitest by 40% ([#88](https://github.com/zama-ai/sdk/issues/88)) ([33a9b68](https://github.com/zama-ai/sdk/commit/33a9b68b6c86e2b176f78caca23c721884a1ef8b))

## [1.0.0-alpha.17](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.16...v1.0.0-alpha.17) (2026-03-09)

### Bug Fixes

- add `viem` as dep of sdk, fix examples ([#74](https://github.com/zama-ai/sdk/issues/74)) ([3cf92cd](https://github.com/zama-ai/sdk/commit/3cf92cd8bb69d1188530e49fd9dbf77ab62c13da))

## [1.0.1](https://github.com/zama-ai/sdk/compare/v1.0.0...v1.0.1) (2026-03-09)

### Bug Fixes

- **release:** Trigger release ([19d079a](https://github.com/zama-ai/sdk/commit/19d079ae9f108f531892151c2612b150ff505e8a))

## 1.0.0 (2026-03-09)

### Features

- add activity feed, batch transfer, and resume unshield e2e tests ([c1d95b5](https://github.com/zama-ai/sdk/commit/c1d95b517a320ee098da15b4e4c76fbb31d85f8e))
- add API key auth and mainnet support to examples ([189f6c1](https://github.com/zama-ai/sdk/commit/189f6c1b06d3dcbe82d38b4575cf0c27b24999fc))
- add CDN URL validation and simplify worker global scope typing ([b1f8362](https://github.com/zama-ai/sdk/commit/b1f8362a770f1628d589722522f55fe7604230d7))
- add cleartext fhEVM feature ([#51](https://github.com/zama-ai/sdk/issues/51)) ([24e00bf](https://github.com/zama-ai/sdk/commit/24e00bf63cc22ab390b29895a49e8e489793d6b8))
- add CredentialsLocked/Unlocked events ([dd14c06](https://github.com/zama-ai/sdk/commit/dd14c0654bffb33aa8d116d2f65aa33cb58562e1))
- add E2E test app with Playwright tests and CI pipeline ([e0b316f](https://github.com/zama-ai/sdk/commit/e0b316f4f4b2b09a6451230828bf95675446dd36))
- add E2E tests for approve, transfer-from, unshield-all, unwrap, FHE relayer, and wrapper discovery hooks ([a242d7a](https://github.com/zama-ai/sdk/commit/a242d7ac64b3ba14d379df14d0d73271301e0fd0))
- add example projects and make EthersSigner accept BrowserProvider ([2690388](https://github.com/zama-ai/sdk/commit/26903888b8cfca5f32d8ae0c8c71e91a271bc7c3))
- add GenericLogger for worker observability and improve hook docs ([10ddc15](https://github.com/zama-ai/sdk/commit/10ddc15cbdc8f06b7e83b6b506ebbee37c2c1ae3))
- add Hex type, missing hooks, DX improvements, and bug fixes ([9db28b1](https://github.com/zama-ai/sdk/commit/9db28b18bddec8648f3f02fabd692fa03e1d3015))
- add Hex type, wagmi suspense hooks, error tests, and community docs ([3c68206](https://github.com/zama-ai/sdk/commit/3c682064497d1f5bc535fd50bfac617488e741b2))
- add lazy chain ID resolution and auto re-init on chain switch ([0dca351](https://github.com/zama-ai/sdk/commit/0dca351b1168afb1d1cca6f225e7b58ad0b16392))
- add lock/unlock/isUnlocked API for session signature management ([bde2896](https://github.com/zama-ai/sdk/commit/bde289655ae93ae12703f2405e118e4f376efa4d))
- add maxConcurrency option to batch decrypt and event emission tests ([c4cfc29](https://github.com/zama-ai/sdk/commit/c4cfc29552111d158eaf870257b8bdaa22ec7b07))
- add NodeWorkerPool with least-connections scheduling ([2e9ec8c](https://github.com/zama-ai/sdk/commit/2e9ec8c4fca3f76f05965f5516bbd9ff1c8d0f1f))
- add PR coverage reporting and bump thresholds to 80% ([fd8833b](https://github.com/zama-ai/sdk/commit/fd8833b17ff6fc57a3b672ec8dd48ab6819a61a5))
- add Suspense variants for token metadata, approval, allowance, and wrapper discovery hooks ([a93b25c](https://github.com/zama-ai/sdk/commit/a93b25cacdb85dcece3b5d07d7704e724b1ff225))
- add useBalanceOf hook, security config, and fix E2E integrity check ([a072f17](https://github.com/zama-ai/sdk/commit/a072f17e67449919bd04721bb85438c0f4025093))
- add wagmi v2 compatibility shim for useConnection/getConnection ([2cc9418](https://github.com/zama-ai/sdk/commit/2cc94183dad4dde5fac53afda661bbd2b1ac3720))
- cache decrypted balances in storage to eliminate spinner on reload ([3a9ca4e](https://github.com/zama-ai/sdk/commit/3a9ca4e8cc2bca25af9f89040c60cc95ba5052fb))
- expose WASM thread pool option for RelayerWeb [SDK-10] ([#28](https://github.com/zama-ai/sdk/issues/28)) ([5f1362b](https://github.com/zama-ai/sdk/commit/5f1362bd44bfecc7b0df112290da1feba1ef8c78))
- implement 10 SDK backlog items — types, hooks, callbacks, status tracking (Vibe Kanban) ([#57](https://github.com/zama-ai/sdk/issues/57)) ([71d78f0](https://github.com/zama-ai/sdk/commit/71d78f0c3cd47181f860be5832fad356147d16bd)), closes [#ensureAllowance](https://github.com/zama-ai/sdk/issues/ensureAllowance)
- improve wallet compatibility, error handling, and SDK robustness ([5dcbe4d](https://github.com/zama-ai/sdk/commit/5dcbe4d154e7fd91b2e7acdcc0a0f1d9a9d4aaf7))
- initialize token-sdk monorepo with source packages ([d5e1180](https://github.com/zama-ai/sdk/commit/d5e1180ed8f52125d7291c2cd8ab0940cd8bc6a1))
- **react-sdk:** add query/mutation options factory exports ([f00e67e](https://github.com/zama-ai/sdk/commit/f00e67e0d6f1bbc11c85e200bf198ffbfc99c5fa))
- read-only signer mode & gitbook import audit ([#65](https://github.com/zama-ai/sdk/issues/65)) ([d3ab112](https://github.com/zama-ai/sdk/commit/d3ab1121c01e22bd2163ed0d23a3b55f47cb6b94))
- SDK API improvements [SDK-4] ([#19](https://github.com/zama-ai/sdk/issues/19)) ([7b77999](https://github.com/zama-ai/sdk/commit/7b77999347fd8ab5683450a245094c022e7a3ee7))
- **sdk:** add configurable session TTL for wallet sessions [SDK-11] ([#56](https://github.com/zama-ai/sdk/issues/56)) ([791806c](https://github.com/zama-ai/sdk/commit/791806c6878bb55357df948fb0c896e91a749850)), closes [#hasLegacySignature](https://github.com/zama-ai/sdk/issues/hasLegacySignature)
- session-scoped signatures & SDK API improvements [SDK-6] ([#25](https://github.com/zama-ai/sdk/issues/25)) ([70374b1](https://github.com/zama-ai/sdk/commit/70374b11f4396130738f9abdad7a1833609dac14)), closes [CredentialsManager#sessionSignatures](https://github.com/zama-ai/CredentialsManager/issues/sessionSignatures) [#reSign](https://github.com/zama-ai/sdk/issues/reSign) [#storeKey](https://github.com/zama-ai/sdk/issues/storeKey) [#onEvent](https://github.com/zama-ai/sdk/issues/onEvent) [#lastChainId](https://github.com/zama-ai/sdk/issues/lastChainId) [#unsubscribeSigner](https://github.com/zama-ai/sdk/issues/unsubscribeSigner)
- session-scoped signatures with re-sign flow and legacy migration ([9eeb55e](https://github.com/zama-ai/sdk/commit/9eeb55e31009c3cf8f47af43f8f881c2ba36cc52))
- **test-components:** add 11 shared form/panel components ([f3030b4](https://github.com/zama-ai/sdk/commit/f3030b40bc8c043df0c3eec0ed92023ff79a723f))
- **test-components:** add shared responsive sidebar nav ([64cefdf](https://github.com/zama-ai/sdk/commit/64cefdf12ef1b1d02e4e52333524b202ec15c3f0))
- **test-components:** add token-table with framework-agnostic LinkComponent prop ([b0bb322](https://github.com/zama-ai/sdk/commit/b0bb3223bc351a07aa724ec04439c8ab18747bbc))
- **test-components:** scaffold shared test components package ([cef03bb](https://github.com/zama-ai/sdk/commit/cef03bb83cf2606a5740adcf907e7c5b4d729b2c))
- **test-vite:** add React Router, Tailwind CSS, and extract pages ([ab749a8](https://github.com/zama-ai/sdk/commit/ab749a8b46e6b04a563567bb751a5284b7dd0c0b))
- **test-vite:** migrate to rolldown-vite ([f2a451a](https://github.com/zama-ai/sdk/commit/f2a451a1a43f3c89f8d871546357a19f3de2f349))
- **token-react-sdk:** add tsup build config and npm exports ([6658c7a](https://github.com/zama-ai/sdk/commit/6658c7a0ab76becf4e8b6d195f499a8ee365735f))
- **token-sdk:** add tsup build config and npm exports ([82e9311](https://github.com/zama-ai/sdk/commit/82e931183efbbfd1564558fe0080b75ace6d1dec))

### Bug Fixes

- address integrator friction — gas limits, worker IIFE, CDN localhost, StrictMode restart, Sepolia /v2 ([38518a1](https://github.com/zama-ai/sdk/commit/38518a12f68a3cb5890d5368f0402b920f8f3ac0))
- CI hardening, worker init dedup, mutation hooks, RelayerNode re-export ([1cfd393](https://github.com/zama-ai/sdk/commit/1cfd393a111efc8a6931e3269f32b39cf62efca8))
- **ci:** add Vite build step before running e2e tests ([bba344f](https://github.com/zama-ai/sdk/commit/bba344f4f57a1da45f604807884ca2e24c9d1277))
- **ci:** disable submodule checkout for vitest workflow to fix Dependabot PRs ([bb049b4](https://github.com/zama-ai/sdk/commit/bb049b45954c4ebfa900dccca1f71ce15238cecf))
- clear() also clears session signature, isExpired works without session ([768bef7](https://github.com/zama-ai/sdk/commit/768bef7b5d2c7b1184778f881caa16ecb0b84fc8))
- correct balanceOf log from "Confidential" to "Decrypted" ([c130a3b](https://github.com/zama-ai/sdk/commit/c130a3bae7e7eab4942571dc3d4df2ccdb9906a8))
- correct README inaccuracies — error class names, peer deps, pnpm version ([5fdebf6](https://github.com/zama-ai/sdk/commit/5fdebf6b05f2a579f8d60f69432051a4f4a23f07))
- **deps:** pin minimatch to 10.2.4 to resolve ReDoS vulnerabilities ([#69](https://github.com/zama-ai/sdk/issues/69)) ([9161806](https://github.com/zama-ai/sdk/commit/91618065e080ef309e2247c4b0d35854115c913e))
- **e2e:** increase Hardhat webServer timeout to prevent CI flake ([4ecf80b](https://github.com/zama-ai/sdk/commit/4ecf80b166b5f2802023e0acfa7db80e2f9ed642))
- **e2e:** remove explicit webServer timeouts to use Playwright defaults ([a93b1bd](https://github.com/zama-ai/sdk/commit/a93b1bd1728953aaf345a3c1b1ae19cea16465f7))
- ensure "use client" directive survives bundling with code splitting ([159f0fa](https://github.com/zama-ai/sdk/commit/159f0fa9f8bf6054b7ca22250b86fbf9543761ef))
- move prepare build to root where tsup is available ([5ca49ec](https://github.com/zama-ai/sdk/commit/5ca49ec1b9b80db980288025a676c78354675cb5))
- **playwright:** drain in-flight route handlers before reverting chain state ([d7d1fee](https://github.com/zama-ai/sdk/commit/d7d1fee69e2af7e963110218e7b1894a45fe66f7))
- **playwright:** use uniform 30s timeout for nextjs project ([b864b5e](https://github.com/zama-ai/sdk/commit/b864b5e84bd55042c1fa6a68c3e636b4d91576bf))
- preserve address case to satisfy relayer SDK checksum validation ([bb13aab](https://github.com/zama-ai/sdk/commit/bb13aab83781807e47adcfc9d0ce42a2d2908e6a))
- production hardening — strict types, security, retry logic, CI pinning ([93f627d](https://github.com/zama-ai/sdk/commit/93f627de6813e810026db70c5153cd9505371af6))
- production hardening — worker leaks, race conditions, error codes ([7fdb749](https://github.com/zama-ai/sdk/commit/7fdb7493a818f9babc0f7d2c5950f26b83b7fba2))
- production readiness — license, source maps, type safety, error handling ([8381634](https://github.com/zama-ai/sdk/commit/83816342b3137922465107298cec021b7b6e9b6c))
- race conditions, worker crash recovery, and query key stability ([5908e6e](https://github.com/zama-ai/sdk/commit/5908e6ea024ebd9842dd0759ff8d8dfb80f6f656))
- race conditions, worker init safety, and defensive hardening ([dc369de](https://github.com/zama-ai/sdk/commit/dc369de8577c8cdaadfd3ef61d1354e3059d3d1e)), closes [#worker](https://github.com/zama-ai/sdk/issues/worker)
- **react-sdk:** invalidate wagmi useBalance cache on unshield/finalize ([7af63b2](https://github.com/zama-ai/sdk/commit/7af63b2d7fafc49fb3c830b2bd978b9ae7102c4d))
- **react-sdk:** replace unsafe casts, fix fee hooks signer access, add test coverage ([6c0a13f](https://github.com/zama-ai/sdk/commit/6c0a13f86730fa2e85e84a8318cf3c8ec298ce22))
- **react-sdk:** use broad balanceOf predicate instead of address-scoped ([6488a7d](https://github.com/zama-ai/sdk/commit/6488a7d0a0cefb832809bf2a6d92ef80ca3a8fb0))
- **react-sdk:** use predicate-based wagmi balanceOf cache invalidation ([5a57077](https://github.com/zama-ai/sdk/commit/5a570772946d05224d7f353bb6ee14e831177ff0))
- relax wagmi peer dependency to >=2 for v2 compatibility ([d89aef8](https://github.com/zama-ai/sdk/commit/d89aef84eeedd9c676f45f49ba43591f2787e569))
- remove Node.js-only RelayerNode re-export from react-sdk ([8fbe902](https://github.com/zama-ai/sdk/commit/8fbe902bf8666a7363c1585b8d802d494b8d5efe))
- Remove remaining token-sdk references ([46b40b8](https://github.com/zama-ai/sdk/commit/46b40b8ab0f9cb56bb8616dc3639e289980d0534))
- replace `< 2M` with prose in JSDoc to silence tsdoc-malformed-html-name ([84a2344](https://github.com/zama-ai/sdk/commit/84a2344b82f43234d97f6c0ed83e257b29c80908))
- replace importScripts with fetch+eval in worker to fix MIME-type errors ([3e05c86](https://github.com/zama-ai/sdk/commit/3e05c86d0e137fee8bde0f5309760af607be3b0a))
- **sdk:** add /v2 path to mainnet relayer URL ([6d5f281](https://github.com/zama-ai/sdk/commit/6d5f281238e1ef8c6451ea5435560ebea7cbbd5c))
- **security:** resolve 3 high-severity Dependabot alerts ([#41](https://github.com/zama-ai/sdk/issues/41)) ([8f824c2](https://github.com/zama-ai/sdk/commit/8f824c2d932562bb98600cae73146797c5037e9e)), closes [#3](https://github.com/zama-ai/sdk/issues/3) [#4](https://github.com/zama-ai/sdk/issues/4) [#2](https://github.com/zama-ai/sdk/issues/2)
- **security:** resolve CodeQL code scanning alerts ([#42](https://github.com/zama-ai/sdk/issues/42)) ([46da756](https://github.com/zama-ai/sdk/commit/46da756873e97e36b00b7d0d1ef76315ccc3c593))
- strip EIP712Domain from signer types and re-key balance Map by original addresses ([0d0b8e4](https://github.com/zama-ai/sdk/commit/0d0b8e439adca2c72980a5525e641bec4990a224))
- **test-components:** add non-null assertion for array index access ([66d4187](https://github.com/zama-ai/sdk/commit/66d4187e6936d9e975b8cc2a94418ca295cfa720))
- **test-nextjs:** correct theme.css import path in globals.css ([cbec13f](https://github.com/zama-ai/sdk/commit/cbec13fff18801786729e7cdf26896ce84e677e1))
- **test-nextjs:** correct USDT contract address to match hardhat deployment ([48d596f](https://github.com/zama-ai/sdk/commit/48d596f412b08c865e88597d1b878fc555cefaa7))
- **test-nextjs:** replace CONTRACTS.confidentialToken with CONTRACTS.cUSDT ([012ad6f](https://github.com/zama-ai/sdk/commit/012ad6f990a1bc0a1b802c2ab8f1c577b929d537))
- type safety, error handling, and query stability improvements ([40cb140](https://github.com/zama-ai/sdk/commit/40cb14033103dbdb290e63d5380a79135dcea19c)), closes [NodeWorkerPool#dispatch](https://github.com/zama-ai/NodeWorkerPool/issues/dispatch)
- unwrap error granularity, cache reuse, and defensive hardening ([ba88c32](https://github.com/zama-ai/sdk/commit/ba88c325108d6c67309d123ee3d9d827c9776c74)), closes [#ensureAllowance](https://github.com/zama-ai/sdk/issues/ensureAllowance)
- use blob URL for worker script loading with extension fallback ([a5e3cc0](https://github.com/zama-ai/sdk/commit/a5e3cc0a0c417bb6922c146db3a0c4e8e7c9362b))
- use real hardhat-deployed addresses, add missing transferBatcher approval ([#50](https://github.com/zama-ai/sdk/issues/50)) ([5881423](https://github.com/zama-ai/sdk/commit/58814236645fddc613ac8dca703e176bd963d73c))
- use SUBMODULE_TOKEN for private submodule checkout in CI ([66cda4a](https://github.com/zama-ai/sdk/commit/66cda4a9d5434379cc346622474628550f258b5a))
- worker crash safety, concurrency guards, and query key consistency ([3259942](https://github.com/zama-ai/sdk/commit/32599426bb6985d9ae392af23bc9dc9291551363))

### Reverts

- remove premature localhost CDN validation & document balance cache ([af2ca7c](https://github.com/zama-ai/sdk/commit/af2ca7ce64a8ba775306390b5baf0252fe28ac31))

## [1.0.0-alpha.16](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.15...v1.0.0-alpha.16) (2026-03-06)

## [1.0.0-alpha.15](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.14...v1.0.0-alpha.15) (2026-03-06)

## [1.0.0-alpha.14](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.13...v1.0.0-alpha.14) (2026-03-06)

## [1.0.0-alpha.13](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.12...v1.0.0-alpha.13) (2026-03-06)

### Bug Fixes

- **deps:** pin minimatch to 10.2.4 to resolve ReDoS vulnerabilities ([#69](https://github.com/zama-ai/sdk/issues/69)) ([3861748](https://github.com/zama-ai/sdk/commit/3861748d8fffd756cf76eab0dbc055f73e6181f5))

## [1.0.0-alpha.12](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.11...v1.0.0-alpha.12) (2026-03-06)

### Features

- read-only signer mode & gitbook import audit ([#65](https://github.com/zama-ai/sdk/issues/65)) ([03366c2](https://github.com/zama-ai/sdk/commit/03366c265ed51e4e9fa86355196ca935a576d586))

## [1.0.0-alpha.11](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.10...v1.0.0-alpha.11) (2026-03-06)

### Features

- **sdk:** add configurable session TTL for wallet sessions [SDK-11] ([#56](https://github.com/zama-ai/sdk/issues/56)) ([f6655d0](https://github.com/zama-ai/sdk/commit/f6655d0376d20c87388db4a70653bd36e8b52c19)), closes [#hasLegacySignature](https://github.com/zama-ai/sdk/issues/hasLegacySignature)

## [1.0.0-alpha.10](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.9...v1.0.0-alpha.10) (2026-03-06)

### Features

- add cleartext fhEVM feature ([#51](https://github.com/zama-ai/sdk/issues/51)) ([f951673](https://github.com/zama-ai/sdk/commit/f951673a86e975c06dcd41527c5401c365a7d2d5))

## [1.0.0-alpha.9](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.8...v1.0.0-alpha.9) (2026-03-06)

### Bug Fixes

- **release:** remove registry-url to fix npm trusted publishing ([aa515ee](https://github.com/zama-ai/sdk/commit/aa515ee4329e83347049513aa1435f89d8a13df8))

## [1.0.0-alpha.8](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.7...v1.0.0-alpha.8) (2026-03-05)

### Features

- expose WASM thread pool option for RelayerWeb [SDK-10] ([#28](https://github.com/zama-ai/sdk/issues/28)) ([11dae99](https://github.com/zama-ai/sdk/commit/11dae99a2801378aca1d36dd2be64b061b039669))
- implement 10 SDK backlog items — types, hooks, callbacks, status tracking (Vibe Kanban) ([#57](https://github.com/zama-ai/sdk/issues/57)) ([b59e222](https://github.com/zama-ai/sdk/commit/b59e222fa522c7fd0e137b9be418eb59b8a1cc55)), closes [#ensureAllowance](https://github.com/zama-ai/sdk/issues/ensureAllowance)
- session-scoped signatures & SDK API improvements [SDK-6] ([#25](https://github.com/zama-ai/sdk/issues/25)) ([116ae85](https://github.com/zama-ai/sdk/commit/116ae85a8d4c1a592563e6d5f3a1f65cabb7711f)), closes [CredentialsManager#sessionSignatures](https://github.com/zama-ai/CredentialsManager/issues/sessionSignatures) [#reSign](https://github.com/zama-ai/sdk/issues/reSign) [#storeKey](https://github.com/zama-ai/sdk/issues/storeKey) [#onEvent](https://github.com/zama-ai/sdk/issues/onEvent) [#lastChainId](https://github.com/zama-ai/sdk/issues/lastChainId) [#unsubscribeSigner](https://github.com/zama-ai/sdk/issues/unsubscribeSigner)

### Bug Fixes

- use real hardhat-deployed addresses, add missing transferBatcher approval ([#50](https://github.com/zama-ai/sdk/issues/50)) ([06c6428](https://github.com/zama-ai/sdk/commit/06c64286ca1e4a8b6d9cf0f3485bd530829b0eef))

## 1.0.0-alpha.1 (2026-03-05)

### Features

- add activity feed, batch transfer, and resume unshield e2e tests ([0b05774](https://github.com/zama-ai/sdk/commit/0b05774be738da6b0051238fc6f867944c8d83b2))
- add API key auth and mainnet support to examples ([189f6c1](https://github.com/zama-ai/sdk/commit/189f6c1b06d3dcbe82d38b4575cf0c27b24999fc))
- add CDN URL validation and simplify worker global scope typing ([b1f8362](https://github.com/zama-ai/sdk/commit/b1f8362a770f1628d589722522f55fe7604230d7))
- add CredentialsLocked/Unlocked events ([dd14c06](https://github.com/zama-ai/sdk/commit/dd14c0654bffb33aa8d116d2f65aa33cb58562e1))
- add E2E test app with Playwright tests and CI pipeline ([e0b316f](https://github.com/zama-ai/sdk/commit/e0b316f4f4b2b09a6451230828bf95675446dd36))
- add E2E tests for approve, transfer-from, unshield-all, unwrap, FHE relayer, and wrapper discovery hooks ([a242d7a](https://github.com/zama-ai/sdk/commit/a242d7ac64b3ba14d379df14d0d73271301e0fd0))
- add example projects and make EthersSigner accept BrowserProvider ([2690388](https://github.com/zama-ai/sdk/commit/26903888b8cfca5f32d8ae0c8c71e91a271bc7c3))
- add GenericLogger for worker observability and improve hook docs ([10ddc15](https://github.com/zama-ai/sdk/commit/10ddc15cbdc8f06b7e83b6b506ebbee37c2c1ae3))
- add Hex type, missing hooks, DX improvements, and bug fixes ([9db28b1](https://github.com/zama-ai/sdk/commit/9db28b18bddec8648f3f02fabd692fa03e1d3015))
- add Hex type, wagmi suspense hooks, error tests, and community docs ([3c68206](https://github.com/zama-ai/sdk/commit/3c682064497d1f5bc535fd50bfac617488e741b2))
- add lazy chain ID resolution and auto re-init on chain switch ([0dca351](https://github.com/zama-ai/sdk/commit/0dca351b1168afb1d1cca6f225e7b58ad0b16392))
- add lock/unlock/isUnlocked API for session signature management ([bde2896](https://github.com/zama-ai/sdk/commit/bde289655ae93ae12703f2405e118e4f376efa4d))
- add maxConcurrency option to batch decrypt and event emission tests ([c4cfc29](https://github.com/zama-ai/sdk/commit/c4cfc29552111d158eaf870257b8bdaa22ec7b07))
- add NodeWorkerPool with least-connections scheduling ([2e9ec8c](https://github.com/zama-ai/sdk/commit/2e9ec8c4fca3f76f05965f5516bbd9ff1c8d0f1f))
- add PR coverage reporting and bump thresholds to 80% ([fd8833b](https://github.com/zama-ai/sdk/commit/fd8833b17ff6fc57a3b672ec8dd48ab6819a61a5))
- add Suspense variants for token metadata, approval, allowance, and wrapper discovery hooks ([a93b25c](https://github.com/zama-ai/sdk/commit/a93b25cacdb85dcece3b5d07d7704e724b1ff225))
- add useBalanceOf hook, security config, and fix E2E integrity check ([a072f17](https://github.com/zama-ai/sdk/commit/a072f17e67449919bd04721bb85438c0f4025093))
- add wagmi v2 compatibility shim for useConnection/getConnection ([0741649](https://github.com/zama-ai/sdk/commit/0741649d6e984de6362d024cb7e1b5ebfb6db605))
- cache decrypted balances in storage to eliminate spinner on reload ([f90d649](https://github.com/zama-ai/sdk/commit/f90d6495d28aabcd2bf5e210a9cfe741cc10de1b))
- expose WASM thread pool option for RelayerWeb [SDK-10] ([#28](https://github.com/zama-ai/sdk/issues/28)) ([11dae99](https://github.com/zama-ai/sdk/commit/11dae99a2801378aca1d36dd2be64b061b039669))
- implement 10 SDK backlog items — types, hooks, callbacks, status tracking (Vibe Kanban) ([#57](https://github.com/zama-ai/sdk/issues/57)) ([b59e222](https://github.com/zama-ai/sdk/commit/b59e222fa522c7fd0e137b9be418eb59b8a1cc55)), closes [#ensureAllowance](https://github.com/zama-ai/sdk/issues/ensureAllowance)
- improve wallet compatibility, error handling, and SDK robustness ([5dcbe4d](https://github.com/zama-ai/sdk/commit/5dcbe4d154e7fd91b2e7acdcc0a0f1d9a9d4aaf7))
- initialize token-sdk monorepo with source packages ([d5e1180](https://github.com/zama-ai/sdk/commit/d5e1180ed8f52125d7291c2cd8ab0940cd8bc6a1))
- **react-sdk:** add query/mutation options factory exports ([f00e67e](https://github.com/zama-ai/sdk/commit/f00e67e0d6f1bbc11c85e200bf198ffbfc99c5fa))
- SDK API improvements [SDK-4] ([#19](https://github.com/zama-ai/sdk/issues/19)) ([7b77999](https://github.com/zama-ai/sdk/commit/7b77999347fd8ab5683450a245094c022e7a3ee7))
- session-scoped signatures & SDK API improvements [SDK-6] ([#25](https://github.com/zama-ai/sdk/issues/25)) ([116ae85](https://github.com/zama-ai/sdk/commit/116ae85a8d4c1a592563e6d5f3a1f65cabb7711f)), closes [CredentialsManager#sessionSignatures](https://github.com/zama-ai/CredentialsManager/issues/sessionSignatures) [#reSign](https://github.com/zama-ai/sdk/issues/reSign) [#storeKey](https://github.com/zama-ai/sdk/issues/storeKey) [#onEvent](https://github.com/zama-ai/sdk/issues/onEvent) [#lastChainId](https://github.com/zama-ai/sdk/issues/lastChainId) [#unsubscribeSigner](https://github.com/zama-ai/sdk/issues/unsubscribeSigner)
- session-scoped signatures with re-sign flow and legacy migration ([9eeb55e](https://github.com/zama-ai/sdk/commit/9eeb55e31009c3cf8f47af43f8f881c2ba36cc52))
- **test-components:** add 11 shared form/panel components ([28a29c2](https://github.com/zama-ai/sdk/commit/28a29c2a5ad14de175b803d21f4f9c08bac1cb9f))
- **test-components:** add shared responsive sidebar nav ([ded5823](https://github.com/zama-ai/sdk/commit/ded582358c5a87cc2540d1e19a4de2f94d521e52))
- **test-components:** add token-table with framework-agnostic LinkComponent prop ([df48d0f](https://github.com/zama-ai/sdk/commit/df48d0fd717cc70d11e5b3a5bab783206fc37fb2))
- **test-components:** scaffold shared test components package ([3ff61a9](https://github.com/zama-ai/sdk/commit/3ff61a957fd8166825b797530d0c8c45255b7f39))
- **test-vite:** add React Router, Tailwind CSS, and extract pages ([8c8c2fa](https://github.com/zama-ai/sdk/commit/8c8c2fa4a518ebc48f76cf5a54ce4be67e96e7b5))
- **test-vite:** migrate to rolldown-vite ([7488eef](https://github.com/zama-ai/sdk/commit/7488eefcb0ba917e50f599d883a49e00fd1cd008))
- **token-react-sdk:** add tsup build config and npm exports ([6658c7a](https://github.com/zama-ai/sdk/commit/6658c7a0ab76becf4e8b6d195f499a8ee365735f))
- **token-sdk:** add tsup build config and npm exports ([82e9311](https://github.com/zama-ai/sdk/commit/82e931183efbbfd1564558fe0080b75ace6d1dec))

### Bug Fixes

- address integrator friction — gas limits, worker IIFE, CDN localhost, StrictMode restart, Sepolia /v2 ([a18079c](https://github.com/zama-ai/sdk/commit/a18079c8a766db5ee9e730a8d2513ed76115315a))
- CI hardening, worker init dedup, mutation hooks, RelayerNode re-export ([1cfd393](https://github.com/zama-ai/sdk/commit/1cfd393a111efc8a6931e3269f32b39cf62efca8))
- **ci:** add Vite build step before running e2e tests ([66ee3d8](https://github.com/zama-ai/sdk/commit/66ee3d8b453a23ddee374eed9ea3a0ad605f4864))
- **ci:** disable submodule checkout for vitest workflow to fix Dependabot PRs ([bb049b4](https://github.com/zama-ai/sdk/commit/bb049b45954c4ebfa900dccca1f71ce15238cecf))
- clear() also clears session signature, isExpired works without session ([768bef7](https://github.com/zama-ai/sdk/commit/768bef7b5d2c7b1184778f881caa16ecb0b84fc8))
- correct balanceOf log from "Confidential" to "Decrypted" ([c130a3b](https://github.com/zama-ai/sdk/commit/c130a3bae7e7eab4942571dc3d4df2ccdb9906a8))
- correct README inaccuracies — error class names, peer deps, pnpm version ([5fdebf6](https://github.com/zama-ai/sdk/commit/5fdebf6b05f2a579f8d60f69432051a4f4a23f07))
- **e2e:** increase Hardhat webServer timeout to prevent CI flake ([4ecf80b](https://github.com/zama-ai/sdk/commit/4ecf80b166b5f2802023e0acfa7db80e2f9ed642))
- **e2e:** remove explicit webServer timeouts to use Playwright defaults ([a93b1bd](https://github.com/zama-ai/sdk/commit/a93b1bd1728953aaf345a3c1b1ae19cea16465f7))
- ensure "use client" directive survives bundling with code splitting ([159f0fa](https://github.com/zama-ai/sdk/commit/159f0fa9f8bf6054b7ca22250b86fbf9543761ef))
- move prepare build to root where tsup is available ([5ca49ec](https://github.com/zama-ai/sdk/commit/5ca49ec1b9b80db980288025a676c78354675cb5))
- **playwright:** drain in-flight route handlers before reverting chain state ([de35aab](https://github.com/zama-ai/sdk/commit/de35aabde4573ce91e7853dbc39cf64ee6d02620))
- **playwright:** use uniform 30s timeout for nextjs project ([d65cd82](https://github.com/zama-ai/sdk/commit/d65cd82b3120882b02f5bbf70a057635fe0f934c))
- preserve address case to satisfy relayer SDK checksum validation ([bb13aab](https://github.com/zama-ai/sdk/commit/bb13aab83781807e47adcfc9d0ce42a2d2908e6a))
- production hardening — strict types, security, retry logic, CI pinning ([93f627d](https://github.com/zama-ai/sdk/commit/93f627de6813e810026db70c5153cd9505371af6))
- production hardening — worker leaks, race conditions, error codes ([7fdb749](https://github.com/zama-ai/sdk/commit/7fdb7493a818f9babc0f7d2c5950f26b83b7fba2))
- production readiness — license, source maps, type safety, error handling ([8381634](https://github.com/zama-ai/sdk/commit/83816342b3137922465107298cec021b7b6e9b6c))
- race conditions, worker crash recovery, and query key stability ([5908e6e](https://github.com/zama-ai/sdk/commit/5908e6ea024ebd9842dd0759ff8d8dfb80f6f656))
- race conditions, worker init safety, and defensive hardening ([dc369de](https://github.com/zama-ai/sdk/commit/dc369de8577c8cdaadfd3ef61d1354e3059d3d1e)), closes [#worker](https://github.com/zama-ai/sdk/issues/worker)
- **react-sdk:** invalidate wagmi useBalance cache on unshield/finalize ([7af63b2](https://github.com/zama-ai/sdk/commit/7af63b2d7fafc49fb3c830b2bd978b9ae7102c4d))
- **react-sdk:** replace unsafe casts, fix fee hooks signer access, add test coverage ([6c0a13f](https://github.com/zama-ai/sdk/commit/6c0a13f86730fa2e85e84a8318cf3c8ec298ce22))
- **react-sdk:** use broad balanceOf predicate instead of address-scoped ([6488a7d](https://github.com/zama-ai/sdk/commit/6488a7d0a0cefb832809bf2a6d92ef80ca3a8fb0))
- **react-sdk:** use predicate-based wagmi balanceOf cache invalidation ([5a57077](https://github.com/zama-ai/sdk/commit/5a570772946d05224d7f353bb6ee14e831177ff0))
- relax wagmi peer dependency to >=2 for v2 compatibility ([d89aef8](https://github.com/zama-ai/sdk/commit/d89aef84eeedd9c676f45f49ba43591f2787e569))
- remove Node.js-only RelayerNode re-export from react-sdk ([8fbe902](https://github.com/zama-ai/sdk/commit/8fbe902bf8666a7363c1585b8d802d494b8d5efe))
- Remove remaining token-sdk references ([46b40b8](https://github.com/zama-ai/sdk/commit/46b40b8ab0f9cb56bb8616dc3639e289980d0534))
- replace `< 2M` with prose in JSDoc to silence tsdoc-malformed-html-name ([2a777b4](https://github.com/zama-ai/sdk/commit/2a777b41ae140d177fe43a37072915044c1fde94))
- replace importScripts with fetch+eval in worker to fix MIME-type errors ([54dbee8](https://github.com/zama-ai/sdk/commit/54dbee8cd3d2f8dade1f4c2a66454ce6fc779a03))
- **sdk:** add /v2 path to mainnet relayer URL ([84978f1](https://github.com/zama-ai/sdk/commit/84978f1e737f60717237284b474d85c45212f7f3))
- **security:** resolve 3 high-severity Dependabot alerts ([#41](https://github.com/zama-ai/sdk/issues/41)) ([9c81b97](https://github.com/zama-ai/sdk/commit/9c81b979e2a0f312f1543604dcfd4c3299f30f3a)), closes [#3](https://github.com/zama-ai/sdk/issues/3) [#4](https://github.com/zama-ai/sdk/issues/4) [#2](https://github.com/zama-ai/sdk/issues/2)
- **security:** resolve CodeQL code scanning alerts ([#42](https://github.com/zama-ai/sdk/issues/42)) ([27d54b6](https://github.com/zama-ai/sdk/commit/27d54b6ca1148a2db114bad7748e39ac340cbd62))
- strip EIP712Domain from signer types and re-key balance Map by original addresses ([0d0b8e4](https://github.com/zama-ai/sdk/commit/0d0b8e439adca2c72980a5525e641bec4990a224))
- **test-components:** add non-null assertion for array index access ([7e3efec](https://github.com/zama-ai/sdk/commit/7e3efecb996536cbf2ae8500477a930c07441972))
- **test-nextjs:** correct theme.css import path in globals.css ([2b52c60](https://github.com/zama-ai/sdk/commit/2b52c602acc191c89c3748902011b28808e59050))
- **test-nextjs:** correct USDT contract address to match hardhat deployment ([3e40812](https://github.com/zama-ai/sdk/commit/3e40812f82a02ab9576cea8e76fbd822f1f74421))
- **test-nextjs:** replace CONTRACTS.confidentialToken with CONTRACTS.cUSDT ([8762b14](https://github.com/zama-ai/sdk/commit/8762b141be7d56c42130359fb53c53205e88da24))
- type safety, error handling, and query stability improvements ([40cb140](https://github.com/zama-ai/sdk/commit/40cb14033103dbdb290e63d5380a79135dcea19c)), closes [NodeWorkerPool#dispatch](https://github.com/zama-ai/NodeWorkerPool/issues/dispatch)
- unwrap error granularity, cache reuse, and defensive hardening ([ba88c32](https://github.com/zama-ai/sdk/commit/ba88c325108d6c67309d123ee3d9d827c9776c74)), closes [#ensureAllowance](https://github.com/zama-ai/sdk/issues/ensureAllowance)
- use blob URL for worker script loading with extension fallback ([a5e3cc0](https://github.com/zama-ai/sdk/commit/a5e3cc0a0c417bb6922c146db3a0c4e8e7c9362b))
- use real hardhat-deployed addresses, add missing transferBatcher approval ([#50](https://github.com/zama-ai/sdk/issues/50)) ([06c6428](https://github.com/zama-ai/sdk/commit/06c64286ca1e4a8b6d9cf0f3485bd530829b0eef))
- use SUBMODULE_TOKEN for private submodule checkout in CI ([66cda4a](https://github.com/zama-ai/sdk/commit/66cda4a9d5434379cc346622474628550f258b5a))
- worker crash safety, concurrency guards, and query key consistency ([3259942](https://github.com/zama-ai/sdk/commit/32599426bb6985d9ae392af23bc9dc9291551363))

### Reverts

- remove premature localhost CDN validation & document balance cache ([a17f191](https://github.com/zama-ai/sdk/commit/a17f191f16155bb29d8e6bf42ce00554afe18c1b))

## [1.0.0-alpha.7](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.6...v1.0.0-alpha.7) (2026-03-02)

### Bug Fixes

- **security:** resolve CodeQL code scanning alerts ([#42](https://github.com/zama-ai/sdk/issues/42)) ([96ae63f](https://github.com/zama-ai/sdk/commit/96ae63ff4b44cfa44b52acbf7fc6be31f5ef452f))

## [1.0.0-alpha.6](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.5...v1.0.0-alpha.6) (2026-03-02)

### Bug Fixes

- **security:** resolve 3 high-severity Dependabot alerts ([#41](https://github.com/zama-ai/sdk/issues/41)) ([9f29783](https://github.com/zama-ai/sdk/commit/9f29783314bfd74b4ed99f446e97d268d3cd9d00)), closes [#3](https://github.com/zama-ai/sdk/issues/3) [#4](https://github.com/zama-ai/sdk/issues/4) [#2](https://github.com/zama-ai/sdk/issues/2)

## [1.0.0-alpha.5](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.4...v1.0.0-alpha.5) (2026-03-02)

## [1.0.0-alpha.4](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.3...v1.0.0-alpha.4) (2026-03-02)

### Features

- add activity feed, batch transfer, and resume unshield e2e tests ([70efc7e](https://github.com/zama-ai/sdk/commit/70efc7ecd35e3efa08edd4d150559dc93d56aa57))
- add wagmi v2 compatibility shim for useConnection/getConnection ([c480ac4](https://github.com/zama-ai/sdk/commit/c480ac43415b2fb97fb5e5ef50645abc4f959b7b))
- cache decrypted balances in storage to eliminate spinner on reload ([63df398](https://github.com/zama-ai/sdk/commit/63df39897495a0547306070ec6f22cee23746226))
- **test-components:** add 11 shared form/panel components ([71aea3d](https://github.com/zama-ai/sdk/commit/71aea3dad0b61e328f2a4e221b4c58f7f656e63c))
- **test-components:** add shared responsive sidebar nav ([2cbdab0](https://github.com/zama-ai/sdk/commit/2cbdab05c7962068c7965ba4c8ec4368e8bbf074))
- **test-components:** add token-table with framework-agnostic LinkComponent prop ([62a89d0](https://github.com/zama-ai/sdk/commit/62a89d01604b31cb757296e389803aa8797b1acd))
- **test-components:** scaffold shared test components package ([2ed32fa](https://github.com/zama-ai/sdk/commit/2ed32fa4d1a3178786d0da9acd5d01102e7aeab8))
- **test-vite:** add React Router, Tailwind CSS, and extract pages ([e70f4ad](https://github.com/zama-ai/sdk/commit/e70f4ad60e89de429fe3f798897e30a15a737370))
- **test-vite:** migrate to rolldown-vite ([ab80bfc](https://github.com/zama-ai/sdk/commit/ab80bfcd4abf47adff5196686efb14d42cabfd39))

### Bug Fixes

- address integrator friction — gas limits, worker IIFE, CDN localhost, StrictMode restart, Sepolia /v2 ([a42d583](https://github.com/zama-ai/sdk/commit/a42d583ef745ca23af94481a83ff9347156f3df1))
- **ci:** add Vite build step before running e2e tests ([689e1d5](https://github.com/zama-ai/sdk/commit/689e1d565c2471fd26ca7521c67e42d49d930b86))
- **playwright:** drain in-flight route handlers before reverting chain state ([23cfec9](https://github.com/zama-ai/sdk/commit/23cfec996adc70083b21f870260544921e1b4f89))
- **playwright:** use uniform 30s timeout for nextjs project ([bfe96af](https://github.com/zama-ai/sdk/commit/bfe96af56d7b024a8145bc9edec52fc69359aa87))
- replace `< 2M` with prose in JSDoc to silence tsdoc-malformed-html-name ([cf4264e](https://github.com/zama-ai/sdk/commit/cf4264e35c4b6ad4a8af1800a0966fac1106b20d))
- **sdk:** add /v2 path to mainnet relayer URL ([0310d01](https://github.com/zama-ai/sdk/commit/0310d01428300f488119dc689c165a2c023e50b8))
- **test-components:** add non-null assertion for array index access ([6b9a1ff](https://github.com/zama-ai/sdk/commit/6b9a1ffe568a8956404ac14b4c182936661517c0))
- **test-nextjs:** correct theme.css import path in globals.css ([f4b8564](https://github.com/zama-ai/sdk/commit/f4b85641766e974f30f590d13c88732f8b380eb0))
- **test-nextjs:** correct USDT contract address to match hardhat deployment ([6cd96f5](https://github.com/zama-ai/sdk/commit/6cd96f5b94486e520740b0d73a64c478d6fe163a))
- **test-nextjs:** replace CONTRACTS.confidentialToken with CONTRACTS.cUSDT ([b0ab373](https://github.com/zama-ai/sdk/commit/b0ab373a30e845729d85329704c00d6cb0211b7c))

### Reverts

- remove premature localhost CDN validation & document balance cache ([2a3664c](https://github.com/zama-ai/sdk/commit/2a3664cf7879b0352cfe4b4e2852b3e14d73e227))

## [1.0.0-alpha.3](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.2...v1.0.0-alpha.3) (2026-02-27)

## [1.0.0-alpha.2](https://github.com/zama-ai/sdk/compare/v1.0.0-alpha.1...v1.0.0-alpha.2) (2026-02-27)

## 1.0.0-alpha.1 (2026-02-26)

### Features

- add API key auth and mainnet support to examples ([189f6c1](https://github.com/zama-ai/sdk/commit/189f6c1b06d3dcbe82d38b4575cf0c27b24999fc))
- add CDN URL validation and simplify worker global scope typing ([b1f8362](https://github.com/zama-ai/sdk/commit/b1f8362a770f1628d589722522f55fe7604230d7))
- add CredentialsLocked/Unlocked events ([dd14c06](https://github.com/zama-ai/sdk/commit/dd14c0654bffb33aa8d116d2f65aa33cb58562e1))
- add E2E test app with Playwright tests and CI pipeline ([e0b316f](https://github.com/zama-ai/sdk/commit/e0b316f4f4b2b09a6451230828bf95675446dd36))
- add E2E tests for approve, transfer-from, unshield-all, unwrap, FHE relayer, and wrapper discovery hooks ([a242d7a](https://github.com/zama-ai/sdk/commit/a242d7ac64b3ba14d379df14d0d73271301e0fd0))
- add example projects and make EthersSigner accept BrowserProvider ([2690388](https://github.com/zama-ai/sdk/commit/26903888b8cfca5f32d8ae0c8c71e91a271bc7c3))
- add GenericLogger for worker observability and improve hook docs ([10ddc15](https://github.com/zama-ai/sdk/commit/10ddc15cbdc8f06b7e83b6b506ebbee37c2c1ae3))
- add Hex type, missing hooks, DX improvements, and bug fixes ([9db28b1](https://github.com/zama-ai/sdk/commit/9db28b18bddec8648f3f02fabd692fa03e1d3015))
- add Hex type, wagmi suspense hooks, error tests, and community docs ([3c68206](https://github.com/zama-ai/sdk/commit/3c682064497d1f5bc535fd50bfac617488e741b2))
- add lazy chain ID resolution and auto re-init on chain switch ([0dca351](https://github.com/zama-ai/sdk/commit/0dca351b1168afb1d1cca6f225e7b58ad0b16392))
- add lock/unlock/isUnlocked API for session signature management ([bde2896](https://github.com/zama-ai/sdk/commit/bde289655ae93ae12703f2405e118e4f376efa4d))
- add maxConcurrency option to batch decrypt and event emission tests ([c4cfc29](https://github.com/zama-ai/sdk/commit/c4cfc29552111d158eaf870257b8bdaa22ec7b07))
- add NodeWorkerPool with least-connections scheduling ([2e9ec8c](https://github.com/zama-ai/sdk/commit/2e9ec8c4fca3f76f05965f5516bbd9ff1c8d0f1f))
- add PR coverage reporting and bump thresholds to 80% ([fd8833b](https://github.com/zama-ai/sdk/commit/fd8833b17ff6fc57a3b672ec8dd48ab6819a61a5))
- add Suspense variants for token metadata, approval, allowance, and wrapper discovery hooks ([a93b25c](https://github.com/zama-ai/sdk/commit/a93b25cacdb85dcece3b5d07d7704e724b1ff225))
- add useBalanceOf hook, security config, and fix E2E integrity check ([a072f17](https://github.com/zama-ai/sdk/commit/a072f17e67449919bd04721bb85438c0f4025093))
- improve wallet compatibility, error handling, and SDK robustness ([5dcbe4d](https://github.com/zama-ai/sdk/commit/5dcbe4d154e7fd91b2e7acdcc0a0f1d9a9d4aaf7))
- initialize token-sdk monorepo with source packages ([d5e1180](https://github.com/zama-ai/sdk/commit/d5e1180ed8f52125d7291c2cd8ab0940cd8bc6a1))
- **react-sdk:** add query/mutation options factory exports ([f00e67e](https://github.com/zama-ai/sdk/commit/f00e67e0d6f1bbc11c85e200bf198ffbfc99c5fa))
- SDK API improvements [SDK-4] ([#19](https://github.com/zama-ai/sdk/issues/19)) ([7b77999](https://github.com/zama-ai/sdk/commit/7b77999347fd8ab5683450a245094c022e7a3ee7))
- session-scoped signatures with re-sign flow and legacy migration ([9eeb55e](https://github.com/zama-ai/sdk/commit/9eeb55e31009c3cf8f47af43f8f881c2ba36cc52))
- **token-react-sdk:** add tsup build config and npm exports ([6658c7a](https://github.com/zama-ai/sdk/commit/6658c7a0ab76becf4e8b6d195f499a8ee365735f))
- **token-sdk:** add tsup build config and npm exports ([82e9311](https://github.com/zama-ai/sdk/commit/82e931183efbbfd1564558fe0080b75ace6d1dec))

### Bug Fixes

- CI hardening, worker init dedup, mutation hooks, RelayerNode re-export ([1cfd393](https://github.com/zama-ai/sdk/commit/1cfd393a111efc8a6931e3269f32b39cf62efca8))
- **ci:** disable submodule checkout for vitest workflow to fix Dependabot PRs ([bb049b4](https://github.com/zama-ai/sdk/commit/bb049b45954c4ebfa900dccca1f71ce15238cecf))
- clear() also clears session signature, isExpired works without session ([768bef7](https://github.com/zama-ai/sdk/commit/768bef7b5d2c7b1184778f881caa16ecb0b84fc8))
- correct balanceOf log from "Confidential" to "Decrypted" ([c130a3b](https://github.com/zama-ai/sdk/commit/c130a3bae7e7eab4942571dc3d4df2ccdb9906a8))
- correct README inaccuracies — error class names, peer deps, pnpm version ([5fdebf6](https://github.com/zama-ai/sdk/commit/5fdebf6b05f2a579f8d60f69432051a4f4a23f07))
- **e2e:** increase Hardhat webServer timeout to prevent CI flake ([4ecf80b](https://github.com/zama-ai/sdk/commit/4ecf80b166b5f2802023e0acfa7db80e2f9ed642))
- **e2e:** remove explicit webServer timeouts to use Playwright defaults ([a93b1bd](https://github.com/zama-ai/sdk/commit/a93b1bd1728953aaf345a3c1b1ae19cea16465f7))
- ensure "use client" directive survives bundling with code splitting ([159f0fa](https://github.com/zama-ai/sdk/commit/159f0fa9f8bf6054b7ca22250b86fbf9543761ef))
- move prepare build to root where tsup is available ([5ca49ec](https://github.com/zama-ai/sdk/commit/5ca49ec1b9b80db980288025a676c78354675cb5))
- preserve address case to satisfy relayer SDK checksum validation ([bb13aab](https://github.com/zama-ai/sdk/commit/bb13aab83781807e47adcfc9d0ce42a2d2908e6a))
- production hardening — strict types, security, retry logic, CI pinning ([93f627d](https://github.com/zama-ai/sdk/commit/93f627de6813e810026db70c5153cd9505371af6))
- production hardening — worker leaks, race conditions, error codes ([7fdb749](https://github.com/zama-ai/sdk/commit/7fdb7493a818f9babc0f7d2c5950f26b83b7fba2))
- production readiness — license, source maps, type safety, error handling ([8381634](https://github.com/zama-ai/sdk/commit/83816342b3137922465107298cec021b7b6e9b6c))
- race conditions, worker crash recovery, and query key stability ([5908e6e](https://github.com/zama-ai/sdk/commit/5908e6ea024ebd9842dd0759ff8d8dfb80f6f656))
- race conditions, worker init safety, and defensive hardening ([dc369de](https://github.com/zama-ai/sdk/commit/dc369de8577c8cdaadfd3ef61d1354e3059d3d1e)), closes [#worker](https://github.com/zama-ai/sdk/issues/worker)
- **react-sdk:** invalidate wagmi useBalance cache on unshield/finalize ([7af63b2](https://github.com/zama-ai/sdk/commit/7af63b2d7fafc49fb3c830b2bd978b9ae7102c4d))
- **react-sdk:** replace unsafe casts, fix fee hooks signer access, add test coverage ([6c0a13f](https://github.com/zama-ai/sdk/commit/6c0a13f86730fa2e85e84a8318cf3c8ec298ce22))
- **react-sdk:** use broad balanceOf predicate instead of address-scoped ([6488a7d](https://github.com/zama-ai/sdk/commit/6488a7d0a0cefb832809bf2a6d92ef80ca3a8fb0))
- **react-sdk:** use predicate-based wagmi balanceOf cache invalidation ([5a57077](https://github.com/zama-ai/sdk/commit/5a570772946d05224d7f353bb6ee14e831177ff0))
- relax wagmi peer dependency to >=2 for v2 compatibility ([d89aef8](https://github.com/zama-ai/sdk/commit/d89aef84eeedd9c676f45f49ba43591f2787e569))
- remove Node.js-only RelayerNode re-export from react-sdk ([8fbe902](https://github.com/zama-ai/sdk/commit/8fbe902bf8666a7363c1585b8d802d494b8d5efe))
- Remove remaining token-sdk references ([46b40b8](https://github.com/zama-ai/sdk/commit/46b40b8ab0f9cb56bb8616dc3639e289980d0534))
- replace importScripts with fetch+eval in worker to fix MIME-type errors ([a73c02e](https://github.com/zama-ai/sdk/commit/a73c02e78fc0fc790835c6c2f5250be04c679ad9))
- strip EIP712Domain from signer types and re-key balance Map by original addresses ([0d0b8e4](https://github.com/zama-ai/sdk/commit/0d0b8e439adca2c72980a5525e641bec4990a224))
- type safety, error handling, and query stability improvements ([40cb140](https://github.com/zama-ai/sdk/commit/40cb14033103dbdb290e63d5380a79135dcea19c)), closes [NodeWorkerPool#dispatch](https://github.com/zama-ai/NodeWorkerPool/issues/dispatch)
- unwrap error granularity, cache reuse, and defensive hardening ([ba88c32](https://github.com/zama-ai/sdk/commit/ba88c325108d6c67309d123ee3d9d827c9776c74)), closes [#ensureAllowance](https://github.com/zama-ai/sdk/issues/ensureAllowance)
- use blob URL for worker script loading with extension fallback ([a5e3cc0](https://github.com/zama-ai/sdk/commit/a5e3cc0a0c417bb6922c146db3a0c4e8e7c9362b))
- use SUBMODULE_TOKEN for private submodule checkout in CI ([66cda4a](https://github.com/zama-ai/sdk/commit/66cda4a9d5434379cc346622474628550f258b5a))
- worker crash safety, concurrency guards, and query key consistency ([3259942](https://github.com/zama-ai/sdk/commit/32599426bb6985d9ae392af23bc9dc9291551363))

All notable changes to this project will be documented in this file.
