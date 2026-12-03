// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {Test} from "forge-std/Test.sol";
import {console} from "forge-std/console.sol";
import {ERC4337Utils} from "@openzeppelin-contracts-5.5.0/account/utils/draft-ERC4337Utils.sol";
import {Execution} from "@openzeppelin-contracts-5.5.0/interfaces/draft-IERC7579.sol";
import {IERC7821} from "@openzeppelin-contracts-5.5.0/interfaces/draft-IERC7821.sol";
import {IEntryPoint, PackedUserOperation} from "@openzeppelin-contracts-5.5.0/interfaces/draft-IERC4337.sol";
import {IERC1271} from "@openzeppelin-contracts-5.5.0/interfaces/IERC1271.sol";
import {IERC5267} from "@openzeppelin-contracts-5.5.0/interfaces/IERC5267.sol";
import {Base64} from "@openzeppelin-contracts-5.5.0/utils/Base64.sol";
import {P256} from "@openzeppelin-contracts-5.5.0/utils/cryptography/P256.sol";
import {DeploySmartAccounts} from "../script/DeploySmartAccounts.s.sol";
import {TestAccountFactory} from "../src/mocks/SmartAccounts.sol";
import {TestERC20} from "../src/mocks/Erc20Mintable.sol";

interface IEntryPointV08 is IEntryPoint {
    function getUserOpHash(PackedUserOperation calldata userOp) external view returns (bytes32);
}

