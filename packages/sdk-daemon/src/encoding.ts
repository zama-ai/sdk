import {
  bytesToBigInt,
  bytesToHex,
  getAddress,
  hexToBytes,
  isAddress,
  maxUint64,
  numberToHex,
  zeroAddress,
} from "viem";
import {
  ConfigurationError,
  type FheChainAuth,
  type Address,
  type ClearValue as SdkClearValue,
  type EncryptedValue,
  type FheTypeName,
  isEncryptedValueZero,
  type TransactionResult,
  type WalletAccount as SdkWalletAccount,
} from "@zama-fhe/sdk";
import { fheTypeOfHandle } from "@zama-fhe/sdk/internal";
import type {
  ChainAuth,
  ClearEntry,
  ClearValue,
  DelegateDecryption,
  EncryptedInput,
  RevokeDelegation,
  TransactionResult as WireTransactionResult,
  WalletAccount,
} from "./generated/zama/sdk/v1beta1/daemon.js";
import { invalidArgument } from "./errors.js";

export function address(value: Uint8Array): Address {
  if (value.length !== 20) {
    throw invalidArgument("Address must contain 20 bytes.");
  }
  return getAddress(bytesToHex(value));
}
export function walletAccount(value: WalletAccount | undefined): SdkWalletAccount | undefined {
  if (!value) {
    return undefined;
  }
  const chainId = safeInteger(value.chainId, "Chain ID");
  return { address: address(value.address), chainId };
}
export function input(value: EncryptedInput) {
  return {
    encryptedValue: encryptedValue(value.encryptedValue),
    contractAddress: address(value.contractAddress),
  };
}
export function bytes(value: `0x${string}`): Buffer {
  return Buffer.from(hexToBytes(value));
}
export function transactionResult(result: TransactionResult): WireTransactionResult {
  return {
    transactionHash: bytes(result.txHash),
    logs: result.receipt.logs.map((log) => ({
      ...(log.address === undefined ? {} : { address: bytes(log.address) }),
      topics: log.topics.map(bytes),
      data: bytes(log.data),
    })),
  };
}

export interface DelegateDecryptionParams {
  contractAddress: Address;
  delegateAddress: Address;
  expirationDate?: Date;
}
export interface RevokeDelegationParams {
  contractAddress: Address;
  delegateAddress: Address;
}

