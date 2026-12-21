import { assert } from "vitest";
import { describe, expect, test, vi } from "../../test-fixtures";
import { DecryptionFailedError, RelayerRequestFailedError } from "../../errors";

const RELAYER_400_MESSAGE = "Relayer API error [validation_failed]: invalid request body";

describe("decrypt error classification", () => {
  test("throws a non-retryable RelayerRequestFailedError when the relayer returns 400", async ({
    relayer,
    token,
    handle,
    userAddress,
    provider,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(handle);
    const error = Object.assign(new Error(RELAYER_400_MESSAGE), { statusCode: 400 });
    vi.mocked(relayer.decryptValues).mockRejectedValue(error);

    const err = await token.balanceOf(userAddress).catch((error: unknown) => error);
    assert.instanceOf(err, RelayerRequestFailedError);
    expect(err).toMatchObject({ statusCode: 400, retryable: false, message: RELAYER_400_MESSAGE });
  });

  test("throws RelayerRequestFailedError for non-400 HTTP errors", async ({
    relayer,
    token,
    handle,
    userAddress,
    provider,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(handle);
    const error = new Error("Internal server error") as Error & { statusCode?: number };
    error.statusCode = 500;
    vi.mocked(relayer.decryptValues).mockRejectedValue(error);

    await expect(token.balanceOf(userAddress)).rejects.toBeInstanceOf(RelayerRequestFailedError);
    await expect(token.balanceOf(userAddress)).rejects.toMatchObject({ statusCode: 500 });
  });

  test("throws DecryptionFailedError for errors without statusCode", async ({
    relayer,
    token,
    handle,
    userAddress,
    provider,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(handle);
    vi.mocked(relayer.decryptValues).mockRejectedValue(new Error("unknown"));

    await expect(token.balanceOf(userAddress)).rejects.toBeInstanceOf(DecryptionFailedError);
  });

  test("throws RelayerRequestFailedError when sdk.decryptValues receives 400", async ({
    sdk,
    relayer,
    token,
    handle,
  }) => {
    const error = Object.assign(new Error(RELAYER_400_MESSAGE), { statusCode: 400 });
    vi.mocked(relayer.decryptValues).mockRejectedValue(error);

    const err = await sdk.decryption
      .decryptValues([{ encryptedValue: handle, contractAddress: token.address }])
      .catch((error: unknown) => error);
    assert.instanceOf(err, RelayerRequestFailedError);
    expect(err.statusCode).toBe(400);
  });

  test("passes through RelayerRequestFailedError without re-wrapping", async ({
    relayer,
    token,
    handle,
    userAddress,
    provider,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(handle);
    const original = new RelayerRequestFailedError("already typed", 503);
    vi.mocked(relayer.decryptValues).mockRejectedValue(original);

    await expect(token.balanceOf(userAddress)).rejects.toBe(original);
  });

  test("wraps non-Error thrown value with statusCode 400 as RelayerRequestFailedError", async ({
    relayer,
    token,
    handle,
    userAddress,
    provider,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(handle);
    vi.mocked(relayer.decryptValues).mockRejectedValue({ statusCode: 400, message: "bad" });

    const err = await token.balanceOf(userAddress).catch((error: unknown) => error);
    assert.instanceOf(err, RelayerRequestFailedError);
    expect(err.statusCode).toBe(400);
  });

  test("wraps non-Error thrown value with other statusCode as RelayerRequestFailedError", async ({
    relayer,
    token,
    handle,
    userAddress,
    provider,
  }) => {
    vi.mocked(provider.readContract).mockResolvedValue(handle);
    vi.mocked(relayer.decryptValues).mockRejectedValue({ statusCode: 502 });

    const err = await token.balanceOf(userAddress).catch((error) => error);
    expect(err).toBeInstanceOf(RelayerRequestFailedError);
    expect(err.statusCode).toBe(502);
  });
});
