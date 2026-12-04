import type { Address } from "viem";
import { MAX_UINT64 } from "../../contracts";
import { describe, expect, test, vi } from "../../test-fixtures";
import { DecryptionFailedError, SignerNotConfiguredError } from "../../errors";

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

    test("a repeated call returns the same result without calling the relayer", async ({
      sdk,
      relayer,
      handle,
    }) => {
      const first = await sdk.decryption.decryptPublicValues([handle]);
      const second = await sdk.decryption.decryptPublicValues([
        handle.toUpperCase().replace("0X", "0x") as typeof handle,
      ]);

      expect(second).toEqual(first);
      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledOnce();
    });

    test("mutating a returned result does not change the next one", async ({ sdk, handle }) => {
      const first = await sdk.decryption.decryptPublicValues([handle]);
      first.clearValues[handle] = 1n;
      first.decryptionProof = "0xdead";

      const second = await sdk.decryption.decryptPublicValues([handle]);

      expect(second.clearValues[handle]).toBe(500n);
      expect(second.decryptionProof).toBe("0xproof");

      second.clearValues[handle] = 2n;
      const third = await sdk.decryption.decryptPublicValues([handle]);
      expect(third.clearValues[handle]).toBe(500n);
    });

    test("the same encrypted values on another chain call that chain's relayer", async ({
      createSDK,
      createMockRouter,
      createMockChain,
      createMockRelayer,
      relayer,
      handle,
    }) => {
      const otherRelayer = createMockRelayer();
      const router = createMockRouter({
        chains: [createMockChain({ id: 31337 }), createMockChain({ id: 31338 })],
        relayers: { 31337: relayer, 31338: otherRelayer },
      });
      const sdk = createSDK({ router, signer: undefined });

      await sdk.decryption.decryptPublicValues([handle]);
      router.switchChain(31338);
      await sdk.decryption.decryptPublicValues([handle]);
      router.switchChain(31337);
      await sdk.decryption.decryptPublicValues([handle]);

      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledOnce();
      expect(otherRelayer.decryptPublicValuesWithSignatures).toHaveBeenCalledOnce();
    });

    test("a different order or subset of encrypted values is a separate request", async ({
      sdk,
      relayer,
      handle,
    }) => {
      await sdk.decryption.decryptPublicValues([handle, OTHER_HANDLE]);
      await sdk.decryption.decryptPublicValues([OTHER_HANDLE, handle]);
      await sdk.decryption.decryptPublicValues([handle]);

      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledTimes(3);
    });

    test.for([
      { name: "other encrypted values", handlesList: [OTHER_HANDLE], values: 1 },
      { name: "extra encrypted values", handlesList: ["same", OTHER_HANDLE], values: 2 },
      { name: "too few clear values", handlesList: ["same"], values: 0 },
    ])(
      "throws on a response with $name and does not keep it",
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
        const retry = await sdk.decryption.decryptPublicValues([handle]);

        expect(retry.decryptionProof).toBe("0xproof");
        expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledTimes(2);
      },
    );

    test("a failed call is retried against the relayer", async ({ sdk, relayer, handle }) => {
      vi.mocked(relayer.decryptPublicValuesWithSignatures).mockRejectedValueOnce(
        new Error("relayer down"),
      );
      await expect(sdk.decryption.decryptPublicValues([handle])).rejects.toThrow();

      await sdk.decryption.decryptPublicValues([handle]);

      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledTimes(2);
    });

    test("a result that arrives after the caller aborted is not reused", async ({
      sdk,
      relayer,
      handle,
    }) => {
      const controller = new AbortController();
      vi.mocked(relayer.decryptPublicValuesWithSignatures).mockImplementationOnce(
        async (params) => {
          controller.abort();
          return {
            clearValues: [{ type: "uint64", value: 500n }],
            checkSignaturesArgs: {
              handlesList: params.encryptedValues,
              abiEncodedCleartexts: "0x1f4",
              decryptionProof: "0xproof",
            },
          } as never;
        },
      );

      await sdk.decryption.decryptPublicValues([handle], { signal: controller.signal });
      await sdk.decryption.decryptPublicValues([handle]);

      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledTimes(2);
    });

    test("a result older than 15 minutes is fetched again", async ({ sdk, relayer, handle }) => {
      vi.useFakeTimers();
      try {
        await sdk.decryption.decryptPublicValues([handle]);
        vi.advanceTimersByTime(15 * 60_000 - 1);
        await sdk.decryption.decryptPublicValues([handle]);
        expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledOnce();

        vi.advanceTimersByTime(1);
        await sdk.decryption.decryptPublicValues([handle]);
        expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });

    test("keeps at most 256 results, dropping the oldest", async ({ sdk, relayer, handle }) => {
      await sdk.decryption.decryptPublicValues([handle]);
      for (let i = 0; i < 256; i++) {
        await sdk.decryption.decryptPublicValues([
          `0x${i.toString(16).padStart(64, "0")}` as typeof handle,
        ]);
      }
      vi.mocked(relayer.decryptPublicValuesWithSignatures).mockClear();

      await sdk.decryption.decryptPublicValues([`0x${"0".repeat(61)}0ff` as typeof handle]);
      expect(relayer.decryptPublicValuesWithSignatures).not.toHaveBeenCalled();
      await sdk.decryption.decryptPublicValues([handle]);
      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledOnce();
    });

    test("dispose drops the kept results", async ({ sdk, relayer, handle }) => {
      await sdk.decryption.decryptPublicValues([handle]);
      sdk.dispose();
      await sdk.decryption.decryptPublicValues([handle]);

      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledTimes(2);
    });

    test("an already aborted call rejects even when a result is kept", async ({ sdk, handle }) => {
      await sdk.decryption.decryptPublicValues([handle]);
      const controller = new AbortController();
      controller.abort();

      await expect(
        sdk.decryption.decryptPublicValues([handle], { signal: controller.signal }),
      ).rejects.toThrow();
    });

    test("a value containing a comma does not match a list of two values", async ({
      sdk,
      relayer,
      handle,
    }) => {
      await sdk.decryption.decryptPublicValues([handle, OTHER_HANDLE]);
      vi.mocked(relayer.decryptPublicValuesWithSignatures).mockRejectedValueOnce(
        new Error("invalid handle"),
      );

      await expect(
        sdk.decryption.decryptPublicValues([`${handle},${OTHER_HANDLE}` as typeof handle]),
      ).rejects.toThrow();
    });
  });
});
