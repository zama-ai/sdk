import { type Address, maxUint256 } from "viem";
import { describe, expect, fakeChainTest, test as baseTest, vi } from "../../test-fixtures";
import { ZamaSDKEvents, type ZamaSDKEvent } from "../../events/sdk-events";
import { ZamaErrorCode } from "../../errors";

const OTHER_RECIPIENT = "0x8b8b8b8b8B8B8b8B8B8b8b8b8b8B8B8B8B8b8B8b" as Address;

const test = fakeChainTest.extend<{
  /** Deploys the wrapped token's pair; the user holds 1000 of the underlying. */
  deploy: (options?: { erc1363: boolean }) => void;
}>({
  deploy: async ({ fakeChain, tokenAddress, wrapperAddress, userAddress }, use) => {
    await use((options) => {
      fakeChain.deployPair({ underlying: tokenAddress, wrapper: wrapperAddress, ...options });
      fakeChain.mint(tokenAddress, userAddress, 1000n);
    });
  },
});

describe("WrappedToken.shield", () => {
  describe("approve and wrap", () => {
    test("moves the amount with an exact approval and reports both transactions", async ({
      deploy,
      fakeChain,
      wrappedToken: token,
      tokenAddress,
      wrapperAddress,
      userAddress,
    }) => {
      deploy();
      const onApprovalSubmitted = vi.fn();
      const onShieldSubmitted = vi.fn();

      const result = await token.shield(500n, { onApprovalSubmitted, onShieldSubmitted });

      expect(fakeChain.balanceOf(tokenAddress, userAddress)).toBe(500n);
      expect(fakeChain.balanceOf(wrapperAddress, userAddress)).toBe(500n);
      expect(await token.allowance(userAddress)).toBe(0n);
      expect(onApprovalSubmitted).toHaveBeenCalledOnce();
      expect(onShieldSubmitted).toHaveBeenCalledExactlyOnceWith(result.txHash);
    });

    test("sends no approval when the allowance is sufficient", async ({
      deploy,
      wrappedToken: token,
      userAddress,
    }) => {
      deploy();
      await token.approveUnderlying(1000n);
      const onApprovalSubmitted = vi.fn();

      await token.shield(100n, { onApprovalSubmitted });

      expect(onApprovalSubmitted).not.toHaveBeenCalled();
      expect(await token.allowance(userAddress)).toBe(900n);
    });

    test("leaves a max allowance with approvalStrategy max", async ({
      deploy,
      wrappedToken: token,
      userAddress,
    }) => {
      deploy();

      await token.shield(100n, { approvalStrategy: "max" });

      expect(await token.allowance(userAddress)).toBe(maxUint256);
    });

    test("completes even when callbacks throw", async ({
      deploy,
      fakeChain,
      wrappedToken: token,
      wrapperAddress,
      userAddress,
    }) => {
      deploy();
      const explode = () => {
        throw new Error("callback exploded");
      };

      await token.shield(100n, { onApprovalSubmitted: explode, onShieldSubmitted: explode });

      expect(fakeChain.balanceOf(wrapperAddress, userAddress)).toBe(100n);
    });
  });

  describe("ERC-1363 routing", () => {
    test("shields without an approval, ignoring approvalStrategy", async ({
      deploy,
      fakeChain,
      wrappedToken: token,
      wrapperAddress,
      userAddress,
    }) => {
      deploy({ erc1363: true });

      await token.shield(100n, { approvalStrategy: "max" });

      expect(fakeChain.balanceOf(wrapperAddress, userAddress)).toBe(100n);
      expect(await token.allowance(userAddress)).toBe(0n);
    });

    test("credits the user when `to` is their own address in lowercase", async ({
      deploy,
      fakeChain,
      wrappedToken: token,
      wrapperAddress,
      userAddress,
    }) => {
      deploy({ erc1363: true });

      await token.shield(100n, { to: userAddress.toLowerCase() as Address });

      expect(fakeChain.balanceOf(wrapperAddress, userAddress)).toBe(100n);
    });

    // A token that advertises ERC-1363 but fails must not open a second wallet prompt.
    test.for([
      { failure: "transferAndCall reverted", code: ZamaErrorCode.TransactionReverted },
      { failure: "User rejected the request", code: ZamaErrorCode.SigningRejected },
    ])(
      "does not fall back after: $failure",
      async ({ failure, code }, { deploy, wrappedToken: token, signer }) => {
        deploy({ erc1363: true });
        const writeContract = vi
          .spyOn(signer, "writeContract")
          .mockRejectedValueOnce(new Error(failure));

        await expect(token.shield(100n)).rejects.toMatchObject({ code });
        expect(writeContract).toHaveBeenCalledOnce();
      },
    );

    test("does not fall back when the receipt cannot be read", async ({
      deploy,
      wrappedToken: token,
      signer,
      provider,
    }) => {
      deploy({ erc1363: true });
      const writeContract = vi.spyOn(signer, "writeContract");
      vi.spyOn(provider, "waitForTransactionReceipt").mockRejectedValueOnce(
        new Error("network dropped"),
      );

      await expect(token.shield(100n)).rejects.toMatchObject({
        code: ZamaErrorCode.TransactionOutcomeUnknown,
      });
      expect(writeContract).toHaveBeenCalledOnce();
    });
  });

  test.for([{ erc1363: true }, { erc1363: false }])(
    "credits another recipient (ERC-1363: $erc1363)",
    async (
      { erc1363 },
      { deploy, fakeChain, wrappedToken: token, wrapperAddress, userAddress },
    ) => {
      deploy({ erc1363 });

      await token.shield(100n, { to: OTHER_RECIPIENT });

      expect(fakeChain.balanceOf(wrapperAddress, OTHER_RECIPIENT)).toBe(100n);
      expect(fakeChain.balanceOf(wrapperAddress, userAddress)).toBe(0n);
    },
  );

  describe("isPayable", () => {
    test("keeps a positive answer without asking the chain again", async ({
      deploy,
      wrappedToken: token,
      provider,
    }) => {
      deploy({ erc1363: true });
      expect(await token.isPayable()).toBe(true);

      vi.spyOn(provider, "readContract").mockRejectedValue(new Error("RPC down"));

      expect(await token.isPayable()).toBe(true);
    });

    test("is false without ERC-165, and stays false", async ({
      deploy,
      wrappedToken: token,
      provider,
    }) => {
      deploy();
      expect(await token.isPayable()).toBe(false);

      const readContract = vi.spyOn(provider, "readContract");

      expect(await token.isPayable()).toBe(false);
      expect(readContract).not.toHaveBeenCalled();
    });

    test("is false when the wrapper cannot be read, and stays false", async ({
      deploy,
      wrappedToken: token,
    }) => {
      expect(await token.isPayable()).toBe(false);

      deploy({ erc1363: true });

      expect(await token.isPayable()).toBe(false);
    });
  });

  describe("events", () => {
    test.for([
      { erc1363: true, shieldPath: "transferAndCall" },
      { erc1363: false, shieldPath: "approveAndWrap" },
    ])(
      "reports the $shieldPath path once",
      async ({ erc1363, shieldPath }, { deploy, createSDK, createWrappedToken }) => {
        deploy({ erc1363 });
        const emitted: ZamaSDKEvent[] = [];
        const token = createWrappedToken(createSDK({ onEvent: (event) => emitted.push(event) }));

        await token.shield(100n);

        expect(emitted.filter((event) => event.type === ZamaSDKEvents.ShieldSubmitted)).toEqual([
          expect.objectContaining({ shieldPath }),
        ]);
      },
    );

    test.for([
      { erc1363: true, operation: "shield:transferAndCall" },
      { erc1363: false, operation: "shield:approveAndWrap" },
    ])(
      "reports a failed $operation once",
      async ({ erc1363, operation }, { deploy, createSDK, createWrappedToken, signer }) => {
        deploy({ erc1363 });
        const emitted: ZamaSDKEvent[] = [];
        const token = createWrappedToken(createSDK({ onEvent: (event) => emitted.push(event) }));
        vi.spyOn(signer, "writeContract").mockRejectedValueOnce(new Error("reverted"));

        await expect(token.shield(100n, { approvalStrategy: "skip" })).rejects.toMatchObject({
          code: ZamaErrorCode.TransactionReverted,
        });

        expect(emitted.filter((event) => event.type === ZamaSDKEvents.TransactionError)).toEqual([
          expect.objectContaining({ operation }),
        ]);
      },
    );
  });

  baseTest(
    "shieldMutationOptions forwards options to token.shield",
    async ({ mockWrappedToken }) => {
      const { shieldMutationOptions } = await import("../../query/shield");
      const options = shieldMutationOptions(mockWrappedToken);

      await options.mutationFn({ amount: 1n, approvalStrategy: "max" });
      expect(mockWrappedToken.shield).toHaveBeenCalledWith(1n, { approvalStrategy: "max" });
    },
  );
});
