import { ZamaError, ZamaErrorCode } from "./base";
import type { EncryptedValue, FheTypeName } from "../relayer/types";

/** FHE encryption failed. */
export class EncryptionFailedError extends ZamaError {
  constructor(message: string, options?: ErrorOptions) {
    super(ZamaErrorCode.EncryptionFailed, message, options);
    this.name = "EncryptionFailedError";
  }
}

/**
 * Encryption offload was required but the worker could not be used.
 *
 * Only `web({ offloadEncrypt: true })` throws this: the strict mode refuses to
 * silently finish the operation on the calling thread. With `"auto"` the same
 * conditions warn and fall back instead.
 */
export class EncryptOffloadUnavailableError extends ZamaError {
  constructor(message: string, options?: ErrorOptions) {
    super(ZamaErrorCode.EncryptOffloadUnavailable, message, options);
    this.name = "EncryptOffloadUnavailableError";
  }
}

/** FHE decryption failed. */
export class DecryptionFailedError extends ZamaError {
  constructor(message: string, options?: ErrorOptions) {
    super(ZamaErrorCode.DecryptionFailed, message, options);
    this.name = "DecryptionFailedError";
  }
}

/**
 * A non-zero encrypted value is not of the FHE type the decrypt call stated in `type`, or its
 * type byte is unknown. Thrown before any cache read or relayer call; batch decrypts report it
 * on the item instead of rejecting. Not retryable: the handle's type never changes.
 */
export class EncryptedValueTypeMismatchError extends ZamaError {
  /** The encrypted value whose type did not match. */
  readonly encryptedValue: EncryptedValue;
  /** The FHE type the call stated. */
  readonly expected: FheTypeName;
  /** The FHE type encoded in the handle; `undefined` when its type byte is unknown. */
  readonly actual: FheTypeName | undefined;

  constructor(
    args: {
      encryptedValue: EncryptedValue;
      expected: FheTypeName;
      actual: FheTypeName | undefined;
    },
    options?: ErrorOptions,
  ) {
    super(
      ZamaErrorCode.EncryptedValueTypeMismatch,
      `Encrypted value ${args.encryptedValue} is ${args.actual ?? "of an unknown FHE type"}, expected ${args.expected}`,
      options,
    );
    this.name = "EncryptedValueTypeMismatchError";
    this.encryptedValue = args.encryptedValue;
    this.expected = args.expected;
    this.actual = args.actual;
  }
}
