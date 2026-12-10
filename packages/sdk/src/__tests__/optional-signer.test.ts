import { describe, test, expect } from "../test-fixtures";
import { SignerNotConfiguredError } from "../errors";
import type { ZamaSDK } from "../zama-sdk";
import type { Address } from "viem";

type Op = (sdk: ZamaSDK, tokenAddress: Address) => Promise<unknown>;

// Operations that require a signer and should reject with `SignerNotConfiguredError`
// when the SDK was constructed without one.
const SIGNER_REQUIRED_OPS: ReadonlyArray<readonly [string, Op]> = [
  [
    "decryption.decryptValues",
    (sdk, t) => sdk.decryption.decryptValues([{ encryptedValue: "0xh", contractAddress: t }]),
  ],
  ["permits.grantPermit", (sdk, t) => sdk.permits.grantPermit([t])],
  ["permits.revokePermits", (sdk) => sdk.permits.revokePermits()],
  ["permits.clear", (sdk) => sdk.permits.clear()],
  [
    "Token.confidentialTransfer",
    (sdk, t) => sdk.createToken(t).confidentialTransfer("0x1" as Address, 1n),
  ],
] as const;

describe("ZamaSDK without signer", () => {
  test("permits.hasPermit returns false (pure store lookup, no signer needed)", async ({
    createSDK,
    tokenAddress,
  }) => {
    const sdk = createSDK({ signer: undefined });
    await expect(sdk.permits.hasPermit([tokenAddress])).resolves.toBe(false);
  });

  test.for(SIGNER_REQUIRED_OPS)(
    "%s rejects with SignerNotConfiguredError",
    async ([, run], { createSDK, tokenAddress }) => {
      const sdk = createSDK({ signer: undefined });
      await expect(run(sdk, tokenAddress)).rejects.toBeInstanceOf(SignerNotConfiguredError);
    },
  );
});
