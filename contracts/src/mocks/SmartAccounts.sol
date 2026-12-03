// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {Account} from "@openzeppelin-contracts-5.5.0/account/Account.sol";
import {ERC7821} from "@openzeppelin-contracts-5.5.0/account/extensions/draft-ERC7821.sol";
import {Create2} from "@openzeppelin-contracts-5.5.0/utils/Create2.sol";
import {EIP712} from "@openzeppelin-contracts-5.5.0/utils/cryptography/EIP712.sol";
import {ERC7739} from "@openzeppelin-contracts-5.5.0/utils/cryptography/signers/draft-ERC7739.sol";
import {SignerECDSA} from "@openzeppelin-contracts-5.5.0/utils/cryptography/signers/SignerECDSA.sol";
import {SignerP256} from "@openzeppelin-contracts-5.5.0/utils/cryptography/signers/SignerP256.sol";
import {SignerWebAuthn} from "@openzeppelin-contracts-5.5.0/utils/cryptography/signers/SignerWebAuthn.sol";

/// @dev ERC-4337 account (EntryPoint v0.8) with ERC-7739 signatures and ERC-7821 batch execution.
abstract contract TestAccount is Account, EIP712, ERC7739, ERC7821 {
    // ERC7821 allows only self-calls by default; the EntryPoint must be able to call execute.
    function _erc7821AuthorizedExecutor(address caller, bytes32 mode, bytes calldata executionData)
        internal
        view
        override
        returns (bool)
    {
        return caller == address(entryPoint()) || super._erc7821AuthorizedExecutor(caller, mode, executionData);
    }
}

/// @dev Test account owned by an ECDSA key.
contract TestAccountECDSA is TestAccount, SignerECDSA {
    constructor(address signerAddr) EIP712("TestAccountECDSA", "1") SignerECDSA(signerAddr) {}
}

/// @dev Test account owned by a WebAuthn (passkey) P-256 key.
contract TestAccountWebAuthn is TestAccount, SignerWebAuthn {
    constructor(bytes32 qx, bytes32 qy) EIP712("TestAccountWebAuthn", "1") SignerP256(qx, qy) {}
}

/// @dev Deploys test accounts with CREATE2, salted by the signer, so each signer maps to one address.
contract TestAccountFactory {
    function createAccountECDSA(address signerAddr) external returns (address account) {
        account = getAccountECDSA(signerAddr);
        if (account.code.length == 0) new TestAccountECDSA{salt: bytes32(0)}(signerAddr);
    }

    function createAccountWebAuthn(bytes32 qx, bytes32 qy) external returns (address account) {
        account = getAccountWebAuthn(qx, qy);
        if (account.code.length == 0) new TestAccountWebAuthn{salt: bytes32(0)}(qx, qy);
    }

    function getAccountECDSA(address signerAddr) public view returns (address) {
        return _predict(abi.encodePacked(type(TestAccountECDSA).creationCode, abi.encode(signerAddr)));
    }

    function getAccountWebAuthn(bytes32 qx, bytes32 qy) public view returns (address) {
        return _predict(abi.encodePacked(type(TestAccountWebAuthn).creationCode, abi.encode(qx, qy)));
    }

    function _predict(bytes memory initCode) private view returns (address) {
        return Create2.computeAddress(bytes32(0), keccak256(initCode));
    }
}
