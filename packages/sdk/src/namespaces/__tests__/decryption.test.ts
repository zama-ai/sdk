import type { TypedValue } from "@fhevm/sdk/types";
import type { Address } from "viem";
import { MAX_UINT64 } from "../../contracts";
import { describe, encryptedValueOfType, expect, test, vi } from "../../test-fixtures";
import {
  DecryptionFailedError,
  EncryptedValueTypeMismatchError,
  SignerNotConfiguredError,
} from "../../errors";
import type { EncryptedValue } from "../../relayer/types";
import { ZERO_ENCRYPTED_VALUE } from "../../utils/handles";
import type { ZamaSDK } from "../../zama-sdk";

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

  describe("type", () => {
    test("rejects a value of another FHE type before any relayer call", async ({
      sdk,
      relayer,
    }) => {
      const encryptedValue = encryptedValueOfType("ebool");

      const error = await sdk.decryption
        .decryptValues([{ encryptedValue, contractAddress: TOKEN }], { type: "euint64" })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(EncryptedValueTypeMismatchError);
      expect(error).toMatchObject({ encryptedValue, expected: "euint64", actual: "ebool" });
      expect(relayer.decryptValues).not.toHaveBeenCalled();
    });

    test.for([
      ["an empty string", ""],
      ["a short hex value", "0x0500"],
      ["an address", `0x${"11".repeat(18)}0511`],
    ])("rejects %s instead of reading a type from it", async ([, value], { sdk, relayer }) => {
      const encryptedValue = value as EncryptedValue;

      const error = await sdk.decryption
        .decryptValues([{ encryptedValue, contractAddress: TOKEN }], { type: "euint64" })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(EncryptedValueTypeMismatchError);
      expect(error).toMatchObject({ encryptedValue, expected: "euint64", actual: undefined });
      expect(relayer.decryptValues).not.toHaveBeenCalled();
    });

    test("rejects a cached public value of another FHE type before the cache read", async ({
      sdk,
      relayer,
    }) => {
      const encryptedValue = encryptedValueOfType("ebool");
      vi.mocked(relayer.decryptPublicValues).mockResolvedValueOnce([{ type: "bool", value: true }]);
      await sdk.decryption.decryptPublicValues([encryptedValue]);

      await expect(
        sdk.decryption.decryptPublicValues([encryptedValue], { type: "euint64" }),
      ).rejects.toBeInstanceOf(EncryptedValueTypeMismatchError);
      expect(relayer.decryptPublicValues).toHaveBeenCalledOnce();
    });

    test("decrypts again when the cached value has another JavaScript type", async ({
      sdk,
      relayer,
      storage,
      userAddress,
    }) => {
      const encryptedValue = encryptedValueOfType("euint32");
      const publicKey = `zama:decrypt:public:${encryptedValue}`;
      const userKey = `zama:decrypt:${userAddress}:${TOKEN}:${encryptedValue}`;
      await storage.set(publicKey, 7n);
      await storage.set(userKey, 7n);
      const fresh = [{ type: "uint32", value: 7 }] as TypedValue[];
      vi.mocked(relayer.decryptPublicValues).mockResolvedValueOnce(fresh);
      vi.mocked(relayer.decryptValues).mockResolvedValueOnce(fresh);

      const publicValues = await sdk.decryption.decryptPublicValues([encryptedValue], {
        type: "euint32",
      });
      const userValues = await sdk.decryption.decryptValues(
        [{ encryptedValue, contractAddress: TOKEN }],
        { type: "euint32" },
      );

      expect(publicValues[encryptedValue]).toBe(7);
      expect(userValues[encryptedValue]).toBe(7);
      await expect(storage.get(publicKey)).resolves.toBe(7);
      await expect(storage.get(userKey)).resolves.toBe(7);
    });

    test("rejects a delegated value of another FHE type before any relayer call", async ({
      sdk,
      relayer,
    }) => {
      const encryptedValue = encryptedValueOfType("ebool");

      await expect(
        sdk.decryption.delegatedDecryptValues(
          [{ encryptedValue, contractAddress: TOKEN }],
          DELEGATOR,
          { type: "euint64" },
        ),
      ).rejects.toBeInstanceOf(EncryptedValueTypeMismatchError);
      expect(relayer.decryptValues).not.toHaveBeenCalled();
    });

    test.for([
      {
        name: "decryptValues",
        decrypt: (sdk: ZamaSDK) =>
          sdk.decryption.decryptValues(
            [{ encryptedValue: ZERO_ENCRYPTED_VALUE, contractAddress: TOKEN }],
            { type: "ebool" },
          ),
      },
      {
        name: "decryptPublicValues",
        decrypt: (sdk: ZamaSDK) =>
          sdk.decryption.decryptPublicValues([ZERO_ENCRYPTED_VALUE], { type: "ebool" }),
      },
      {
        name: "delegatedBatchDecryptValues",
        decrypt: async (sdk: ZamaSDK) => {
          const { items } = await sdk.decryption.delegatedBatchDecryptValues({
            encryptedInputs: [{ encryptedValue: ZERO_ENCRYPTED_VALUE, contractAddress: TOKEN }],
            delegatorAddress: DELEGATOR,
            type: "ebool",
          });
          return { [ZERO_ENCRYPTED_VALUE]: items[0]?.value };
        },
      },
    ])(
      "$name returns the stated type's zero for a zero encrypted value",
      async ({ decrypt }, { sdk }) => {
        const values = await decrypt(sdk);

        expect(values[ZERO_ENCRYPTED_VALUE]).toBe(false);
      },
    );

    test("fails only the mismatched entry of a delegated batch", async ({
      sdk,
      provider,
      handle,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(MAX_UINT64);
      const address = encryptedValueOfType("eaddress");

      const { items } = await sdk.decryption.delegatedBatchDecryptValues({
        encryptedInputs: [
          { encryptedValue: handle, contractAddress: TOKEN },
          { encryptedValue: address, contractAddress: TOKEN },
        ],
        delegatorAddress: DELEGATOR,
        type: "euint64",
      });

      expect(items).toEqual([
        { encryptedValue: handle, contractAddress: TOKEN, value: 1000n },
        {
          encryptedValue: address,
          contractAddress: TOKEN,
          error: expect.any(EncryptedValueTypeMismatchError),
        },
      ]);
    });
  });

  describe("decryptPublicValuesWithProof", () => {
    test("works without a signer", async ({ createSDK, handle, relayer }) => {
      const sdk = createSDK({ signer: undefined });
      const result = await sdk.decryption.decryptPublicValuesWithProof([handle]);

      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledWith({
        encryptedValues: [handle],
        options: { operation: "decrypt-public-values-with-proof" },
      });
      expect(result.clearValues[handle]).toBe(500n);
    });

    test("returns empty result for empty encrypted values without calling the relayer", async ({
      sdk,
      relayer,
    }) => {
      const result = await sdk.decryption.decryptPublicValuesWithProof([]);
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
      await expect(sdk.decryption.decryptPublicValuesWithProof([handle])).rejects.toBeInstanceOf(
        DecryptionFailedError,
      );
    });

    test("re-throws typed SDK errors as-is (no double-wrap)", async ({ sdk, relayer, handle }) => {
      const original = new DecryptionFailedError("already typed");
      vi.mocked(relayer.decryptPublicValuesWithSignatures).mockRejectedValueOnce(original);
      await expect(sdk.decryption.decryptPublicValuesWithProof([handle])).rejects.toBe(original);
    });

    test("calls the relayer again for a repeated call, for a fresh proof", async ({
      sdk,
      relayer,
      handle,
    }) => {
      await sdk.decryption.decryptPublicValuesWithProof([handle]);
      await sdk.decryption.decryptPublicValuesWithProof([handle]);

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

        await expect(sdk.decryption.decryptPublicValuesWithProof([handle])).rejects.toBeInstanceOf(
          DecryptionFailedError,
        );
        await sdk.decryption.decryptPublicValues([handle]);
        expect(relayer.decryptPublicValues).toHaveBeenCalledOnce();

        await sdk.decryption.decryptPublicValues([OTHER_HANDLE]);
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

      const result = await sdk.decryption.decryptPublicValuesWithProof([upper]);

      // decryptPublicValuesWithProof keys clear values by the relayer's casing.
      expect(Object.values(result.clearValues)).toEqual([5n]);
    });

    test("resolves an empty list even when the signal is aborted", async ({ sdk }) => {
      const controller = new AbortController();
      controller.abort();

      await expect(
        sdk.decryption.decryptPublicValuesWithProof([], { signal: controller.signal }),
      ).resolves.toEqual({ clearValues: {}, decryptionProof: "0x", abiEncodedClearValues: "0x" });
    });
  });

  describe("decryptPublicValues", () => {
    test("works without a signer", async ({ createSDK, handle, relayer }) => {
      const sdk = createSDK({ signer: undefined });
      const signal = new AbortController().signal;

      const result = await sdk.decryption.decryptPublicValues([handle], { timeout: 1234, signal });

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
      await sdk.decryption.decryptPublicValues([handle, OTHER_HANDLE]);

      const third = `0x${"ef".repeat(32)}` as typeof handle;
      vi.mocked(relayer.decryptPublicValues).mockResolvedValueOnce([
        { type: "uint64", value: 3n },
      ] as never);
      const result = await sdk.decryption.decryptPublicValues([OTHER_HANDLE, third]);

      expect(result).toEqual({ [OTHER_HANDLE]: 2n, [third]: 3n });
      expect(relayer.decryptPublicValues).toHaveBeenLastCalledWith(
        expect.objectContaining({ encryptedValues: [third] }),
      );
      expect(await sdk.decryption.decryptPublicValues([handle])).toEqual({ [handle]: 1n });
      expect(relayer.decryptPublicValues).toHaveBeenCalledTimes(2);
    });

    test("reuses values decrypted with a proof", async ({ sdk, relayer, handle }) => {
      await sdk.decryption.decryptPublicValuesWithProof([handle]);

      expect(await sdk.decryption.decryptPublicValues([handle])).toEqual({ [handle]: 500n });
      expect(relayer.decryptPublicValues).not.toHaveBeenCalled();
    });

    test("keeps values in storage across SDK instances", async ({ createSDK, relayer, handle }) => {
      await createSDK().decryption.decryptPublicValues([handle]);
      await createSDK().decryption.decryptPublicValues([handle]);

      expect(relayer.decryptPublicValues).toHaveBeenCalledOnce();
    });

    test("rejects an already aborted signal with DecryptionFailedError even when every value is cached", async ({
      sdk,
      relayer,
      handle,
    }) => {
      await sdk.decryption.decryptPublicValues([handle]);
      vi.mocked(relayer.decryptPublicValues).mockClear();
      const controller = new AbortController();
      controller.abort();

      await expect(
        sdk.decryption.decryptPublicValues([handle], { signal: controller.signal }),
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

      const result = await sdk.decryption.decryptPublicValues([lower, upper]);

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
      expect(await sdk.decryption.decryptPublicValues([ZERO_ENCRYPTED_VALUE])).toEqual({
        [ZERO_ENCRYPTED_VALUE]: 0n,
      });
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

      const result = await sdk.decryption.decryptPublicValues(values);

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
      const call = sdk.decryption.decryptPublicValues(values);
      call.catch(() => {}).finally(() => (settled = true));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(settled).toBe(false);

      releaseSlowChunk();
      await expect(call).rejects.toBeInstanceOf(DecryptionFailedError);

      vi.mocked(relayer.decryptPublicValues).mockClear();
      await sdk.decryption.decryptPublicValues(values.slice(0, 8));
      expect(relayer.decryptPublicValues).not.toHaveBeenCalled();
    });

    test("throws when the relayer returns too few clear values, and caches nothing", async ({
      sdk,
      relayer,
      handle,
    }) => {
      vi.mocked(relayer.decryptPublicValues).mockResolvedValueOnce([] as never);

      await expect(sdk.decryption.decryptPublicValues([handle])).rejects.toBeInstanceOf(
        DecryptionFailedError,
      );
      await sdk.decryption.decryptPublicValues([handle]);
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
      await expect(sdk.decryption.decryptPublicValues([handle])).rejects.toBeInstanceOf(
        DecryptionFailedError,
      );

      await sdk.decryption.decryptPublicValues([OTHER_HANDLE]);

      expect(relayer.decryptPublicValues).toHaveBeenCalledTimes(2);
    });
  });
});
