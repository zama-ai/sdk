import type { Address } from "viem";
import { MAX_UINT64 } from "../../contracts";
import { describe, expect, test, vi } from "../../test-fixtures";
import { DecryptionFailedError, SignerNotConfiguredError } from "../../errors";

const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const DELEGATOR = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as Address;

describe("Decryption", () => {
  describe("user (signer-required)", () => {
    test("throws SignerNotConfiguredError when no signer", async ({ createSDK, handle }) => {
      const sdk = createSDK({ signer: undefined });
      await expect(
        sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: TOKEN }]),
      ).rejects.toBeInstanceOf(SignerNotConfiguredError);
    });

    test("forwards encrypted values to the underlying service", async ({
      sdk,
      relayer,
      handle,
    }) => {
      await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: TOKEN }]);
      expect(relayer.decryptValues).toHaveBeenCalledOnce();
    });

    test("forwards per-call signal and timeout to the relayer", async ({
      sdk,
      relayer,
      handle,
    }) => {
      const { signal } = new AbortController();

      await sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: TOKEN }], {
        timeout: 1234,
        signal,
      });

      expect(relayer.decryptValues).toHaveBeenCalledWith(
        expect.objectContaining({
          options: { timeout: 1234, signal, operation: "decrypt-values" },
        }),
      );
    });
  });

  describe("delegatedDecryptValues (signer-required)", () => {
    test("throws SignerNotConfiguredError when no signer", async ({ createSDK, handle }) => {
      const sdk = createSDK({ signer: undefined });
      await expect(
        sdk.decryption.delegatedDecryptValues(
          [{ encryptedValue: handle, contractAddress: TOKEN }],
          DELEGATOR,
        ),
      ).rejects.toBeInstanceOf(SignerNotConfiguredError);
    });

    test("labels the relayer call as a delegated user decrypt", async ({
      sdk,
      provider,
      relayer,
      handle,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);

      await sdk.decryption.delegatedDecryptValues(
        [{ encryptedValue: handle, contractAddress: TOKEN }],
        DELEGATOR,
      );

      expect(relayer.decryptValues).toHaveBeenCalledWith(
        expect.objectContaining({ options: { operation: "delegated-decrypt-values" } }),
      );
    });

    test("forwards options in both the current and the deprecated form", async ({
      sdk,
      provider,
      relayer,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
      // A distinct value per call, so no call is answered from the cache.
      const inputs = (n: number) => [
        {
          encryptedValue: `0x${n.toString(16).padStart(64, "0")}` as const,
          contractAddress: TOKEN,
        },
      ];
      const options = { operation: "decrypt-balance-as" } as const;

      await sdk.decryption.delegatedDecryptValues(inputs(1), DELEGATOR, options);
      await sdk.decryption.delegatedDecryptValues(inputs(2), DELEGATOR, undefined, options);
      await sdk.decryption.delegatedDecryptValues(inputs(3), DELEGATOR, DELEGATOR, options);

      expect(vi.mocked(relayer.decryptValues).mock.calls.map(([call]) => call.options)).toEqual([
        options,
        options,
        options,
      ]);
    });

    test("labels the batch variant separately", async ({ sdk, provider, relayer, handle }) => {
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);

      await sdk.decryption.delegatedBatchDecryptValues({
        encryptedInputs: [{ encryptedValue: handle, contractAddress: TOKEN }],
        delegatorAddress: DELEGATOR,
      });

      expect(relayer.decryptValues).toHaveBeenCalledWith(
        expect.objectContaining({ options: { operation: "delegated-batch-decrypt-values" } }),
      );
    });
  });

  describe("public (signer-independent)", () => {
    test("works without a signer", async ({ createSDK, handle, relayer }) => {
      const sdk = createSDK({ signer: undefined });
      const result = await sdk.decryption.decryptPublicValues([handle]);

      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledWith({
        encryptedValues: [handle],
        options: { operation: "decrypt-public-values" },
      });
      expect(result.clearValues[handle]).toBe(500n);
    });

    test("forwards per-call signal and timeout to the relayer", async ({
      createSDK,
      handle,
      relayer,
    }) => {
      const sdk = createSDK({ signer: undefined });
      const signal = new AbortController().signal;

      await sdk.decryption.decryptPublicValues([handle], { timeout: 1234, signal });

      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledWith({
        encryptedValues: [handle],
        options: { timeout: 1234, signal, operation: "decrypt-public-values" },
      });
    });

    test("returns empty result for empty encrypted values without calling the relayer", async ({
      sdk,
      relayer,
    }) => {
      const result = await sdk.decryption.decryptPublicValues([]);
      expect(result).toEqual({
        clearValues: {},
        decryptionProof: "0x",
        abiEncodedClearValues: "0x",
      });
      expect(relayer.decryptPublicValuesWithSignatures).not.toHaveBeenCalled();
    });

    test("wraps relayer errors through wrapDecryptError", async ({ sdk, relayer, handle }) => {
      vi.mocked(relayer.decryptPublicValuesWithSignatures).mockRejectedValueOnce(
        new Error("relayer down"),
      );
      await expect(sdk.decryption.decryptPublicValues([handle])).rejects.toBeInstanceOf(
        DecryptionFailedError,
      );
    });

    test("re-throws typed SDK errors as-is (no double-wrap)", async ({ sdk, relayer, handle }) => {
      const original = new DecryptionFailedError("already typed");
      vi.mocked(relayer.decryptPublicValuesWithSignatures).mockRejectedValueOnce(original);
      await expect(sdk.decryption.decryptPublicValues([handle])).rejects.toBe(original);
    });
  });
});
