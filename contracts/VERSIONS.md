# Contract Versions

`script/Deploy.s.sol` deploys the confidential wrapper and its registry to the
local anvil chain for the SDK tests. Both come from the
[`zama-ai/protocol-apps`](https://github.com/zama-ai/protocol-apps) tag
`v3.2.0`, the release live on mainnet and Sepolia, imported through the
Soldeer dependency `protocol-apps`.

When protocol-apps tags a new release, bump `protocol-apps` in
`foundry.toml`, then run `pnpm contracts:build` and `pnpm abi:build`. The
other Soldeer dependencies (`@fhevm-solidity`, OpenZeppelin, `forge-std`,
`@encrypted-types`) follow the versions that the protocol-apps release builds
with, listed in its `contracts/wrapper/foundry.toml`.

## Confidential wrapper

Source: `contracts/wrapper/src/wrapper/ConfidentialWrapper.sol`. The SDK's
wrapper ABI, `packages/sdk/src/abi/confidential-wrapper.abi.ts`, is generated
from its artifact.

The deploy script initializes each proxy with one `initialize` call: an empty
denylist, no underlying deny-list selector, no observers, and pausing disabled
(pauser `address(0)`). The full surface is active in tests:

- Denylist: `blockUser`, `unblockUser`, `isBlocked` (wrapper or underlying
  denylist), `isBlockedOnWrapper`, `isBlockedOnUnderlying`,
  `setUnderlyingDenyListSelector`.
- Observers: `addObserver`, `removeObserver`, `renounceObserver`,
  `isObserver`, `observers`, `observerAt`, `observerCount`.
- Pausing: `pause`, `unpause`, `paused`, `pauser`, `setPauser`.
- ERC-165 interface ID of `IERC7984ERC20Wrapper`: `0x1f1c62b2`.

## Confidential token wrappers registry

Source: `contracts/registry/src/registry/ConfidentialTokenWrappersRegistry.sol`.

UUPS and Ownable2Step upgradeable registry. Public API:

- `initialize(address initialOwner)` (UUPS proxy initializer)
- `registerConfidentialToken(tokenAddress, confidentialTokenAddress)`
- `revokeConfidentialToken(confidentialTokenAddress)`
