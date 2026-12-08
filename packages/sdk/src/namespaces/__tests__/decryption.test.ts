import type { Address } from "viem";
import { MAX_UINT64 } from "../../contracts";
import { describe, expect, test, vi } from "../../test-fixtures";
import { DecryptionFailedError, SignerNotConfiguredError } from "../../errors";
import { ZERO_ENCRYPTED_VALUE } from "../../utils/handles";

const TOKEN = "0x1a1A1A1A1a1A1A1a1A1a1a1a1a1a1a1A1A1a1a1a" as Address;
const DELEGATOR = "0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC" as Address;
const OTHER_HANDLE = `0x${"cd".repeat(32)}` as const;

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

    test("calls the relayer again for a repeated call, for a fresh proof", async ({
      sdk,
      relayer,
      handle,
    }) => {
      await sdk.decryption.decryptPublicValues([handle]);
      await sdk.decryption.decryptPublicValues([handle]);

      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledTimes(2);
    });

    test.for([
      { name: "other encrypted values", handlesList: [OTHER_HANDLE], values: 1 },
      { name: "extra encrypted values", handlesList: ["same", OTHER_HANDLE], values: 2 },
      { name: "too few clear values", handlesList: ["same"], values: 0 },
    ])(
      "throws on a response with $name and does not cache it",
      async ({ handlesList, values }, { sdk, relayer, handle }) => {
        vi.mocked(relayer.decryptPublicValuesWithSignatures).mockResolvedValueOnce({
          clearValues: Array.from({ length: values }, () => ({ type: "uint64", value: 1n })),
          checkSignaturesArgs: {
            handlesList: handlesList.map((h) => (h === "same" ? handle : h)),
            abiEncodedCleartexts: "0x01",
            decryptionProof: "0xbad",
          },
        } as never);

        await expect(sdk.decryption.decryptPublicValues([handle])).rejects.toBeInstanceOf(
          DecryptionFailedError,
        );
        await sdk.decryption.decryptPublicValues([handle], { proof: false });
        expect(relayer.decryptPublicValues).toHaveBeenCalledOnce();

        await sdk.decryption.decryptPublicValues([OTHER_HANDLE], { proof: false });
        expect(relayer.decryptPublicValues).toHaveBeenCalledTimes(2);
      },
    );

    test("accepts a response whose encrypted values differ only in hex casing", async ({
      sdk,
      relayer,
    }) => {
      const upper = `0x${"AB".repeat(32)}` as typeof OTHER_HANDLE;
      vi.mocked(relayer.decryptPublicValuesWithSignatures).mockResolvedValueOnce({
        clearValues: [{ type: "uint64", value: 5n }],
        checkSignaturesArgs: {
          handlesList: [upper.toLowerCase()],
          abiEncodedCleartexts: "0x01",
          decryptionProof: "0x02",
        },
      } as never);

      const result = await sdk.decryption.decryptPublicValues([upper]);

      // The proof form keys clear values by the relayer's casing.
      expect(Object.values(result.clearValues)).toEqual([5n]);
    });

    test("resolves an empty list even when the signal is aborted", async ({ sdk }) => {
      const controller = new AbortController();
      controller.abort();

      await expect(
        sdk.decryption.decryptPublicValues([], { signal: controller.signal }),
      ).resolves.toEqual({ clearValues: {}, decryptionProof: "0x", abiEncodedClearValues: "0x" });
    });
  });

  describe("decryptPublicValues with proof: false", () => {
    test("works without a signer", async ({ createSDK, handle, relayer }) => {
      const sdk = createSDK({ signer: undefined });
      const signal = new AbortController().signal;

      const result = await sdk.decryption.decryptPublicValues([handle], {
        proof: false,
        timeout: 1234,
        signal,
      });

      expect(result).toEqual({ [handle]: 500n });
      expect(relayer.decryptPublicValues).toHaveBeenCalledWith({
        encryptedValues: [handle],
        options: { timeout: 1234, signal, operation: "decrypt-public-values" },
      });
    });

    test("asks the relayer only for encrypted values it has not seen", async ({
      sdk,
      relayer,
      handle,
    }) => {
      vi.mocked(relayer.decryptPublicValues).mockResolvedValueOnce([
        { type: "uint64", value: 1n },
        { type: "uint64", value: 2n },
      ] as never);
      await sdk.decryption.decryptPublicValues([handle, OTHER_HANDLE], { proof: false });

      const third = `0x${"ef".repeat(32)}` as typeof handle;
      vi.mocked(relayer.decryptPublicValues).mockResolvedValueOnce([
        { type: "uint64", value: 3n },
      ] as never);
      const result = await sdk.decryption.decryptPublicValues([OTHER_HANDLE, third], {
        proof: false,
      });

      expect(result).toEqual({ [OTHER_HANDLE]: 2n, [third]: 3n });
      expect(relayer.decryptPublicValues).toHaveBeenLastCalledWith(
        expect.objectContaining({ encryptedValues: [third] }),
      );
      expect(await sdk.decryption.decryptPublicValues([handle], { proof: false })).toEqual({
        [handle]: 1n,
      });
      expect(relayer.decryptPublicValues).toHaveBeenCalledTimes(2);
    });

    test("reuses values decrypted with a proof", async ({ sdk, relayer, handle }) => {
      await sdk.decryption.decryptPublicValues([handle]);

      expect(await sdk.decryption.decryptPublicValues([handle], { proof: false })).toEqual({
        [handle]: 500n,
      });
      expect(relayer.decryptPublicValues).not.toHaveBeenCalled();
    });

    test("keeps values in storage across SDK instances", async ({ createSDK, relayer, handle }) => {
      await createSDK().decryption.decryptPublicValues([handle], { proof: false });
      await createSDK().decryption.decryptPublicValues([handle], { proof: false });

      expect(relayer.decryptPublicValues).toHaveBeenCalledOnce();
    });

    test("rejects an already aborted signal with DecryptionFailedError even when every value is cached", async ({
      sdk,
      relayer,
      handle,
    }) => {
      await sdk.decryption.decryptPublicValues([handle], { proof: false });
      vi.mocked(relayer.decryptPublicValues).mockClear();
      const controller = new AbortController();
      controller.abort();

      await expect(
        sdk.decryption.decryptPublicValues([handle], { proof: false, signal: controller.signal }),
      ).rejects.toBeInstanceOf(DecryptionFailedError);
      expect(relayer.decryptPublicValues).not.toHaveBeenCalled();
    });

    test("requests a value once and answers every casing the caller passed", async ({
      sdk,
      relayer,
    }) => {
      const lower = `0x${"ab".repeat(32)}` as typeof OTHER_HANDLE;
      const upper = `0x${"AB".repeat(32)}` as typeof OTHER_HANDLE;
      vi.mocked(relayer.decryptPublicValues).mockResolvedValueOnce([
        { type: "uint64", value: 4n },
      ] as never);

      const result = await sdk.decryption.decryptPublicValues([lower, upper], { proof: false });

      expect(result).toEqual({ [lower]: 4n, [upper]: 4n });
      expect(relayer.decryptPublicValues).toHaveBeenCalledOnce();
      expect(vi.mocked(relayer.decryptPublicValues).mock.calls[0]![0].encryptedValues).toHaveLength(
        1,
      );
    });

    test("maps zero encrypted values to 0n without calling the relayer", async ({
      sdk,
      relayer,
    }) => {
      expect(
        await sdk.decryption.decryptPublicValues([ZERO_ENCRYPTED_VALUE], { proof: false }),
      ).toEqual({ [ZERO_ENCRYPTED_VALUE]: 0n });
      expect(relayer.decryptPublicValues).not.toHaveBeenCalled();
    });

    test("splits requests to stay under the relayer's bit budget", async ({ sdk, relayer }) => {
      vi.mocked(relayer.decryptPublicValues).mockImplementation(
        async ({ encryptedValues }) =>
          encryptedValues.map(() => ({ type: "uint256", value: 7n })) as never,
      );
      // Unknown type bytes count as 256 bits, so 2048 bits fit 8 values.
      const values = Array.from(
        { length: 9 },
        (_, i) => `0x${(i + 1).toString(16).padStart(64, "f")}` as const,
      );

      const result = await sdk.decryption.decryptPublicValues(values, { proof: false });

      expect(Object.keys(result)).toHaveLength(9);
      expect(
        vi
          .mocked(relayer.decryptPublicValues)
          .mock.calls.map(([call]) => call.encryptedValues.length),
      ).toEqual([8, 1]);
    });

    test("waits for every chunk before rejecting, and caches the successful ones", async ({
      sdk,
      relayer,
    }) => {
      const values = Array.from(
        { length: 9 },
        (_, i) => `0x${(i + 1).toString(16).padStart(64, "f")}` as const,
      );
      let releaseSlowChunk = () => {};
      const slowChunk = new Promise<void>((resolve) => (releaseSlowChunk = resolve));
      vi.mocked(relayer.decryptPublicValues).mockImplementation(async ({ encryptedValues }) => {
        if (encryptedValues.includes(values[8]!)) {
          throw new Error("relayer down");
        }
        await slowChunk;
        return encryptedValues.map(() => ({ type: "uint256", value: 7n })) as never;
      });

      let settled = false;
      const call = sdk.decryption.decryptPublicValues(values, { proof: false });
      call.catch(() => {}).finally(() => (settled = true));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(settled).toBe(false);

      releaseSlowChunk();
      await expect(call).rejects.toBeInstanceOf(DecryptionFailedError);

      vi.mocked(relayer.decryptPublicValues).mockClear();
      await sdk.decryption.decryptPublicValues(values.slice(0, 8), { proof: false });
      expect(relayer.decryptPublicValues).not.toHaveBeenCalled();
    });

    test("throws when the relayer returns too few clear values, and caches nothing", async ({
      sdk,
      relayer,
      handle,
    }) => {
      vi.mocked(relayer.decryptPublicValues).mockResolvedValueOnce([] as never);

      await expect(
        sdk.decryption.decryptPublicValues([handle], { proof: false }),
      ).rejects.toBeInstanceOf(DecryptionFailedError);
      await sdk.decryption.decryptPublicValues([handle], { proof: false });
      expect(relayer.decryptPublicValues).toHaveBeenCalledTimes(2);
    });

    test("does not cache values it did not request when the relayer answers with too many", async ({
      sdk,
      relayer,
      handle,
    }) => {
      vi.mocked(relayer.decryptPublicValues).mockResolvedValueOnce([
        { type: "uint64", value: 1n },
        { type: "uint64", value: 2n },
      ] as never);
      await expect(
        sdk.decryption.decryptPublicValues([handle], { proof: false }),
      ).rejects.toBeInstanceOf(DecryptionFailedError);

      await sdk.decryption.decryptPublicValues([OTHER_HANDLE], { proof: false });

      expect(relayer.decryptPublicValues).toHaveBeenCalledTimes(2);
    });
  });
});
