import {
  ChainMismatchError,
  SignerNotConfiguredError,
  WalletAccountChangedError,
  WalletAccountNotReadyError,
} from "../../errors";
import { describe, expect, test, vi } from "../../test-fixtures";
import { USER } from "../../test-fixtures/constants";
import {
  requireAlignedWalletAccount,
  requireChainAlignment,
  requireSignerAccount,
} from "../alignment";

const OTHER = "0x2222222222222222222222222222222222222222";

describe("requireAlignedWalletAccount", () => {
  test("throws SignerNotConfiguredError when no signer is provided", async ({
    createMockProvider,
  }) => {
    const provider = createMockProvider();

    await expect(requireAlignedWalletAccount("op", undefined, provider)).rejects.toBeInstanceOf(
      SignerNotConfiguredError,
    );
  });

  test("returns the wallet account when chain IDs match", async ({
    createMockSigner,
    createMockProvider,
  }) => {
    const signer = createMockSigner();
    const provider = createMockProvider();

    const account = await requireAlignedWalletAccount("op", signer, provider);

    expect(account.chainId).toBe(31337);
    expect(signer.requireWalletAccount).toHaveBeenCalledWith("op");
  });

  test("throws ChainMismatchError when signer and provider chains differ", async ({
    createMockSigner,
    createMockProvider,
  }) => {
    const signer = createMockSigner();
    const provider = createMockProvider({ getChainId: vi.fn().mockResolvedValue(1) });

    await expect(requireAlignedWalletAccount("op", signer, provider)).rejects.toBeInstanceOf(
      ChainMismatchError,
    );
  });

  test("refreshes on WalletAccountNotReadyError and retries", async ({
    createMockSigner,
    createMockProvider,
  }) => {
    const account = {
      address: "0x1111111111111111111111111111111111111111",
      chainId: 31337,
    } as const;
    const requireWalletAccount = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new WalletAccountNotReadyError("op");
      })
      .mockReturnValueOnce(account);
    const refreshWalletAccount = vi.fn().mockResolvedValue(account);
    const signer = createMockSigner(undefined, { requireWalletAccount, refreshWalletAccount });
    const provider = createMockProvider();

    const result = await requireAlignedWalletAccount("op", signer, provider);

    expect(refreshWalletAccount).toHaveBeenCalledOnce();
    expect(requireWalletAccount).toHaveBeenCalledTimes(2);
    expect(result).toEqual(account);
  });

  test("rethrows non-WalletAccountNotReadyError errors without refresh", async ({
    createMockSigner,
    createMockProvider,
  }) => {
    const refreshWalletAccount = vi.fn();
    const signer = createMockSigner(undefined, {
      requireWalletAccount: vi.fn(() => {
        throw new Error("boom");
      }),
      refreshWalletAccount,
    });
    const provider = createMockProvider();

    await expect(requireAlignedWalletAccount("op", signer, provider)).rejects.toThrow("boom");
    expect(refreshWalletAccount).not.toHaveBeenCalled();
  });

  test("returns the wallet account when it is the expected one, in any address case", async ({
    createMockSigner,
    createMockProvider,
  }) => {
    const account = await requireAlignedWalletAccount(
      "op",
      createMockSigner(),
      createMockProvider(),
      USER.toLowerCase() as typeof USER,
    );

    expect(account.address).toBe(USER);
  });

  test("throws WalletAccountChangedError when the wallet is not on the expected account", async ({
    createMockSigner,
    createMockProvider,
  }) => {
    await expect(
      requireAlignedWalletAccount("op", createMockSigner(), createMockProvider(), OTHER),
    ).rejects.toMatchObject({
      name: "WalletAccountChangedError",
      operation: "op",
      expectedAddress: OTHER,
      actualAddress: USER,
    });
  });

  test("reports a chain switch before an account switch", async ({
    createMockSigner,
    createMockProvider,
  }) => {
    const provider = createMockProvider({ getChainId: vi.fn().mockResolvedValue(1) });

    await expect(
      requireAlignedWalletAccount("op", createMockSigner(), provider, OTHER),
    ).rejects.toBeInstanceOf(ChainMismatchError);
  });
});

describe("requireSignerAccount", () => {
  test("throws SignerNotConfiguredError when no signer is provided", () => {
    expect(() => requireSignerAccount("op", undefined)).toThrow(SignerNotConfiguredError);
  });

  test("returns the wallet account when it is the expected one", ({ createMockSigner }) => {
    expect(requireSignerAccount("op", createMockSigner(), USER)).toMatchObject({ address: USER });
  });

  test("throws WalletAccountChangedError when the wallet is not on the expected account", ({
    createMockSigner,
  }) => {
    expect(() => requireSignerAccount("op", createMockSigner(), OTHER)).toThrow(
      WalletAccountChangedError,
    );
  });
});

describe("requireChainAlignment", () => {
  test("returns the aligned chain ID", async ({ createMockSigner, createMockProvider }) => {
    await expect(
      requireChainAlignment("op", createMockSigner(), createMockProvider()),
    ).resolves.toBe(31337);
  });
});
