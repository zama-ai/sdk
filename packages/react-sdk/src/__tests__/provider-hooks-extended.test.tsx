import { renderHook, waitFor } from "@testing-library/react";
import type { Address } from "@zama-fhe/sdk";
import { ConfigurationError, ERC7984_WRAPPER_INTERFACE_ID } from "@zama-fhe/sdk";
import { Component, type ReactNode } from "react";
import { describe, expect, test, vi } from "../test-fixtures";
import { useMetadataSuspense } from "../token/use-metadata";
import { useTotalSupplySuspense } from "../token/use-total-supply";
import { useWrapperDiscoverySuspense } from "../token/use-wrapper-discovery";

class ErrorBoundary extends Component<
  { children?: ReactNode; onError: (error: unknown) => void },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    this.props.onError(error);
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

describe("useMetadataSuspense", () => {
  test("returns metadata via suspense", async ({
    signer,
    tokenAddress,
    renderWithProviders,
    provider,
  }) => {
    vi.mocked(provider.readContract)
      .mockResolvedValueOnce("TestToken")
      .mockResolvedValueOnce("TT")
      .mockResolvedValueOnce(18);

    const { result } = renderWithProviders(() => useMetadataSuspense(tokenAddress), { signer });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ name: "TestToken", symbol: "TT", decimals: 18 });
  });
});

describe("useTotalSupplySuspense", () => {
  test("returns total supply via suspense", async ({
    signer,
    tokenAddress,
    renderWithProviders,
    provider,
  }) => {
    vi.mocked(provider.readContract).mockImplementation(async (config) => {
      if (config.functionName === "supportsInterface") {
        return config.args![0] === ERC7984_WRAPPER_INTERFACE_ID;
      }
      return 100000n;
    });

    const { result } = renderWithProviders(() => useTotalSupplySuspense(tokenAddress), { signer });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBe(100000n);
  });
});

describe("useWrapperDiscoverySuspense", () => {
  test("returns wrapper address via suspense", async ({
    signer,
    renderWithProviders,
    provider,
  }) => {
    const wrapperAddr = "0x4D4d4D4d4d4D4D4d4D4D4D4d4d4d4d4D4D4d4d4D" as Address;
    vi.mocked(provider.getChainId).mockResolvedValue(1);
    vi.mocked(provider.readContract).mockResolvedValue(wrapperAddr);

    const { result } = renderWithProviders(
      () =>
        useWrapperDiscoverySuspense({
          erc20Address: "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address,
        }),
      { signer },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBe(wrapperAddr);
  });

  test("throws ConfigurationError to the error boundary on a chain with no registry", async ({
    createWrapper,
    signer,
    provider,
  }) => {
    // Hardhat has no registry preset and the test config sets no registryAddresses.
    vi.mocked(provider.getChainId).mockResolvedValue(31337);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onError = vi.fn();
    const { Wrapper } = createWrapper({ signer });

    renderHook(
      () =>
        useWrapperDiscoverySuspense({
          erc20Address: "0x5e5E5e5e5E5e5E5E5e5E5E5e5e5E5E5E5e5E5E5e" as Address,
        }),
      {
        wrapper: ({ children }) => (
          <Wrapper>
            <ErrorBoundary onError={onError}>{children}</ErrorBoundary>
          </Wrapper>
        ),
      },
    );

    await waitFor(() => expect(onError).toHaveBeenCalled());
    expect(onError.mock.calls[0]![0]).toBeInstanceOf(ConfigurationError);
  });
});
