import { hashFn, zamaQueryKeys } from "@zama-fhe/sdk/query";
import { describe, expect, test } from "../../test-fixtures";
import { useQueries } from "../query";

describe("useQueries wrapper", () => {
  test("injects queryKeyHashFn on every query in the array", ({ renderWithProviders }) => {
    const { queryClient } = renderWithProviders(() =>
      useQueries({
        queries: [
          {
            queryKey: zamaQueryKeys.decryption.encryptedValue("0xabc"),
            queryFn: () => undefined as never,
            enabled: false,
          },
          {
            queryKey: zamaQueryKeys.decryption.encryptedValue("0xdef"),
            queryFn: () => undefined as never,
            enabled: false,
          },
        ],
      }),
    );

    const cache = queryClient.getQueryCache().getAll();
    expect(cache).toHaveLength(2);
    for (const query of cache) {
      expect(query.options.queryKeyHashFn).toBe(hashFn);
    }
  });
});
