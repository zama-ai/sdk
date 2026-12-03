#!/usr/bin/env bash
# Deploy the v0.14 cleartext FHEVM host stack, ProtocolConfig included, to a running anvil.
#
# Usage: ./deploy-cleartext-host.sh <rpc-url>
#
# The stack comes from @fhevm/host-contracts-cleartext (fhevm-mocks, pinned in
# contracts/foundry.toml). Its DeployLocalStack script deploys pre-compiled
# bytecode from a fixed deployer at nonce 0, so the addresses are deterministic
# and match the `hardhat` chain preset. The KMS and coprocessor signers it
# registers derive from the same test mnemonic and paths as @fhevm/sdk's
# cleartext client, so the signatures the SDK produces verify on-chain.
set -euo pipefail

RPC_URL="${1:?Usage: deploy-cleartext-host.sh <rpc-url>}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTRACTS_DIR="$(cd "$SCRIPT_DIR/../../contracts" && pwd)"
HOST_FORGE_DIR="dependencies/fhevm-mocks-d3d077b1c48c/host-contracts-cleartext/v14/pkg/forge"

cd "$CONTRACTS_DIR"
[ -f "$HOST_FORGE_DIR/script/DeployLocalStack.s.sol" ] || {
  echo "$CONTRACTS_DIR/$HOST_FORGE_DIR is missing (run pnpm contracts:install)" >&2
  exit 1
}

# The deployer the pre-compiled bytecode was built for: index 5 of the package's deploy mnemonic.
deployer="$(cast wallet address --mnemonic "adapt mosquito move limb mobile illegal tree voyage juice mosquito burger raise father hope layer" --mnemonic-index 5)"
cast rpc anvil_setBalance "$deployer" 0x21e19e0c9bab2400000 --rpc-url "$RPC_URL" >/dev/null

# The script derives the deployer key itself; a DEPLOYER_PRIVATE_KEY from the caller would override it.
env -u DEPLOYER_PRIVATE_KEY forge script "$HOST_FORGE_DIR/script/DeployLocalStack.s.sol:DeployLocalStack" \
  --rpc-url "$RPC_URL" --broadcast --non-interactive --slow --silent
