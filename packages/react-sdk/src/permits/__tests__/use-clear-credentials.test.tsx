import { act } from "@testing-library/react";
import { Permits } from "@zama-fhe/sdk";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { afterEach, describe, expect, test, vi } from "../../test-fixtures";
import { useClearCredentials } from "../use-clear-credentials";

describe("useClearCredentials", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("cache: removes isAllowed and decryption queries after clearCredentials", async ({
    renderWithProviders,
  }) => {
    vi.spyOn(Permits.prototype, "clear").mockResolvedValue(undefined);
    const { result, queryClient } = renderWithProviders(() => useClearCredentials());
    queryClient.setQueryData(zamaQueryKeys.hasPermit.all, true);
    queryClient.setQueryData(zamaQueryKeys.decryption.all, { foo: 1n });

    await act(() => result.current.mutateAsync());

    expect(queryClient).toHaveCacheRemoved(zamaQueryKeys.hasPermit.all);
    expect(queryClient).toHaveCacheRemoved(zamaQueryKeys.decryption.all);
  });
});
