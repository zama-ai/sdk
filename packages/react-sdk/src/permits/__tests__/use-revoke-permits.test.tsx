import { act } from "@testing-library/react";
import { Permits } from "@zama-fhe/sdk";
import { zamaQueryKeys } from "@zama-fhe/sdk/query";
import { afterEach, describe, expect, test, vi } from "../../test-fixtures";
import { useRevokePermits } from "../use-revoke-permits";

describe("useRevokePermits", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("cache: removes isAllowed and decryption queries after revokePermits", async ({
    renderWithProviders,
    otherTokenAddress,
    tokenAddress,
  }) => {
    vi.spyOn(Permits.prototype, "revokePermits").mockResolvedValue(undefined);
    const { result, queryClient } = renderWithProviders(() => useRevokePermits());
    queryClient.setQueryData(zamaQueryKeys.hasPermit.all, true);
    queryClient.setQueryData(zamaQueryKeys.decryption.all, { foo: 1n });

    await act(() => result.current.mutateAsync([tokenAddress, otherTokenAddress]));

    expect(queryClient).toHaveCacheRemoved(zamaQueryKeys.hasPermit.all);
    expect(queryClient).toHaveCacheRemoved(zamaQueryKeys.decryption.all);
  });
});
