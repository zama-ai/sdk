import { waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "../../test-fixtures";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { useDecryptPublicValues, useDecryptPublicValuesWithProof } from "../use-public-decrypt";

describe("useDecryptPublicValues", () => {
  test("returns a clear-value record and writes each value to the query cache", async ({
    renderWithProviders,
    relayer,
  }) => {
    vi.mocked(relayer.decryptPublicValues).mockResolvedValue([
      { type: "uint64", value: 500n },
    ] as any);

    const { result, queryClient } = renderWithProviders(() => useDecryptPublicValues());

    result.current.mutate(["0xhandle1"]);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ "0xhandle1": 500n });

    expect(queryClient.getQueryData(zamaQueryKeys.decryption.encryptedValue("0xhandle1"))).toBe(
      500n,
    );
  });
});

describe("useDecryptPublicValuesWithProof", () => {
  test("returns the decryption proof and writes each value to the query cache", async ({
    renderWithProviders,
    relayer,
  }) => {
    vi.mocked(relayer.decryptPublicValuesWithSignatures).mockResolvedValue({
      clearValues: [{ type: "uint64", value: 500n }],
      checkSignaturesArgs: {
        handlesList: ["0xhandle1"],
        abiEncodedCleartexts: "0x",
        decryptionProof: "0xproof",
      },
    } as any);

    const { result, queryClient } = renderWithProviders(() => useDecryptPublicValuesWithProof());

    result.current.mutate(["0xhandle1"]);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.decryptionProof).toBe("0xproof");

    expect(queryClient.getQueryData(zamaQueryKeys.decryption.encryptedValue("0xhandle1"))).toBe(
      500n,
    );
  });
});
