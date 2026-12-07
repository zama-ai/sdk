import { waitFor } from "@testing-library/react";
import { SignerNotConfiguredError } from "@zama-fhe/sdk";
import type { Address } from "@zama-fhe/sdk";
import { describe, expect, test } from "../test-fixtures";
import { useConfidentialTransfer } from "../transfer/use-confidential-transfer";
import { useHasPermit } from "../permits/use-has-permit";

describe("ZamaProvider with signer={undefined}", () => {
  test("useHasPermit idles when no signer is configured", async ({ renderWithProviders }) => {
    const TOKEN = "0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa" as Address;
    const { result } = renderWithProviders(() => useHasPermit({ contractAddresses: [TOKEN] }), {
      signer: undefined,
    });

    await waitFor(() => expect(result.current.fetchStatus).toBe("idle"));
    expect(result.current.data).toBeUndefined();
  });

  test("mutation hooks mount and surface SignerNotConfiguredError on invoke", async ({
    renderWithProviders,
    tokenAddress,
  }) => {
    const { result } = renderWithProviders(
      () => useConfidentialTransfer({ address: tokenAddress }),
      { signer: undefined },
    );

    expect(result.current.mutate).toBeDefined();
    expect(result.current.isIdle).toBe(true);

    const recipient = "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB" as Address;
    result.current.mutate({ to: recipient, amount: 1n });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(SignerNotConfiguredError);
  });
});