// Runs on Osaka for the P-256 precompile that anvil has; compilation stays on the profile's EVM version.
/// forge-config: default.evm_version = "osaka"
contract SmartAccountsTest is Test {
    bytes32 private constant BATCH_MODE = bytes32(uint256(1) << 248);
    bytes4 private constant ERC1271_MAGIC = IERC1271.isValidSignature.selector;
    string private constant CONTENTS_TYPE =
        "UserDecryptRequestVerification(address userAddress,bytes publicKey,address[] allowedContracts,uint256 startTimestamp,uint256 durationSeconds,bytes extraData)";
    bytes32 private constant APP_DOMAIN_SEPARATOR = keccak256("test app domain separator");

    IEntryPointV08 private entryPoint = IEntryPointV08(address(ERC4337Utils.ENTRYPOINT_V08));
    TestAccountFactory private factory;
    TestERC20 private token;
    address payable private bundler = payable(makeAddr("bundler"));

    uint256 private ecdsaKey;
    uint256 private p256Key = 0xb0b;
    bytes32 private qx;
    bytes32 private qy;

    function setUp() public {
        factory = new DeploySmartAccounts().deploy();
        token = new TestERC20("Token", "TKN", 6);
        (, ecdsaKey) = makeAddrAndKey("ecdsa signer");
        (uint256 x, uint256 y) = vm.publicKeyP256(p256Key);
        (qx, qy) = (bytes32(x), bytes32(y));
        vm.deal(bundler, 10 ether);
    }

    function test_ecdsaAccountIsDeployedAndExecutesThroughEntryPoint() public {
        address signerAddr = vm.addr(ecdsaKey);
        address account = factory.getAccountECDSA(signerAddr);
        _handleOp(account, abi.encodeCall(factory.createAccountECDSA, (signerAddr)), _signEcdsa);
        assertEq(token.allowance(account, bundler), 1);
    }

    function test_webAuthnAccountIsDeployedAndExecutesThroughEntryPoint() public {
        address account = factory.getAccountWebAuthn(qx, qy);
        _handleOp(account, abi.encodeCall(factory.createAccountWebAuthn, (qx, qy)), _signWebAuthn);
        assertEq(token.allowance(account, bundler), 1);
    }

    function test_ecdsaAccountValidatesTypedDataSignature() public {
        address account = factory.createAccountECDSA(vm.addr(ecdsaKey));
        _assertTypedDataSignature(account, _signEcdsa, "ECDSA");

        (, uint256 otherKey) = makeAddrAndKey("other signer");
        ecdsaKey = otherKey;
        _assertTypedDataSignatureRejected(account, _signEcdsa);
    }

    function test_webAuthnAccountValidatesTypedDataSignature() public {
        address account = factory.createAccountWebAuthn(qx, qy);
        _assertTypedDataSignature(account, _signWebAuthn, "WebAuthn");

        p256Key = 0xbad;
        _assertTypedDataSignatureRejected(account, _signWebAuthn);
    }

    function test_p256PrecompileIsAvailable() public view {
        bytes32 digest = keccak256("message");
        (bytes32 r, bytes32 s) = vm.signP256(p256Key, digest);
        (bool ok, bytes memory result) = address(0x100).staticcall(abi.encode(digest, r, s, qx, qy));
        assertTrue(ok);
        assertEq(result, abi.encode(uint256(1)));
    }

    function _handleOp(address account, bytes memory factoryData, function(bytes32) view returns (bytes memory) sign)
        private
    {
        Execution[] memory calls = new Execution[](1);
        calls[0] = Execution(address(token), 0, abi.encodeCall(token.approve, (bundler, 1)));

        PackedUserOperation memory op = PackedUserOperation({
            sender: account,
            nonce: 0,
            initCode: abi.encodePacked(address(factory), factoryData),
            callData: abi.encodeCall(IERC7821.execute, (BATCH_MODE, abi.encode(calls))),
            accountGasLimits: bytes32(uint256(5_000_000) << 128 | 500_000),
            preVerificationGas: 100_000,
            gasFees: bytes32(uint256(1 gwei) << 128 | 1 gwei),
            paymasterAndData: "",
            signature: ""
        });
        op.signature = sign(entryPoint.getUserOpHash(op));

        assertEq(account.code.length, 0);
        assertEq(account.balance, 0);
        vm.startPrank(bundler, bundler);
        entryPoint.depositTo{value: 1 ether}(account);
        PackedUserOperation[] memory ops = new PackedUserOperation[](1);
        ops[0] = op;
        entryPoint.handleOps(ops, bundler);
        vm.stopPrank();
        assertGt(account.code.length, 0);
    }

    function _assertTypedDataSignature(
        address account,
        function(bytes32) view returns (bytes memory) sign,
        string memory label
    ) private view {
        (bytes32 hash, bytes memory signature) = _erc7739TypedDataSignature(account, sign);
        uint256 gasBefore = gasleft();
        bytes4 result = IERC1271(account).isValidSignature(hash, signature);
        uint256 gasUsed = gasBefore - gasleft();
        console.log(label, "isValidSignature gas:", gasUsed);
        assertEq(result, ERC1271_MAGIC);
        // @fhevm/sdk calls isValidSignature with a 250k gas limit.
        assertLt(gasUsed, 250_000);
    }

    function _assertTypedDataSignatureRejected(address account, function(bytes32) view returns (bytes memory) sign)
        private
        view
    {
        (bytes32 hash, bytes memory signature) = _erc7739TypedDataSignature(account, sign);
        assertNotEq(IERC1271(account).isValidSignature(hash, signature), ERC1271_MAGIC);
    }

    /// @dev Returns the EIP-712 hash of a permit-shaped message and its ERC-7739 nested signature by `account`.
    function _erc7739TypedDataSignature(address account, function(bytes32) view returns (bytes memory) sign)
        private
        view
        returns (bytes32 hash, bytes memory signature)
    {
        address[] memory allowedContracts = new address[](1);
        allowedContracts[0] = address(token);
        bytes32 contentsHash = keccak256(
            abi.encode(
                keccak256(bytes(CONTENTS_TYPE)),
                account,
                keccak256(hex"0123"),
                keccak256(abi.encodePacked(allowedContracts)),
                block.timestamp,
                1 days,
                keccak256(hex"02")
            )
        );
        hash = keccak256(abi.encodePacked("\x19\x01", APP_DOMAIN_SEPARATOR, contentsHash));

        (, string memory name, string memory version, uint256 chainId, address verifyingContract, bytes32 salt,) =
            IERC5267(account).eip712Domain();
        bytes32 typedDataSignTypehash = keccak256(
            abi.encodePacked(
                "TypedDataSign(UserDecryptRequestVerification contents,string name,string version,uint256 chainId,address verifyingContract,bytes32 salt)",
                CONTENTS_TYPE
            )
        );
        bytes32 typedDataSignHash = keccak256(
            abi.encode(
                typedDataSignTypehash,
                contentsHash,
                keccak256(bytes(name)),
                keccak256(bytes(version)),
                chainId,
                verifyingContract,
                salt
            )
        );
        bytes32 finalHash = keccak256(abi.encodePacked("\x19\x01", APP_DOMAIN_SEPARATOR, typedDataSignHash));
        signature = abi.encodePacked(
            sign(finalHash), APP_DOMAIN_SEPARATOR, contentsHash, CONTENTS_TYPE, uint16(bytes(CONTENTS_TYPE).length)
        );
    }

    function _signEcdsa(bytes32 hash) private view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(ecdsaKey, hash);
        return abi.encodePacked(r, s, v);
    }

    /// @dev Builds a WebAuthn assertion over `hash` with the user present and user verified flags set.
    function _signWebAuthn(bytes32 hash) private view returns (bytes memory) {
        bytes memory authenticatorData = abi.encodePacked(sha256("localhost"), bytes1(0x05), uint32(0));
        string memory clientDataJSON = string.concat(
            '{"type":"webauthn.get","challenge":"',
            Base64.encodeURL(abi.encodePacked(hash)),
            '","origin":"http://localhost"}'
        );
        (bytes32 r, bytes32 s) =
            vm.signP256(p256Key, sha256(abi.encodePacked(authenticatorData, sha256(bytes(clientDataJSON)))));
        // P256.verify accepts only low-s signatures.
        if (uint256(s) > P256.N / 2) s = bytes32(P256.N - uint256(s));
        // Offsets of "challenge" (23) and "type" (1) in clientDataJSON.
        return abi.encode(r, s, uint256(23), uint256(1), authenticatorData, clientDataJSON);
    }
}
