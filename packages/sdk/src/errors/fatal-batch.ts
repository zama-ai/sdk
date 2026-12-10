import {
  KeyWrappingError,
  PermitCheckUnavailableError,
  RevokedKmsContextError,
} from "./credential";
import { ConfigurationError } from "./relayer";
import { RpcRateLimitError } from "./rpc";
import { WalletAccountChangedError } from "./signer";
import { SigningRejectedError, SigningFailedError } from "./signing";

const fatalBatchErrors = [
  SigningRejectedError,
  SigningFailedError,
  ConfigurationError,
  RpcRateLimitError,
  KeyWrappingError,
  RevokedKmsContextError,
  PermitCheckUnavailableError,
  WalletAccountChangedError,
];

/** Systemic failures abort a batch because retrying each item would repeat the same failure. */
export function isFatalBatchError(error: unknown): boolean {
  return fatalBatchErrors.some((Constructor) => error instanceof Constructor);
}
