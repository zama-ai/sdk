import { QueryClient } from "@tanstack/query-core";
import { EncryptedValueTypeMismatchError, WalletAccountChangedError } from "../../errors";
import { describe, encryptedValueOfType, expect, test, vi } from "../../test-fixtures";
import { decryptValuesQueryOptions } from "../user-decrypt";
import type { Address } from "viem";
import type { TypedValue } from "@fhevm/sdk/types";

const CONTRACT = "0x1111111111111111111111111111111111111111" as Address;
const OTHER = "0x5555555555555555555555555555555555555555" as Address;

describe("decryptValuesQueryOptions", () => {
  test("decrypts encrypted values via sdk.decryption", async ({ sdk, relayer, signer }) => {
    const handle = ("0x" + "01".repeat(32)) as `0x${string}`;

    vi.mocked(relayer.decryptValues).mockResolvedValueOnce([
      { type: "uint64", value: 100n } as TypedValue,
    ]);

    const options = decryptValuesQueryOptions(
      sdk,
      [{ encryptedValue: handle, contractAddress: CONTRACT }],
      { walletAccount: signer.walletAccount.getSnapshot() },
    );
    const result = await options.queryFn({
      queryKey: options.queryKey,
      signal: AbortSignal.timeout(5000),
      meta: undefined,
    } as never);

    expect(result).toEqual({ [handle]: 100n });
  });

  test("without a signerContext decrypts through the public decryptValues", async ({
    sdk,
    relayer,
  }) => {
    const handle = ("0x" + "01".repeat(32)) as `0x${string}`;
    vi.mocked(relayer.decryptValues).mockResolvedValueOnce([
      { type: "uint64", value: 100n } as TypedValue,
    ]);
    const publicPath = vi.spyOn(sdk.decryption, "decryptValues");
    const pinnedPath = vi.spyOn(sdk.decryption, "decryptValuesForAccount");
    const inputs = [{ encryptedValue: handle, contractAddress: CONTRACT }];

    const options = decryptValuesQueryOptions(sdk, inputs);
    const result = await options.queryFn({ queryKey: options.queryKey } as never);

    expect(result).toEqual({ [handle]: 100n });
    expect(publicPath).toHaveBeenCalled();
    expect(pinnedPath).not.toHaveBeenCalled();
  });

  test("refuses to decrypt once the wallet is on another account than the queryKey", async ({
    sdk,
    relayer,
    signer,
  }) => {
    const handle = ("0x" + "01".repeat(32)) as `0x${string}`;
    const options = decryptValuesQueryOptions(
      sdk,
      [{ encryptedValue: handle, contractAddress: CONTRACT }],
      { walletAccount: signer.walletAccount.getSnapshot() },
    );
    vi.mocked(signer.requireWalletAccount).mockReturnValue({ address: OTHER, chainId: 31337 });

    const error = await Promise.resolve()
      .then(() => options.queryFn({ queryKey: options.queryKey } as never))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(WalletAccountChangedError);
    expect(error).toMatchObject({
      operation: "decryptValues",
      expectedAddress: signer.walletAccount.getSnapshot()!.address,
      actualAddress: OTHER,
    });
    expect(signer.signTypedData).not.toHaveBeenCalled();
    expect(relayer.decryptValues).not.toHaveBeenCalled();
  });

  test("refuses a refetch for another account even when its values are cached", async ({
    sdk,
    relayer,
    signer,
    storage,
  }) => {
    const handle = ("0x" + "01".repeat(32)) as `0x${string}`;
    vi.mocked(relayer.decryptValues).mockResolvedValueOnce([
      { type: "uint64", value: 100n } as TypedValue,
    ]);
    const options = decryptValuesQueryOptions(
      sdk,
      [{ encryptedValue: handle, contractAddress: CONTRACT }],
      { walletAccount: signer.walletAccount.getSnapshot() },
    );
    const context = { queryKey: options.queryKey } as never;
    await expect(options.queryFn(context)).resolves.toEqual({ [handle]: 100n });
    vi.mocked(signer.requireWalletAccount).mockReturnValue({ address: OTHER, chainId: 31337 });
    const storageGet = vi.spyOn(storage, "get");

    await expect(Promise.resolve().then(() => options.queryFn(context))).rejects.toBeInstanceOf(
      WalletAccountChangedError,
    );
    expect(storageGet).not.toHaveBeenCalled();
    expect(relayer.decryptValues).toHaveBeenCalledTimes(1);
  });

  test("rejects a typed decrypt of another FHE type even after an untyped fetch cached it", async ({
    sdk,
    relayer,
    signer,
  }) => {
    const encryptedValue = encryptedValueOfType("ebool");
    vi.mocked(relayer.decryptValues).mockResolvedValueOnce([
      { type: "bool", value: true } as TypedValue,
    ]);
    const inputs = [{ encryptedValue, contractAddress: CONTRACT }];
    const signerContext = { walletAccount: signer.walletAccount.getSnapshot() };
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    await expect(
      queryClient.fetchQuery(decryptValuesQueryOptions(sdk, inputs, signerContext)),
    ).resolves.toEqual({ [encryptedValue]: true });
    await expect(
      queryClient.fetchQuery(
        decryptValuesQueryOptions(sdk, inputs, signerContext, { type: "euint64" }),
      ),
    ).rejects.toBeInstanceOf(EncryptedValueTypeMismatchError);
  });

  test("disabled when inputs is empty", ({ sdk }) => {
    const options = decryptValuesQueryOptions(sdk, []);
    expect(options.enabled).toBe(false);
  });

  test("enabled when inputs are provided", ({ sdk, signer }) => {
    const handle = ("0x" + "01".repeat(32)) as `0x${string}`;

    const options = decryptValuesQueryOptions(
      sdk,
      [{ encryptedValue: handle, contractAddress: CONTRACT }],
      { walletAccount: signer.walletAccount.getSnapshot() },
    );
    expect(options.enabled).toBe(true);
  });

  test("disabled when wallet account is absent", ({ sdk }) => {
    const handle = ("0x" + "01".repeat(32)) as `0x${string}`;

    const options = decryptValuesQueryOptions(sdk, [
      { encryptedValue: handle, contractAddress: CONTRACT },
    ]);

    expect(options.enabled).toBe(false);
  });
});
