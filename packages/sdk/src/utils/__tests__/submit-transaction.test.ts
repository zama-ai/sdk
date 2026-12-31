import { getAddress } from "viem";
import {
  ChainMismatchError,
  TransactionRevertedError,
  WalletAccountChangedError,
} from "../../errors";
import { describe, expect, test, userOperationLog, vi } from "../../test-fixtures";
import type { GenericProvider, GenericSigner } from "../../types";
import { submitTransaction, type CheckedSender } from "../submit-transaction";

const OTHER = getAddress("0x5555555555555555555555555555555555555555");
const CONFIG = {
  address: getAddress("0x6666666666666666666666666666666666666666"),
  abi: [],
  functionName: "f",
  args: [],
} as const;

function submit(signer: GenericSigner, provider: GenericProvider, checked: CheckedSender) {
  return submitTransaction({
    operation: "transfer",
    signer,
    provider,
    config: CONFIG,
    checked,
    emit: vi.fn(),
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  });
}

describe("submitTransaction", () => {
  test("sends from the checked account", async ({ signer, provider, userAddress }) => {
    await expect(
      submit(signer, provider, { address: userAddress, chainId: 31337 }),
    ).resolves.toMatchObject({ txHash: "0xtxhash" });
  });

  test("does not send once the wallet is on another account", async ({ signer, provider }) => {
    await expect(submit(signer, provider, { address: OTHER, chainId: 31337 })).rejects.toThrow(
      WalletAccountChangedError,
    );
    expect(signer.writeContract).not.toHaveBeenCalled();
  });

  test("checks only the chain when no account is given", async ({ signer, provider }) => {
    await expect(submit(signer, provider, { chainId: 31337 })).resolves.toMatchObject({
      txHash: "0xtxhash",
    });
    await expect(submit(signer, provider, { chainId: 1 })).rejects.toMatchObject({
      constructor: ChainMismatchError,
      signerChainId: 31337,
      targetChainId: 1,
    });
    expect(signer.writeContract).toHaveBeenCalledOnce();
  });

  test("returns the mined hash when the sender sped the transaction up", async ({
    signer,
    provider,
  }) => {
    vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce({
      status: "success",
      logs: [],
      transactionHash: "0xspedup",
    });

    await expect(submit(signer, provider, { chainId: 31337 })).resolves.toMatchObject({
      txHash: "0xspedup",
    });
  });

  test("throws TransactionRevertedError when the signer's user operation failed", async ({
    signer,
    provider,
    userAddress,
  }) => {
    vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce({
      status: "success",
      logs: [userOperationLog(OTHER, true), userOperationLog(userAddress, false)],
    });

    await expect(
      submit(signer, provider, { address: userAddress, chainId: 31337 }),
    ).rejects.toBeInstanceOf(TransactionRevertedError);
  });

  test("returns the signer's logs when only another account's user operation failed", async ({
    signer,
    provider,
    userAddress,
  }) => {
    const signerOp = userOperationLog(userAddress, true);
    vi.mocked(provider.waitForTransactionReceipt).mockResolvedValueOnce({
      status: "success",
      logs: [userOperationLog(OTHER, false), signerOp],
    });

    await expect(
      submit(signer, provider, { address: userAddress, chainId: 31337 }),
    ).resolves.toEqual({ txHash: "0xtxhash", receipt: { status: "success", logs: [signerOp] } });
  });
});
