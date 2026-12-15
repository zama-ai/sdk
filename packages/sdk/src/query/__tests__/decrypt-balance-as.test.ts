import { describe, expect, test } from "../../test-fixtures";
import { decryptBalanceAsMutationOptions } from "../decrypt-balance-as";

describe("decryptBalanceAsMutationOptions", () => {
  test("passes options through", async ({ createMockToken }) => {
    const readonlyToken = createMockToken();
    const options = decryptBalanceAsMutationOptions(readonlyToken);

    await options.mutationFn({
      delegatorAddress: "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B",
      accountAddress: "0x3C3C3C3C3c3C3c3C3C3C3C3C3c3c3c3c3c3c3c3C",
    });
    expect(readonlyToken.decryptBalanceAs).toHaveBeenCalledWith({
      delegatorAddress: "0x2b2B2B2b2B2b2B2b2B2b2b2b2B2B2b2b2B2b2B2B",
      accountAddress: "0x3C3C3C3C3c3C3c3C3C3C3C3C3c3c3c3c3c3c3c3C",
    });
  });
});
