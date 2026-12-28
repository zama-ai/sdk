# Contract Versions

`script/Deploy.s.sol` deploys the confidential wrapper and its registry to the
local anvil chain for the SDK tests. Both come from the
[`zama-ai/protocol-apps`](https://github.com/zama-ai/protocol-apps) tag
`v3.2.0`, imported through the Soldeer dependency `protocol-apps`. Keep the
pin on the release that is live on mainnet and Sepolia.

The other Soldeer dependencies (`@fhevm-solidity`, OpenZeppelin contracts and
upgradeable contracts, OpenZeppelin confidential contracts, `forge-std`,
`@encrypted-types`) use the versions in the release's
`contracts/wrapper/foundry.toml` default profile. The compiler settings differ
from upstream, so the local bytecode differs from mainnet while the ABI and
behavior match.

## Bump protocol-apps

When protocol-apps tags a new release:

1. In `foundry.toml`, set the `protocol-apps` version and tag, and align the
   other dependencies with the release's `contracts/wrapper/foundry.toml`.
2. In `remappings.txt`, update each versioned directory name, such as
   `dependencies/protocol-apps-3.2.0/`. Soldeer does not rewrite this file.
3. In `soldeer.lock`, delete the entries of the dependencies you changed.
   Soldeer keeps a locked version even when `foundry.toml` changes.
4. Run `pnpm contracts:update`.
5. In `soldeer.lock`, replace the `protocol-apps` entry's `rev`, which Soldeer
   writes as the tag name, with the commit the tag points to:

   ```bash
   git ls-remote https://github.com/zama-ai/protocol-apps 'refs/tags/<tag>^{}'
   ```

   `<tag>` is the release tag, such as `v3.2.0`.

6. Run `pnpm contracts:build` and `pnpm abi:build`, then `pnpm abi:check` and
   `pnpm api-report`.
7. Run `test/playwright/start-anvil.sh 8545`, stop it after it prints
   `Anvil ready on port 8545`, then check that the deploy left the addresses
   unchanged:

   ```bash
   git diff --exit-code contracts/deployments.json
   ```

## Confidential wrapper

Source: `contracts/wrapper/src/wrapper/ConfidentialWrapper.sol`. The SDK's
wrapper ABI, `packages/sdk/src/abi/confidential-wrapper.abi.ts`, is generated
from its artifact.

The deploy script initializes each proxy with one `initialize` call: an empty
denylist, no underlying denylist selector, no observers, and no pauser
(`address(0)`, which disables pausing). The ERC-165 interface ID of
`IERC7984ERC20Wrapper` is `0x1f1c62b2`.

## Confidential token wrappers registry

Source: `contracts/registry/src/registry/ConfidentialTokenWrappersRegistry.sol`.
The deploy script initializes it with the deployer as owner.
