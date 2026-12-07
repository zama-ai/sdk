#!/usr/bin/env bash
# Deploys the v0.14 cleartext FHEVM host stack (ProtocolConfig included) to a running anvil.
# Addresses are deterministic (fixed deployer, nonce 0) and match the `hardhat` chain preset.
# Its KMS and coprocessor signers use @fhevm/sdk's cleartext test mnemonic, so SDK signatures verify on-chain.
#
# Usage: ./deploy-cleartext-host.sh <rpc-url>
set -euo pipefail

RPC_URL="${1:?Usage: deploy-cleartext-host.sh <rpc-url>}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTRACTS_DIR="$(cd "$SCRIPT_DIR/../../contracts" && pwd)"
HOST_FORGE_DIR="dependencies/fhevm-mocks-0.14.0/host-contracts-cleartext/v14/pkg/forge"

cd "$CONTRACTS_DIR"
[ -f "$HOST_FORGE_DIR/script/DeployLocalStack.s.sol" ] || {
  echo "$CONTRACTS_DIR/$HOST_FORGE_DIR is missing (run pnpm contracts:install)" >&2
  exit 1
}

# The pre-compiled bytecode is tied to this deployer (mnemonic index 5).
deployer="$(cast wallet address --mnemonic "adapt mosquito move limb mobile illegal tree voyage juice mosquito burger raise father hope layer" --mnemonic-index 5)"
cast rpc anvil_setBalance "$deployer" 0x21e19e0c9bab2400000 --rpc-url "$RPC_URL" >/dev/null

# Unset DEPLOYER_PRIVATE_KEY: it would override the script's derived deployer.
env -u DEPLOYER_PRIVATE_KEY forge script "$HOST_FORGE_DIR/script/DeployLocalStack.s.sol:DeployLocalStack" \
  --rpc-url "$RPC_URL" --broadcast --non-interactive --slow --silent
