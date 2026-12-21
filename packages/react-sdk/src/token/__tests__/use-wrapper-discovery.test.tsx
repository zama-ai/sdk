import { describe, expect, test, vi } from "../../test-fixtures";
import { renderHook, waitFor } from "@testing-library/react";
import type { Address } from "viem";
import { useWrapperDiscovery } from "../use-wrapper-discovery";
const ERC20_ADDR = "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address;

describe("useWrapperDiscovery", () => {
  test("behavior: erc20Address: undefined -> defined", async ({
    createWrapper,
    signer,
    provider,
  }) => {
    const wrapperAddress = "0x7A7a7A7a7a7a7a7A7a7a7a7A7a7A7A7A7A7A7a7A" as Address;
    // Mainnet has a preset registry; this one is upgraded.
    vi.mocked(provider.getChainId).mockResolvedValue(1);
    vi.mocked(provider.readContract).mockResolvedValue(wrapperAddress);

    const ctx = createWrapper({ signer });
    const { result, rerender } = renderHook(
      ({ erc20Address }) => useWrapperDiscovery({ erc20Address }),
      { wrapper: ctx.Wrapper, initialProps: { erc20Address: undefined as Address | undefined } },
    );

    expect(result.current.isPending).toBe(true);
    expect(result.current.fetchStatus).toBe("idle");

    rerender({ erc20Address: ERC20_ADDR });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBe(wrapperAddress);
  });
});
