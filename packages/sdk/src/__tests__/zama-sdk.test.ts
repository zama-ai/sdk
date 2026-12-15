import { describe, test, expect, vi } from "../test-fixtures";
import type { Address } from "viem";
import type { EncryptParams } from "../relayer/types";

describe("ZamaSDK", () => {
  test("terminate disposes the SDK and signer", ({ createMockSigner, createSDK }) => {
    const dispose = vi.fn();
    const sdk = createSDK({ signer: { ...createMockSigner(), dispose } });
    const sdkDispose = vi.spyOn(sdk, "dispose");

    sdk.terminate();

    expect(sdkDispose).toHaveBeenCalledOnce();
    expect(dispose).toHaveBeenCalledOnce();
  });

  test("[Symbol.dispose] delegates to terminate", ({ sdk }) => {
    const terminate = vi.spyOn(sdk, "terminate");

    sdk[Symbol.dispose]();

    expect(terminate).toHaveBeenCalledOnce();
  });

  test("dispose releases the relayer backends", ({ createSDK, createMockRouter }) => {
    const router = createMockRouter();
    const routerDispose = vi.spyOn(router, "dispose");
    const sdk = createSDK({ router });

    sdk.dispose();

    expect(routerDispose).toHaveBeenCalledOnce();
  });

  describe("encrypt", () => {
    const ENCRYPT_PARAMS: EncryptParams = {
      values: [{ value: 100n, type: "euint64" as const }],
      contractAddress: "0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa" as Address,
      userAddress: "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB" as Address,
    };

    test("returns encrypted values", async ({ sdk, relayer, handle, inputProof }) => {
      const result = await sdk.encrypt(ENCRYPT_PARAMS);

      expect(result.encryptedValues).toEqual([handle]);
      expect(result.inputProof).toBe(inputProof);
      expect(relayer.encryptValues).toHaveBeenCalledWith(
        expect.objectContaining({ options: { operation: "encrypt" } }),
      );
    });

    test("works without a signer", async ({ createSDK, handle, inputProof }) => {
      const sdk = createSDK({ signer: undefined });

      await expect(sdk.encrypt(ENCRYPT_PARAMS)).resolves.toEqual({
        encryptedValues: [handle],
        inputProof,
      });
    });
  });
});
