import type { DefaultOptions } from "@tanstack/react-query";
import { waitFor } from "@testing-library/react";
import { ConfigurationError, TokenListReadFailedError, WrappersRegistry } from "@zama-fhe/sdk";
import { hoodi, mainnet } from "@zama-fhe/sdk/chains";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { onTestFinished } from "vitest";
import { describe, expect, test, vi } from "../../test-fixtures";
import { useListPairs } from "../use-list-pairs";

/** Counts listings, restored when the test ends. */
function spyOnListPairs() {
  const spy = vi.spyOn(WrappersRegistry.prototype, "listPairs");
  onTestFinished(() => spy.mockRestore());
  return spy;
}

describe("useListPairs", () => {
  for (const { app, queries, registryDefaults = {}, listings } of [
    { app: "sets retry: false", queries: { retry: false }, listings: 1 },
    { app: "sets retry: 0", queries: { retry: 0 }, listings: 1 },
    { app: "sets a retry function that refuses", queries: { retry: () => false }, listings: 1 },
    { app: "sets retry: 1", queries: { retry: 1 }, listings: 2 },
    { app: "sets no retry default", queries: {}, listings: 4 },
    {
      app: "sets retry: false for registry keys over a global retry: 3",
      queries: { retry: 3 },
      registryDefaults: { retry: false },
      listings: 1,
    },
  ] satisfies {
    app: string;
    queries: DefaultOptions["queries"];
    registryDefaults?: { retry: boolean };
    listings: number;
  }[]) {
    test(`lists an unreadable token list ${listings} time(s) when the app ${app}`, async ({
      renderWithProviders,
      queryClient,
      provider,
    }) => {
      queryClient.setDefaultOptions({ queries: { ...queries, retryDelay: 0 } });
      queryClient.setQueryDefaults(zamaQueryKeys.wrappersRegistry.all, registryDefaults);
      vi.mocked(provider.getChainId).mockResolvedValue(mainnet.id);
      const fetchList = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(new Response(null, { status: 404 }));
      onTestFinished(() => fetchList.mockRestore());
      const listPairs = spyOnListPairs();

      const { result } = renderWithProviders(() => useListPairs());

      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.error).toBeInstanceOf(TokenListReadFailedError);
      expect(listPairs).toHaveBeenCalledTimes(listings);
    });
  }

  for (const [label, queries] of [
    ["sets no retry default", {}],
    ["retries every error", { retry: true }],
  ] as const) {
    test(`does not retry a chain without a token list when the app ${label}`, async ({
      renderWithProviders,
      queryClient,
      provider,
    }) => {
      queryClient.setDefaultOptions({ queries });
      vi.mocked(provider.getChainId).mockResolvedValue(hoodi.id);
      const listPairs = spyOnListPairs();

      const { result } = renderWithProviders(() => useListPairs());

      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.error).toBeInstanceOf(ConfigurationError);
      expect(listPairs).toHaveBeenCalledTimes(1);
    });
  }
});
