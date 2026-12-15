import { ZamaError, ZamaErrorCode } from "./base";

/** The chain's confidential token list could not be fetched or is not a token list. */
export class TokenListReadFailedError extends ZamaError {
  constructor(message: string, options?: ErrorOptions) {
    super(ZamaErrorCode.TokenListReadFailed, message, options);
    this.name = "TokenListReadFailedError";
  }
}