export function delegateDecryptionParams(value: DelegateDecryption): DelegateDecryptionParams {
  return {
    contractAddress: address(value.contractAddress),
    delegateAddress: address(value.delegateAddress),
    // An omitted expiry requests a permanent delegation.
    ...(value.expirationDateMs === undefined
      ? {}
      : { expirationDate: expirationDate(value.expirationDateMs) }),
  };
}
function expirationDate(ms: bigint): Date {
  const date = new Date(safeInteger(ms, "Expiration date"));
  // A safe integer can still exceed the range a Date represents.
  if (Number.isNaN(date.getTime())) {
    throw invalidArgument("Expiration date is outside the representable range.");
  }
  return date;
}
export function revokeDelegationParams(value: RevokeDelegation): RevokeDelegationParams {
  return {
    contractAddress: address(value.contractAddress),
    delegateAddress: address(value.delegateAddress),
  };
}
/** Encode a clear value as the type its handle carries, rejecting a value of any other shape. */
export function clearValue(handle: EncryptedValue, value: SdkClearValue | number): ClearValue {
  // Checked first: the zero handle's type byte reads as ebool.
  if (isEncryptedValueZero(handle)) {
    if (value !== zeroAddress && value !== false && value !== 0 && value !== 0n) {
      throw new TypeError("The zero encrypted value has a non-zero clear value.");
    }
    return { value: { $case: "untypedZero", untypedZero: {} } };
  }
  const fheType = fheTypeOfHandle(handle);
  switch (fheType) {
    case "ebool":
      if (typeof value !== "boolean") {
        throw clearValueMismatch(fheType);
      }
      return { value: { $case: "boolValue", boolValue: value } };
    case "euint8":
      return { value: { $case: "uint8Value", uint8Value: clearNumber(value, fheType, 0xff) } };
    case "euint16":
      return { value: { $case: "uint16Value", uint16Value: clearNumber(value, fheType, 0xffff) } };
    case "euint32":
      return {
        value: { $case: "uint32Value", uint32Value: clearNumber(value, fheType, 0xffff_ffff) },
      };
    case "euint64":
      return {
        value: { $case: "uint64Value", uint64Value: uint64(clearBigint(value, fheType), fheType) },
      };
    case "euint128":
      return {
        value: {
          $case: "uint128Value",
          uint128Value: uintBytes(clearBigint(value, fheType), 16, fheType),
        },
      };
    case "euint256":
      return {
        value: {
          $case: "uint256Value",
          uint256Value: uintBytes(clearBigint(value, fheType), 32, fheType),
        },
      };
    case "eaddress":
      if (typeof value !== "string" || !isAddress(value, { strict: false })) {
        throw clearValueMismatch(fheType);
      }
      return { value: { $case: "addressValue", addressValue: bytes(value) } };
    default:
      fheType satisfies undefined;
      throw new TypeError("Encrypted value has an unknown FHE type.");
  }
}
function clearValueMismatch(type: FheTypeName): TypeError {
  return new TypeError(`Clear value does not match its encrypted value's type ${type}.`);
}
function clearNumber(value: SdkClearValue | number, type: FheTypeName, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > max) {
    throw clearValueMismatch(type);
  }
  return value;
}
function clearBigint(value: SdkClearValue | number, type: FheTypeName): bigint {
  if (typeof value !== "bigint") {
    throw clearValueMismatch(type);
  }
  return value;
}
/** Range-check a protobuf uint64 early: the generated encoder throws at serialization, failing the whole message. */
export function uint64(value: bigint, name: string): bigint {
  if (value < 0n || value > maxUint64) {
    throw new RangeError(`${name} does not fit in an unsigned 64-bit integer.`);
  }
  return value;
}
/** Encode an unsigned integer as exactly `size` big-endian bytes. */
export function uintBytes(value: bigint, size: 16 | 32, name: string): Buffer {
  if (value < 0n || value >= 1n << BigInt(size * 8)) {
    throw new RangeError(`${name} does not fit in an unsigned ${size * 8}-bit integer.`);
  }
  return bytes(numberToHex(value, { size }));
}
/** Decode an unsigned integer of exactly `size` big-endian bytes. */
export function uintFromBytes(value: Uint8Array, size: 16 | 32, name: string): bigint {
  if (value.length !== size) {
    throw invalidArgument(`${name} must contain ${size} bytes.`);
  }
  return bytesToBigInt(value);
}
export function entries(values: Record<EncryptedValue, SdkClearValue>): ClearEntry[] {
  return Object.entries(values).map(([handle, value]) => ({
    encryptedValue: bytes(handle as EncryptedValue),
    value: clearValue(handle as EncryptedValue, value),
  }));
}
export function json(value: unknown): string {
  return JSON.stringify(value, (_, item: unknown) =>
    typeof item === "bigint" ? item.toString() : item,
  );
}

export function safeInteger(value: bigint, name: string): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 0) {
    throw invalidArgument(`${name} exceeds the unsigned safe integer range.`);
  }
  return result;
}
export function unsignedInteger(value: number, name: string): number {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff_ffff) {
    throw invalidArgument(`${name} must be an unsigned 32-bit integer.`);
  }
  return value;
}

export function encryptedValue(value: Uint8Array): EncryptedValue {
  if (value.length !== 32) {
    throw invalidArgument("Encrypted value must contain 32 bytes.");
  }
  return bytesToHex(value);
}

export function chainAuth(value: ChainAuth): FheChainAuth {
  switch (value.credential?.$case) {
    case "bearerToken":
      return { __type: "BearerToken", token: value.credential.bearerToken };
    case "apiKeyHeader":
      return {
        __type: "ApiKeyHeader",
        ...defined({ header: value.credential.apiKeyHeader.name }),
        value: value.credential.apiKeyHeader.value,
      };
    default:
      throw new ConfigurationError("Chain authentication requires a credential.");
  }
}

export function decodeOptional<T, R>(value: T | undefined, decode: (value: T) => R): R | undefined {
  return value === undefined ? undefined : decode(value);
}

export function defined<T extends object>(value: T): Partial<T> {
  const result: Partial<T> = { ...value };
  for (const key in result) {
    if (result[key] === undefined) {
      delete result[key];
    }
  }
  return result;
}
