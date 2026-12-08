import type { EncryptValuesReturnType } from "@fhevm/sdk/actions/encrypt";
import type { TypedValue } from "@fhevm/sdk/types";
import { zeroAddress, type Address, type Hex } from "viem";
import {
  ChainMismatchError,
  DecryptionFailedError,
  SigningRejectedError,
  TransactionOutcomeUnknownError,
  TransactionReplacedError,
  TransactionRevertedError,
  WalletAccountChangedError,
  ZamaError,
  ZamaErrorCode,
} from "../../errors";
import { Topics } from "../../events";
import { describe, expect, test, userOperationLog, vi } from "../../test-fixtures";
import type { GenericProvider } from "../../types";
import type { TransactionReceipt } from "../../types/transaction";
import { ZERO_ENCRYPTED_VALUE } from "../../utils/handles";
import {
  loadPendingUnshields,
  pendingUnshieldsKey,
  savePendingUnshield,
} from "../pending-unshield";

const UNDERLYING = "0x9C9c9c9c9c9c9C9c9c9C9C9c9c9C9c9c9c9c9C9c" as Address;
const REQUEST_ID = ("0x" + "ff".repeat(32)) as `0x${string}`;

/**
 * Mocks `unwrapRequester` reads (answers in order, the last repeats) and
 * `persistAllowed` reads (`owned`). An `Error` answer rejects, and so does any
 * read without an answer.
 */
function mockUnwrapReads(
  provider: GenericProvider,
  {
    requesters = [],
    owned,
  }: { requesters?: readonly (Address | Error)[]; owned?: boolean | Error },
): void {
  let next = 0;
  vi.mocked(provider.readContract).mockImplementation(async (call: unknown) => {
    const { functionName } = call as { functionName: string };
    let answer: Address | boolean | Error | undefined;
    if (functionName === "persistAllowed") {
      answer = owned;
    } else if (functionName === "unwrapRequester" && requesters.length > 0) {
      answer = requesters[Math.min(next++, requesters.length - 1)];
    }
    if (answer === undefined) {
      throw new Error(`unexpected read ${functionName}`);
    }
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  });
}

function receiptWithUnwrapRequested(userAddress: Address, emitter?: Address): TransactionReceipt {
  return {
    logs: [
      {
        ...(emitter === undefined ? {} : { address: emitter }),
        topics: [
          Topics.UnwrapRequested,
          `0x000000000000000000000000${userAddress.slice(2)}`,
          REQUEST_ID,
        ],
        data: REQUEST_ID,
      },
    ],
  };
}

