// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {Script} from "forge-std/Script.sol";
import {console} from "forge-std/console.sol";
import {ERC4337Utils} from "@openzeppelin-contracts-5.5.0/account/utils/draft-ERC4337Utils.sol";
import {TestAccountFactory} from "../src/mocks/SmartAccounts.sol";

abstract contract SmartAccountsDeployer is Script {
    bytes32 private constant ENTRYPOINT_V08_SALT = 0x0a59dbff790c23c976a548690c27297883cc66b4c67024f9117b0238995e35e9;

    /// @dev Deploys EntryPoint v0.8 at its canonical address (if missing) and the test account factory.
    function _deploySmartAccounts() internal returns (TestAccountFactory) {
        address entryPoint = address(ERC4337Utils.ENTRYPOINT_V08);
        if (entryPoint.code.length == 0) {
            // The mainnet init code and salt, sent to the same CREATE2 deployer, give the canonical address.
            string memory deployment = vm.readFile(
                string.concat(
                    vm.projectRoot(),
                    "/dependencies/eth-infinitism-account-abstraction-0.8.0/deployments/ethereum/EntryPoint.json"
                )
            );
            (bool ok,) =
                CREATE2_FACTORY.call(abi.encodePacked(ENTRYPOINT_V08_SALT, vm.parseJsonBytes(deployment, ".bytecode")));
            require(ok && entryPoint.code.length > 0, "EntryPoint v0.8 deployment failed");
        }

        address factory = vm.computeCreate2Address(bytes32(0), keccak256(type(TestAccountFactory).creationCode));
        if (factory.code.length == 0) {
            factory = address(new TestAccountFactory{salt: bytes32(0)}());
        }
        return TestAccountFactory(factory);
    }
}

/// @dev Deploys the smart-account contracts on their own, for a public testnet.
contract DeploySmartAccounts is SmartAccountsDeployer {
    function run() external {
        vm.startBroadcast();
        TestAccountFactory factory = _deploySmartAccounts();
        vm.stopBroadcast();
        console.log("EntryPointV08:", address(ERC4337Utils.ENTRYPOINT_V08));
        console.log("TestAccountFactory:", address(factory));
    }

    function deploy() external returns (TestAccountFactory) {
        return _deploySmartAccounts();
    }
}
