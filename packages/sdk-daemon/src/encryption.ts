import type { EncryptInput } from "@zama-fhe/sdk";
import type {
  EncryptRequest,
  EncryptResponse,
  EncryptInput as WireInput,
} from "./generated/zama/sdk/v1beta1/daemon.js";
import type { ContextSdk } from "./runtime.js";
import { address, bytes, uintFromBytes, unsignedInteger } from "./encoding.js";
import { invalidArgument } from "./errors.js";

export function encryptInput(input: WireInput): EncryptInput {
  const value = input.value;
  switch (value?.$case) {
    case "ebool":
      return { type: "ebool", value: value.ebool };
    case "euint8":
      return { type: "euint8", value: BigInt(value.euint8) };
    case "euint16":
      return { type: "euint16", value: BigInt(value.euint16) };
    case "euint32":
      return { type: "euint32", value: BigInt(value.euint32) };
    case "euint64":
      return { type: "euint64", value: value.euint64 };
    case "euint128":
      return { type: "euint128", value: uintFromBytes(value.euint128, 16, "euint128 input") };
    case "euint256":
      return { type: "euint256", value: uintFromBytes(value.euint256, 32, "euint256 input") };
    case "eaddress":
      return { type: "eaddress", value: address(value.eaddress) };
    default:
      throw invalidArgument("Encryption input requires a typed value.");
  }
}

export async function encrypt(
  sdk: ContextSdk,
  request: EncryptRequest,
  signal: AbortSignal,
): Promise<EncryptResponse> {
  const result = await sdk.encrypt(
    {
      values: request.values.map(encryptInput),
      contractAddress: address(request.contractAddress),
      userAddress: address(request.userAddress),
    },
    {
      signal,
      ...(request.timeoutMs === undefined
        ? {}
        : { timeout: unsignedInteger(request.timeoutMs, "Timeout") }),
    },
  );
  return {
    encryptedValues: result.encryptedValues.map(bytes),
    inputProof: bytes(result.inputProof),
  };
}