describe("WrappedToken", () => {
  describe("underlying / allowance", () => {
    test("reads the underlying token address", async ({ wrappedToken, provider }) => {
      vi.mocked(provider.readContract).mockResolvedValueOnce(UNDERLYING);

      const result = await wrappedToken.underlying();

      expect(result).toBe(UNDERLYING);
      expect(provider.readContract).toHaveBeenCalledWith(
        expect.objectContaining({ functionName: "underlying" }),
      );
    });

    test("reads the underlying ERC-20 allowance for the wrapper", async ({
      wrappedToken,
      provider,
      userAddress,
    }) => {
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(UNDERLYING) // #getUnderlying
        .mockResolvedValueOnce(500n); // allowance

      const allowance = await wrappedToken.allowance(userAddress);

      expect(allowance).toBe(500n);
      expect(provider.readContract).toHaveBeenCalledWith(
        expect.objectContaining({ functionName: "allowance" }),
      );
    });
  });

  describe("shield", () => {
    test("checks allowance and shields", async ({ signer, wrappedToken, provider }) => {
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(UNDERLYING) // #getUnderlying
        .mockResolvedValueOnce(false) // supportsInterface (ERC-1363)
        .mockResolvedValueOnce(1000n) // ERC-20 balanceOf
        .mockResolvedValueOnce(0n); // allowance

      const result = await wrappedToken.shield(100n);

      // approve + wrap = 2 writeContract calls
      expect(signer.writeContract).toHaveBeenCalledTimes(2);
      expect(signer.writeContract).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ functionName: "approve" }),
      );
      expect(signer.writeContract).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ functionName: "wrap" }),
      );
      expect(result.txHash).toBe("0xtxhash");
    });

    test.for([
      ["account", { address: UNDERLYING, chainId: 31337 }, WalletAccountChangedError],
      ["chain", { chainId: 1 }, ChainMismatchError],
    ] as const)(
      "sends nothing more once the wallet switches %s mid-flow",
      async ([, change, ErrorType], { signer, wrappedToken, provider, userAddress }) => {
        vi.mocked(provider.readContract)
          .mockResolvedValueOnce(UNDERLYING)
          .mockResolvedValueOnce(false) // supportsInterface (ERC-1363)
          .mockResolvedValueOnce(1000n)
          .mockResolvedValueOnce(0n);
        vi.mocked(signer.writeContract).mockImplementationOnce(async () => {
          vi.mocked(signer.requireWalletAccount).mockReturnValue({
            address: userAddress,
            ...change,
          });
          return "0xtxhash";
        });

        await expect(wrappedToken.shield(100n)).rejects.toBeInstanceOf(ErrorType);
        expect(signer.writeContract).toHaveBeenCalledOnce();
        expect(signer.writeContract).toHaveBeenCalledWith(
          expect.objectContaining({ functionName: "approve" }),
        );
      },
    );

    test("skips approval when allowance is sufficient", async ({
      signer,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(UNDERLYING)
        .mockResolvedValueOnce(false) // supportsInterface (ERC-1363)
        .mockResolvedValueOnce(1000n)
        .mockResolvedValueOnce(200n);

      await wrappedToken.shield(100n);

      expect(signer.writeContract).toHaveBeenCalledOnce();
      expect(signer.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({ functionName: "wrap" }),
      );
    });

    test("skips approval when approvalStrategy is skip", async ({
      signer,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(UNDERLYING)
        .mockResolvedValueOnce(false) // supportsInterface (ERC-1363)
        .mockResolvedValueOnce(1000n);

      await wrappedToken.shield(100n, { approvalStrategy: "skip" });

      // underlying + supportsInterface (ERC-1363) + balanceOf
      expect(provider.readContract).toHaveBeenCalledTimes(3);
      expect(signer.writeContract).toHaveBeenCalledOnce();
    });

    test("approves max uint256 with approvalStrategy max", async ({
      signer,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(UNDERLYING)
        .mockResolvedValueOnce(false) // supportsInterface (ERC-1363)
        .mockResolvedValueOnce(1000n)
        .mockResolvedValueOnce(0n);

      await wrappedToken.shield(100n, { approvalStrategy: "max" });

      expect(signer.writeContract).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          functionName: "approve",
          args: expect.arrayContaining([2n ** 256n - 1n]),
        }),
      );
    });

    test("resets to zero first when existing non-zero allowance (USDT handling)", async ({
      signer,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(UNDERLYING)
        .mockResolvedValueOnce(false) // supportsInterface (ERC-1363)
        .mockResolvedValueOnce(1000n)
        .mockResolvedValueOnce(50n); // existing non-zero allowance < amount

      await wrappedToken.shield(100n);

      // reset to zero, then approve exact, then wrap = 3 calls
      expect(signer.writeContract).toHaveBeenCalledTimes(3);
      expect(signer.writeContract).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ functionName: "approve", args: expect.arrayContaining([0n]) }),
      );
    });

    test("throws INSUFFICIENT_ERC20_BALANCE when ERC-20 balance too low", async ({
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(UNDERLYING)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(50n);

      await expect(wrappedToken.shield(100n)).rejects.toMatchObject({
        code: ZamaErrorCode.InsufficientERC20Balance,
      });
    });

    test("passes ERC-20 check when balance exactly equals amount (boundary)", async ({
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(UNDERLYING)
        .mockResolvedValueOnce(false) // supportsInterface (ERC-1363)
        .mockResolvedValueOnce(100n) // ERC-20 balanceOf === amount
        .mockResolvedValueOnce(1000n); // allowance >= amount

      const result = await wrappedToken.shield(100n);
      expect(result.txHash).toBe("0xtxhash");
    });

    test("wraps ERC-20 balanceOf read failure as ERC20_READ_FAILED", async ({
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(UNDERLYING)
        .mockResolvedValueOnce(false) // supportsInterface (ERC-1363)
        .mockRejectedValueOnce(new Error("RPC unavailable"));

      await expect(wrappedToken.shield(100n)).rejects.toMatchObject({
        code: ZamaErrorCode.ERC20ReadFailed,
      });
    });

    test("wraps write failure in TransactionReverted", async ({
      signer,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(UNDERLYING)
        .mockResolvedValueOnce(false) // supportsInterface (ERC-1363)
        .mockResolvedValueOnce(1000n); // ERC-20 balanceOf
      vi.mocked(signer.writeContract).mockRejectedValueOnce(new Error("tx failed"));

      await expect(wrappedToken.shield(100n, { approvalStrategy: "skip" })).rejects.toMatchObject({
        code: ZamaErrorCode.TransactionReverted,
      });
    });
  });

  describe("approveUnderlying", () => {
    test("defaults to max uint256 approval", async ({ signer, wrappedToken, provider }) => {
      vi.mocked(provider.readContract).mockResolvedValueOnce(UNDERLYING).mockResolvedValueOnce(0n); // currentAllowance

      await wrappedToken.approveUnderlying();

      expect(signer.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({
          functionName: "approve",
          args: expect.arrayContaining([2n ** 256n - 1n]),
        }),
      );
    });

    test("resets to zero first when existing non-zero allowance", async ({
      signer,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValueOnce(UNDERLYING).mockResolvedValueOnce(50n);

      await wrappedToken.approveUnderlying();

      expect(signer.writeContract).toHaveBeenCalledTimes(2);
      expect(signer.writeContract).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ args: expect.arrayContaining([0n]) }),
      );
    });

    test("accepts custom amount", async ({ signer, wrappedToken, provider }) => {
      vi.mocked(provider.readContract).mockResolvedValueOnce(UNDERLYING).mockResolvedValueOnce(0n);

      await wrappedToken.approveUnderlying(500n);

      expect(signer.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({ args: expect.arrayContaining([500n]) }),
      );
    });

    test("wraps error in TransactionReverted", async ({ signer, wrappedToken, provider }) => {
      vi.mocked(provider.readContract).mockResolvedValueOnce(UNDERLYING).mockResolvedValueOnce(0n);
      const rootCause = new Error("approve failed");
      vi.mocked(signer.writeContract).mockRejectedValueOnce(rootCause);

      const thrown = await wrappedToken.approveUnderlying().catch((error) => error);

      expect(thrown).toBeInstanceOf(TransactionRevertedError);
      expect(thrown).toMatchObject({ code: ZamaErrorCode.TransactionReverted });
      expect(thrown.cause).toBe(rootCause);
    });
  });

  describe("unwrap / unwrapAll", () => {
    test("unwrap encrypts amount, sends transaction, and returns the unwrapRequestId", async ({
      relayer,
      signer,
      userAddress,
      wrappedToken,
      wrapperAddress,
      provider,
    }) => {
      const unwrapRequestId = `0x${"cd".repeat(32)}` as const;
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({
        logs: [
          {
            topics: [
              Topics.UnwrapRequested,
              `0x000000000000000000000000${userAddress.slice(2)}`,
              unwrapRequestId,
            ],
            data: `0x${"00".repeat(32)}`,
          },
        ],
      });

      const result = await wrappedToken.unwrap(50n);

      expect(relayer.encryptValues).toHaveBeenCalledWith({
        values: [{ value: 50n, type: "euint64" }],
        contractAddress: wrapperAddress,
        userAddress,
        options: { operation: "unwrap" },
      });
      expect(signer.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({ functionName: "unwrap" }),
      );
      expect(result.txHash).toBe("0xtxhash");
      expect(result.unwrapRequestId).toBe(unwrapRequestId);
    });

    test("unwrap throws when the receipt has no UnwrapRequested event", async ({
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({ logs: [] });

      await expect(wrappedToken.unwrap(50n)).rejects.toMatchObject({
        code: ZamaErrorCode.TransactionReverted,
      });
    });

    test("unwrap throws EncryptionFailed when encrypt returns empty encrypted values", async ({
      relayer,
      wrappedToken,
      inputProof,
    }) => {
      vi.mocked(relayer.encryptValues).mockResolvedValueOnce({
        encryptedValues: [],
        inputProof,
      } as unknown as EncryptValuesReturnType);

      await expect(wrappedToken.unwrap(50n)).rejects.toMatchObject({
        code: ZamaErrorCode.EncryptionFailed,
      });
    });

    test("unwrapAll uses existing balance handle and sends to userAddress", async ({
      relayer,
      signer,
      userAddress,
      wrappedToken,
      handle,
      provider,
    }) => {
      const unwrapRequestId = `0x${"cd".repeat(32)}` as const;
      vi.mocked(provider.readContract).mockResolvedValue(handle);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({
        logs: [
          {
            topics: [
              Topics.UnwrapRequested,
              `0x000000000000000000000000${userAddress.slice(2)}`,
              unwrapRequestId,
            ],
            data: `0x${"00".repeat(32)}`,
          },
        ],
      });

      const result = await wrappedToken.unwrapAll();

      expect(relayer.encryptValues).not.toHaveBeenCalled();
      expect(signer.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({
          functionName: "unwrap",
          args: [userAddress, userAddress, handle],
        }),
      );
      expect(result.unwrapRequestId).toBe(unwrapRequestId);
    });

    test("unwrapAll throws when balance is zero", async ({ wrappedToken, provider }) => {
      vi.mocked(provider.readContract).mockResolvedValue(ZERO_ENCRYPTED_VALUE);

      await expect(wrappedToken.unwrapAll()).rejects.toThrow("balance is zero");
    });
  });

  describe("finalizeUnwrap", () => {
    test("calls decryptPublicValues and finalizes on-chain", async ({
      relayer,
      signer,
      wrappedToken,
    }) => {
      const unwrapRequestId = ("0x" + "ab".repeat(32)) as `0x${string}`;
      const result = await wrappedToken.finalizeUnwrap(unwrapRequestId);

      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledWith({
        encryptedValues: [unwrapRequestId],
        options: { operation: "finalize-unwrap" },
      });
      expect(signer.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({ functionName: "finalizeUnwrap" }),
      );
      expect(result.txHash).toBe("0xtxhash");
    });

    test("re-throws DecryptionFailedError from decryptPublicValues as-is", async ({
      relayer,
      wrappedToken,
    }) => {
      const original = new DecryptionFailedError("already wrapped");
      vi.mocked(relayer.decryptPublicValuesWithSignatures).mockRejectedValueOnce(original);

      await expect(wrappedToken.finalizeUnwrap("0xburn" as Address)).rejects.toBe(original);
    });

    test("wraps non-ZamaError from writeContract in TransactionReverted", async ({
      signer,
      wrappedToken,
    }) => {
      vi.mocked(signer.writeContract).mockRejectedValueOnce(new Error("tx failed"));

      await expect(wrappedToken.finalizeUnwrap("0xburn" as Address)).rejects.toMatchObject({
        code: ZamaErrorCode.TransactionReverted,
      });
    });
    test("throws UNSHIELD_ALREADY_FINALIZED without an unwrap hash when another finalize won the race", async ({
      signer,
      wrappedToken,
      wrapperAddress,
      provider,
    }) => {
      const unwrapRequestId = ("0x" + "ab".repeat(32)) as `0x${string}`;
      vi.mocked(signer.writeContract).mockRejectedValueOnce(
        new Error('The contract reverted with custom error "InvalidUnwrapRequest".'),
      );
      mockUnwrapReads(provider, { owned: true });

      const error = await wrappedToken.finalizeUnwrap(unwrapRequestId).catch((e: unknown) => e);
      expect(error).toMatchObject({
        code: ZamaErrorCode.UnshieldAlreadyFinalized,
        unwrapRequestId,
        unwrapTxHash: undefined,
      });
      expect((error as Error).cause).toBeInstanceOf(TransactionRevertedError);
      expect(provider.readContract).toHaveBeenCalledWith(
        expect.objectContaining({
          functionName: "persistAllowed",
          args: [unwrapRequestId, wrapperAddress],
        }),
      );
    });

    test("throws UNSHIELD_ALREADY_FINALIZED for a finalize with no readable receipt once the request is gone", async ({
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockRejectedValueOnce(new Error("RPC timeout"));
      mockUnwrapReads(provider, { requesters: [zeroAddress], owned: true });

      const error = await wrappedToken.finalizeUnwrap("0xburn" as Address).catch((e: unknown) => e);
      expect(error).toMatchObject({ code: ZamaErrorCode.UnshieldAlreadyFinalized });
      expect((error as Error).cause).toBeInstanceOf(TransactionOutcomeUnknownError);
    });

    test("throws UNSHIELD_ALREADY_FINALIZED for a finalize mined as reverted once the request is gone", async ({
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce({
        logs: [],
        status: "reverted",
      });
      mockUnwrapReads(provider, { requesters: [zeroAddress], owned: true });

      const error = await wrappedToken.finalizeUnwrap("0xburn" as Address).catch((e: unknown) => e);
      expect(error).toMatchObject({ code: ZamaErrorCode.UnshieldAlreadyFinalized });
      expect((error as Error).cause).toBeInstanceOf(TransactionRevertedError);
    });

    test("keeps TRANSACTION_REVERTED for a finalize mined as reverted while the request is still open", async ({
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce({
        logs: [],
        status: "reverted",
      });
      vi.mocked(provider.readContract).mockResolvedValueOnce(
        "0x1111111111111111111111111111111111111111" as Address,
      );

      await expect(wrappedToken.finalizeUnwrap("0xburn" as Address)).rejects.toMatchObject({
        code: ZamaErrorCode.TransactionReverted,
      });
    });

    test("keeps the InvalidUnwrapRequest revert for a request id of another wrapper", async ({
      signer,
      wrappedToken,
      provider,
    }) => {
      const revert = new Error('The contract reverted with custom error "InvalidUnwrapRequest".');
      vi.mocked(signer.writeContract).mockRejectedValueOnce(revert);
      mockUnwrapReads(provider, { owned: false });

      const error = await wrappedToken.finalizeUnwrap("0xburn" as Address).catch((e: unknown) => e);
      expect(error).toMatchObject({ code: ZamaErrorCode.TransactionReverted });
      expect((error as Error).cause).toBe(revert);
    });

    test("keeps TRANSACTION_REVERTED for a finalize mined as reverted on a request id of another wrapper", async ({
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce({
        logs: [],
        status: "reverted",
      });
      mockUnwrapReads(provider, { requesters: [zeroAddress], owned: false });

      await expect(wrappedToken.finalizeUnwrap("0xburn" as Address)).rejects.toMatchObject({
        code: ZamaErrorCode.TransactionReverted,
      });
    });

    test("keeps the original error when the ACL ownership read fails", async ({
      signer,
      wrappedToken,
      provider,
    }) => {
      const revert = new Error('The contract reverted with custom error "InvalidUnwrapRequest".');
      vi.mocked(signer.writeContract).mockRejectedValueOnce(revert);
      mockUnwrapReads(provider, { owned: new Error("RPC unavailable") });

      const error = await wrappedToken.finalizeUnwrap("0xburn" as Address).catch((e: unknown) => e);
      expect(error).toMatchObject({ code: ZamaErrorCode.TransactionReverted });
      expect((error as Error).cause).toBe(revert);
    });
  });

  describe("unshield orchestration", () => {
    const BURN_HANDLE = "0x" + "ff".repeat(32);

    test("unshield orchestrates unwrap → receipt → finalizeUnwrap", async ({
      relayer,
      signer,
      userAddress,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({
        logs: [
          {
            topics: [
              Topics.UnwrapRequested,
              `0x000000000000000000000000${userAddress.slice(2)}`,
              `0x${"ff".repeat(32)}`,
            ],
            data: `0x${"ff".repeat(32)}`,
          },
        ],
      });

      const result = await wrappedToken.unshield(50n, { skipBalanceCheck: true });

      expect(relayer.encryptValues).toHaveBeenCalledWith(
        expect.objectContaining({ options: { operation: "unshield" } }),
      );
      expect(signer.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({ functionName: "unwrap" }),
      );
      expect(provider.waitForTransactionReceipt).toHaveBeenCalledWith("0xtxhash");
      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledWith({
        encryptedValues: [BURN_HANDLE],
        options: { operation: "unshield" },
      });
      expect(signer.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({ functionName: "finalizeUnwrap" }),
      );
      expect(result.txHash).toBe("0xtxhash");
    });

    test("labels the unshield balance pre-flight with unshield", async ({
      userAddress,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({
        logs: [
          {
            topics: [
              Topics.UnwrapRequested,
              `0x000000000000000000000000${userAddress.slice(2)}`,
              `0x${"ff".repeat(32)}`,
            ],
            data: `0x${"ff".repeat(32)}`,
          },
        ],
      });
      const decryptBalance = vi.spyOn(wrappedToken, "decryptBalance").mockResolvedValue(1000n);

      await wrappedToken.unshield(50n);

      expect(decryptBalance).toHaveBeenCalledWith(userAddress, "unshield");
    });

    test("unshieldAll orchestrates unwrapAll → receipt → finalizeUnwrap", async ({
      relayer,
      userAddress,
      wrappedToken,
      handle,
      provider,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(handle);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({
        logs: [
          {
            topics: [
              Topics.UnwrapRequested,
              `0x000000000000000000000000${userAddress.slice(2)}`,
              `0x${"ff".repeat(32)}`,
            ],
            data: `0x${"ff".repeat(32)}`,
          },
        ],
      });

      const result = await wrappedToken.unshieldAll();

      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledWith({
        encryptedValues: [BURN_HANDLE],
        options: { operation: "unshield-all" },
      });
      expect(result.txHash).toBe("0xtxhash");
    });

    test("unshield throws when no UnwrapRequested event in receipt", async ({
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({ logs: [] });

      await expect(wrappedToken.unshield(50n, { skipBalanceCheck: true })).rejects.toThrow(
        "No UnwrapRequested event from this wrapper found in the unwrap receipt",
      );
    });

    test("resumeUnshield resumes from existing tx hash", async ({
      relayer,
      userAddress,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({
        logs: [
          {
            topics: [
              Topics.UnwrapRequested,
              `0x000000000000000000000000${userAddress.slice(2)}`,
              `0x${"ff".repeat(32)}`,
            ],
            data: `0x${"ff".repeat(32)}`,
          },
        ],
      });

      const result = await wrappedToken.resumeUnshield("0xprevioustx" as `0x${string}`);

      expect(provider.waitForTransactionReceipt).toHaveBeenCalledWith("0xprevioustx");
      expect(relayer.decryptPublicValuesWithSignatures).toHaveBeenCalledWith({
        encryptedValues: [BURN_HANDLE],
        options: { operation: "resume-unshield" },
      });
      expect(result.txHash).toBe("0xtxhash");
    });
  });

  describe("unshield persistence", () => {
    // A valid-hex tx hash: pending-unshield persistence round-trips through the
    // hex schema, which (correctly) rejects the "0xtxhash" placeholder.
    const UNWRAP_TX = ("0x" + "ab".repeat(32)) as `0x${string}`;

    test("unshield persists the unwrap tx hash so an interrupted finalize is recoverable", async ({
      relayer,
      signer,
      userAddress,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(signer.writeContract).mockResolvedValue(UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue(
        receiptWithUnwrapRequested(userAddress),
      );
      // Interrupt phase 2: public decryption (finalize) fails after the unwrap landed.
      vi.mocked(relayer.decryptPublicValuesWithSignatures).mockRejectedValue(
        new Error("finalize boom"),
      );
      await expect(wrappedToken.unshield(50n, { skipBalanceCheck: true })).rejects.toThrow();

      expect(await wrappedToken.getPendingUnshield()).toBe(UNWRAP_TX);
    });

    test.for([
      new TransactionRevertedError("reverted"),
      new TransactionReplacedError("cancelled by the sender", UNWRAP_TX, "cancelled"),
    ])(
      "unshield clears the pending entry when the unwrap receipt wait fails with $name",
      async (error, { signer, wrappedToken, wrapperAddress, storage, provider }) => {
        vi.mocked(signer.writeContract).mockResolvedValue(UNWRAP_TX);
        vi.mocked(provider.waitForTransactionReceipt).mockRejectedValue(error);

        await expect(wrappedToken.unshield(50n, { skipBalanceCheck: true })).rejects.toBe(error);
        expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([]);
      },
    );

    test("unshieldAll clears the pending entry when the unwrap receipt wait fails with a revert", async ({
      signer,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
      handle,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValue(handle);
      vi.mocked(signer.writeContract).mockResolvedValue(UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockRejectedValue(
        new TransactionRevertedError("reverted"),
      );

      await expect(wrappedToken.unshieldAll()).rejects.toBeInstanceOf(TransactionRevertedError);
      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([]);
    });

    test("unshield keeps the pending entry when the unwrap outcome is unknown", async ({
      signer,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      vi.mocked(signer.writeContract).mockResolvedValue(UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockRejectedValue(
        new TransactionOutcomeUnknownError("no receipt", UNWRAP_TX),
      );

      await expect(wrappedToken.unshield(50n, { skipBalanceCheck: true })).rejects.toBeInstanceOf(
        TransactionOutcomeUnknownError,
      );
      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([UNWRAP_TX]);
    });

    test("unshield keeps an earlier pending entry when the wallet rejects the unwrap", async ({
      signer,
      wrappedToken,
      wrapperAddress,
      storage,
    }) => {
      const earlierUnwrapTx = `0x${"ab".repeat(32)}` as const;
      await savePendingUnshield(storage, wrapperAddress, earlierUnwrapTx);
      vi.mocked(signer.writeContract).mockRejectedValue(new Error("User rejected the request."));

      await expect(wrappedToken.unshield(50n, { skipBalanceCheck: true })).rejects.toBeInstanceOf(
        SigningRejectedError,
      );
      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([earlierUnwrapTx]);
    });

    test("unshield clears the pending entry when the unwrap receipt has no UnwrapRequested event", async ({
      signer,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      vi.mocked(signer.writeContract).mockResolvedValue(UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({ logs: [] });

      await expect(wrappedToken.unshield(50n, { skipBalanceCheck: true })).rejects.toBeInstanceOf(
        TransactionRevertedError,
      );
      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([]);
    });

    test("unshield keeps the pending entry when its user operation failed after the unwrap request opened", async ({
      signer,
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      vi.mocked(signer.writeContract).mockResolvedValue(UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({
        status: "success",
        logs: [
          ...receiptWithUnwrapRequested(userAddress).logs,
          userOperationLog(userAddress, false),
        ],
      });

      await expect(wrappedToken.unshield(50n, { skipBalanceCheck: true })).rejects.toBeInstanceOf(
        TransactionRevertedError,
      );
      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([UNWRAP_TX]);
    });

    test("unshield clears the pending entry when its user operation failed before the unwrap request", async ({
      signer,
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      vi.mocked(signer.writeContract).mockResolvedValue(UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({
        status: "success",
        logs: [userOperationLog(userAddress, false)],
      });

      await expect(wrappedToken.unshield(50n, { skipBalanceCheck: true })).rejects.toBeInstanceOf(
        TransactionRevertedError,
      );
      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([]);
    });

    test("unshield keeps the pending entry when the finalize user operation failed", async ({
      signer,
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      vi.mocked(signer.writeContract).mockResolvedValue(UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt)
        .mockResolvedValueOnce(receiptWithUnwrapRequested(userAddress))
        .mockResolvedValue({ status: "success", logs: [userOperationLog(userAddress, false)] });

      await expect(wrappedToken.unshield(50n, { skipBalanceCheck: true })).rejects.toThrow();
      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([UNWRAP_TX]);
    });

    test("unshield clears persisted state once finalize succeeds", async ({
      signer,
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      // Seed a stale pending entry to prove the success path clears it.
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(signer.writeContract).mockResolvedValue(UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue(
        receiptWithUnwrapRequested(userAddress),
      );

      await wrappedToken.unshield(50n, { skipBalanceCheck: true });

      expect(await wrappedToken.getPendingUnshield()).toBeNull();
    });

    test("resumeUnshield clears persisted state once it finalizes", async ({
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue(
        receiptWithUnwrapRequested(userAddress),
      );

      await wrappedToken.resumeUnshield(UNWRAP_TX);

      expect(await wrappedToken.getPendingUnshield()).toBeNull();
    });

    test("getPendingUnshield returns the saved unwrap tx hash, or null when none", async ({
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      expect(await wrappedToken.getPendingUnshield()).toBeNull();

      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce(
        receiptWithUnwrapRequested(userAddress),
      );
      expect(await wrappedToken.getPendingUnshield()).toBe(UNWRAP_TX);
    });
  });

  describe("stale pending-unshield self-healing", () => {
    const UNWRAP_TX = ("0x" + "ab".repeat(32)) as `0x${string}`;
    const REQUESTER = "0x1111111111111111111111111111111111111111" as Address;

    test("getPendingUnshield clears an entry whose request was already finalized", async ({
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce(
        receiptWithUnwrapRequested(userAddress),
      );
      vi.mocked(provider.readContract).mockResolvedValueOnce(zeroAddress);

      expect(await wrappedToken.getPendingUnshield()).toBeNull();

      expect(provider.waitForTransactionReceipt).toHaveBeenCalledWith(UNWRAP_TX);
      expect(provider.readContract).toHaveBeenCalledWith(
        expect.objectContaining({ functionName: "unwrapRequester", args: [REQUEST_ID] }),
      );
      expect(await storage.get(pendingUnshieldsKey(wrapperAddress))).toBeNull();
    });

    test("getPendingUnshield keeps an open entry", async ({
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce(
        receiptWithUnwrapRequested(userAddress),
      );
      vi.mocked(provider.readContract).mockResolvedValueOnce(REQUESTER);

      expect(await wrappedToken.getPendingUnshield()).toBe(UNWRAP_TX);
      expect(await storage.get(pendingUnshieldsKey(wrapperAddress))).not.toBeNull();
    });

    test("getPendingUnshield fails open when the verification read fails", async ({
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce(
        receiptWithUnwrapRequested(userAddress),
      );
      vi.mocked(provider.readContract).mockRejectedValueOnce(new Error("RPC unavailable"));

      expect(await wrappedToken.getPendingUnshield()).toBe(UNWRAP_TX);
      expect(await storage.get(pendingUnshieldsKey(wrapperAddress))).not.toBeNull();
    });

    test("getPendingUnshield fails open when the receipt fetch fails", async ({
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockRejectedValueOnce(
        new Error("RPC unavailable"),
      );

      expect(await wrappedToken.getPendingUnshield()).toBe(UNWRAP_TX);
      expect(await storage.get(pendingUnshieldsKey(wrapperAddress))).not.toBeNull();
    });

    test("resumeUnshield throws UNSHIELD_ALREADY_FINALIZED and clears storage when the request is consumed", async ({
      signer,
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce(
        receiptWithUnwrapRequested(userAddress),
      );
      vi.mocked(provider.readContract).mockResolvedValueOnce(zeroAddress);

      await expect(wrappedToken.resumeUnshield(UNWRAP_TX)).rejects.toMatchObject({
        code: ZamaErrorCode.UnshieldAlreadyFinalized,
        unwrapTxHash: UNWRAP_TX,
        unwrapRequestId: REQUEST_ID,
      });

      expect(signer.writeContract).not.toHaveBeenCalled();
      expect(await storage.get(pendingUnshieldsKey(wrapperAddress))).toBeNull();
    });

    test("resumeUnshield proceeds when the pre-check read fails (fail open)", async ({
      userAddress,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue(
        receiptWithUnwrapRequested(userAddress),
      );
      vi.mocked(provider.readContract).mockRejectedValueOnce(new Error("RPC unavailable"));

      const result = await wrappedToken.resumeUnshield(UNWRAP_TX);
      expect(result.txHash).toBe("0xtxhash");
    });

    test("resumeUnshield maps a losing finalize race to UNSHIELD_ALREADY_FINALIZED and clears storage", async ({
      signer,
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue(
        receiptWithUnwrapRequested(userAddress),
      );
      mockUnwrapReads(provider, { requesters: [REQUESTER] }); // pre-check: still open
      vi.mocked(signer.writeContract).mockRejectedValueOnce(
        new Error('The contract reverted with custom error "InvalidUnwrapRequest".'),
      );

      const error = await wrappedToken.resumeUnshield(UNWRAP_TX).catch((e: unknown) => e);
      expect(error).toMatchObject({
        code: ZamaErrorCode.UnshieldAlreadyFinalized,
        unwrapTxHash: UNWRAP_TX,
      });
      expect((error as Error).cause).toBeInstanceOf(TransactionRevertedError);
      expect(await storage.get(pendingUnshieldsKey(wrapperAddress))).toBeNull();
    });

    test("resumeUnshield maps a finalize mined as reverted after a concurrent finalize to UNSHIELD_ALREADY_FINALIZED", async ({
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt)
        .mockResolvedValueOnce(receiptWithUnwrapRequested(userAddress))
        .mockResolvedValueOnce({ logs: [], status: "reverted" });
      // Pre-check: still open. After the reverted finalize: gone.
      mockUnwrapReads(provider, { requesters: [REQUESTER, zeroAddress] });

      await expect(wrappedToken.resumeUnshield(UNWRAP_TX)).rejects.toMatchObject({
        code: ZamaErrorCode.UnshieldAlreadyFinalized,
      });
      expect(await storage.get(pendingUnshieldsKey(wrapperAddress))).toBeNull();
    });

    test("resumeUnshield maps a finalize with no readable receipt to UNSHIELD_ALREADY_FINALIZED once the request is gone", async ({
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt)
        .mockResolvedValueOnce(receiptWithUnwrapRequested(userAddress))
        .mockRejectedValueOnce(new Error("RPC timeout"));
      // Pre-check: still open. After the finalize: gone.
      mockUnwrapReads(provider, { requesters: [REQUESTER, zeroAddress] });

      await expect(wrappedToken.resumeUnshield(UNWRAP_TX)).rejects.toMatchObject({
        code: ZamaErrorCode.UnshieldAlreadyFinalized,
      });
      expect(await storage.get(pendingUnshieldsKey(wrapperAddress))).toBeNull();
    });

    test("resumeUnshield rejects an unwrap transaction that reverted", async ({
      signer,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce({
        logs: [],
        status: "reverted",
      });

      await expect(wrappedToken.resumeUnshield(UNWRAP_TX)).rejects.toMatchObject({
        code: ZamaErrorCode.TransactionReverted,
      });
      expect(signer.writeContract).not.toHaveBeenCalled();
    });

    test("resumeUnshield rejects a tx hash whose UnwrapRequested event came from another wrapper", async ({
      userAddress,
      wrappedToken,
      provider,
    }) => {
      const FOREIGN_WRAPPER = "0x2222222222222222222222222222222222222222" as Address;
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce(
        receiptWithUnwrapRequested(userAddress, FOREIGN_WRAPPER),
      );

      await expect(wrappedToken.resumeUnshield(UNWRAP_TX)).rejects.toThrow(
        "opened no unwrap request from this wrapper",
      );
    });

    test("resumeUnshield throws UNWRAP_NOT_MINED at once and keeps the entry when the unwrap is not mined", async ({
      signer,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      provider.getTransactionReceipt = vi.fn().mockResolvedValue(null);

      await expect(wrappedToken.resumeUnshield(UNWRAP_TX)).rejects.toMatchObject({
        code: ZamaErrorCode.UnwrapNotMined,
        unwrapTxHash: UNWRAP_TX,
      });
      expect(provider.waitForTransactionReceipt).not.toHaveBeenCalled();
      expect(signer.writeContract).not.toHaveBeenCalled();
      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([UNWRAP_TX]);
    });

    test("resumeUnshield throws TRANSACTION_OUTCOME_UNKNOWN and keeps the entry when the unwrap receipt cannot be read", async ({
      signer,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      provider.getTransactionReceipt = vi.fn().mockRejectedValue(new Error("RPC down"));

      await expect(wrappedToken.resumeUnshield(UNWRAP_TX)).rejects.toMatchObject({
        code: ZamaErrorCode.TransactionOutcomeUnknown,
        txHash: UNWRAP_TX,
      });
      expect(signer.writeContract).not.toHaveBeenCalled();
      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([UNWRAP_TX]);
    });

    test("unshield saves the unwrap tx hash before waiting for its receipt", async ({
      signer,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      vi.mocked(signer.writeContract).mockResolvedValue(UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockRejectedValue(new Error("RPC timeout"));

      await expect(wrappedToken.unshield(50n, { skipBalanceCheck: true })).rejects.toThrow();

      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([UNWRAP_TX]);
    });

    test("a second unshield on the same wrapper keeps the first one's entry", async ({
      relayer,
      signer,
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      const SECOND_TX = ("0x" + "cd".repeat(32)) as Hex;
      vi.mocked(signer.writeContract)
        .mockResolvedValueOnce(UNWRAP_TX)
        .mockResolvedValueOnce(SECOND_TX)
        .mockResolvedValueOnce(("0x" + "ef".repeat(32)) as Hex);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue(
        receiptWithUnwrapRequested(userAddress),
      );
      // The first unshield stops before its finalize; the second one finishes.
      vi.mocked(relayer.decryptPublicValuesWithSignatures).mockRejectedValueOnce(
        new Error("interrupt"),
      );

      await expect(wrappedToken.unshield(50n, { skipBalanceCheck: true })).rejects.toThrow();
      await wrappedToken.unshield(50n, { skipBalanceCheck: true });

      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([UNWRAP_TX]);
    });

    test("getPendingUnshield clears an entry whose unwrap reverted and reports the next one", async ({
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      const REVERTED_TX = ("0x" + "dd".repeat(32)) as Hex;
      await savePendingUnshield(storage, wrapperAddress, REVERTED_TX);
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockImplementation(async (hash) =>
        hash === REVERTED_TX
          ? { status: "reverted", logs: [] }
          : receiptWithUnwrapRequested(userAddress),
      );
      vi.mocked(provider.readContract).mockResolvedValue(REQUESTER);

      expect(await wrappedToken.getPendingUnshield()).toBe(UNWRAP_TX);
      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([UNWRAP_TX]);
    });

    test("getPendingUnshield reports an open entry before one it could not verify", async ({
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      const DROPPED_TX = ("0x" + "dd".repeat(32)) as Hex;
      await savePendingUnshield(storage, wrapperAddress, DROPPED_TX);
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockImplementation(async (hash) => {
        if (hash === DROPPED_TX) {
          throw new Error("timed out while waiting for transaction receipt");
        }
        return receiptWithUnwrapRequested(userAddress);
      });
      vi.mocked(provider.readContract).mockResolvedValue(REQUESTER);

      expect(await wrappedToken.getPendingUnshield()).toBe(UNWRAP_TX);
    });

    test("getPendingUnshield looks receipts up without waiting, and keeps an unmined entry", async ({
      userAddress,
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      const UNMINED_TX = ("0x" + "dd".repeat(32)) as Hex;
      provider.getTransactionReceipt = vi.fn(async (hash: Hex) =>
        hash === UNMINED_TX ? null : receiptWithUnwrapRequested(userAddress),
      );
      await savePendingUnshield(storage, wrapperAddress, UNMINED_TX);
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.readContract).mockResolvedValue(REQUESTER);

      expect(await wrappedToken.getPendingUnshield()).toBe(UNWRAP_TX);
      expect(provider.waitForTransactionReceipt).not.toHaveBeenCalled();
      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([UNMINED_TX, UNWRAP_TX]);
    });

    test("getPendingUnshield stops waiting for a receipt after a short timeout", async ({
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      vi.useFakeTimers();
      try {
        await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
        vi.mocked(provider.waitForTransactionReceipt).mockReturnValue(new Promise(() => {}));
        const pending = wrappedToken.getPendingUnshield();
        await vi.advanceTimersByTimeAsync(5_000);
        expect(await pending).toBe(UNWRAP_TX);
      } finally {
        vi.useRealTimers();
      }
    });

    test("an unwrap mined without opening a request (replaced or cancelled) is cleared", async ({
      wrappedToken,
      wrapperAddress,
      storage,
      provider,
    }) => {
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({
        logs: [],
        status: "success",
      });

      expect(await wrappedToken.getPendingUnshield()).toBeNull();
      await savePendingUnshield(storage, wrapperAddress, UNWRAP_TX);
      await expect(wrappedToken.resumeUnshield(UNWRAP_TX)).rejects.toMatchObject({
        code: ZamaErrorCode.TransactionReverted,
      });
      expect(await loadPendingUnshields(storage, wrapperAddress)).toEqual([]);
    });
  });

  describe("balance validation: unshield", () => {
    test("throws INSUFFICIENT_CONFIDENTIAL_BALANCE when balance is zero handle", async ({
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValueOnce(ZERO_ENCRYPTED_VALUE);

      await expect(wrappedToken.unshield(100n)).rejects.toMatchObject({
        code: ZamaErrorCode.InsufficientConfidentialBalance,
      });
    });

    test("passes validation when balance exactly equals amount (boundary)", async ({
      relayer,
      wrappedToken,
      handle,
      userAddress,
      provider,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValueOnce(handle);
      vi.mocked(relayer.decryptValues).mockResolvedValueOnce([
        { type: "uint64", value: 100n } as TypedValue,
      ]);

      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({
        logs: [
          {
            topics: [
              Topics.UnwrapRequested,
              `0x000000000000000000000000${userAddress.slice(2)}`,
              `0x${"ff".repeat(32)}`,
            ],
            data: `0x${"ff".repeat(32)}`,
          },
        ],
      });

      const result = await wrappedToken.unshield(100n);
      expect(result.txHash).toBe("0xtxhash");
    });

    test("does not send the unwrap after a switch during the balance check", async ({
      relayer,
      signer,
      wrappedToken,
      handle,
      userAddress,
      provider,
    }) => {
      vi.mocked(provider.readContract).mockResolvedValueOnce(handle);
      vi.mocked(relayer.decryptValues).mockImplementationOnce(async () => {
        vi.mocked(signer.requireWalletAccount).mockReturnValue({
          address: UNDERLYING,
          chainId: 31337,
        });
        return [{ type: "uint64", value: 100n } as TypedValue];
      });

      await expect(wrappedToken.unshield(100n)).rejects.toMatchObject({
        constructor: WalletAccountChangedError,
        expectedAddress: userAddress,
        actualAddress: UNDERLYING,
      });
      expect(signer.writeContract).not.toHaveBeenCalled();
    });

    test("skipBalanceCheck: true bypasses confidential validation", async ({
      userAddress,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({
        logs: [
          {
            topics: [
              Topics.UnwrapRequested,
              `0x000000000000000000000000${userAddress.slice(2)}`,
              `0x${"ff".repeat(32)}`,
            ],
            data: `0x${"ff".repeat(32)}`,
          },
        ],
      });

      const result = await wrappedToken.unshield(50n, { skipBalanceCheck: true });
      expect(result.txHash).toBe("0xtxhash");
    });

    test("passes callbacks alongside skipBalanceCheck", async ({
      userAddress,
      wrappedToken,
      provider,
    }) => {
      vi.mocked(provider.waitForTransactionReceipt).mockResolvedValue({
        logs: [
          {
            topics: [
              Topics.UnwrapRequested,
              `0x000000000000000000000000${userAddress.slice(2)}`,
              `0x${"ff".repeat(32)}`,
            ],
            data: `0x${"ff".repeat(32)}`,
          },
        ],
      });

      const onUnwrapSubmitted = vi.fn();
      const result = await wrappedToken.unshield(50n, {
        skipBalanceCheck: true,
        onUnwrapSubmitted,
      });
      expect(result.txHash).toBe("0xtxhash");
      expect(onUnwrapSubmitted).toHaveBeenCalled();
    });
  });

  describe("ZamaError re-throw", () => {
    test("shield re-throws ZamaError from approve", async ({ signer, wrappedToken, provider }) => {
      vi.mocked(provider.readContract)
        .mockResolvedValueOnce(UNDERLYING)
        .mockResolvedValueOnce(false) // supportsInterface (ERC-1363)
        .mockResolvedValueOnce(1000n)
        .mockResolvedValueOnce(0n);
      const original = new ZamaError(ZamaErrorCode.TransactionReverted, "already wrapped");
      vi.mocked(signer.writeContract).mockRejectedValueOnce(original);

      await expect(wrappedToken.shield(100n)).rejects.toBe(original);
    });

    test("unwrap re-throws ZamaError from writeContract", async ({ signer, wrappedToken }) => {
      const original = new ZamaError(ZamaErrorCode.TransactionReverted, "already wrapped");
      vi.mocked(signer.writeContract).mockRejectedValueOnce(original);

      await expect(wrappedToken.unwrap(50n)).rejects.toBe(original);
    });
  });
});
