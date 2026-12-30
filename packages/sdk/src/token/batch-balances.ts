import { type Address, getAddress } from "viem";
import { confidentialBalanceOfContract } from "../contracts";
import { ConfigurationError, DecryptionFailedError, isFatalBatchError, ZamaError } from "../errors";
import type { EncryptedValue } from "../relayer/types";
import { toError } from "../utils";
import { requireAlignedWalletAccount } from "../utils/alignment";
import { assertBigint } from "../utils/assertions";
import { pLimit } from "../utils/concurrency";
import { hasStructuredRpcRateLimitSignal } from "../utils/error";
import { isEncryptedValueZero } from "../utils/handles";
import { readContracts } from "../utils/multicall";
import type { ZamaSDK } from "../zama-sdk";
import type { BatchBalancesResult, BatchDecryptAsOptions, Token } from "./token";

/**
 * {@link Token.batchBalancesOf}, for `account` when given.
 *
 * @throws if `account` is given and the wallet's account is not it.
 *   {@link WalletAccountChangedError}
 */
export async function batchBalancesOf(
  tokens: Token[],
  owner: Address,
  account?: Address,
): Promise<BatchBalancesResult> {
  if (tokens.length === 0) {
    return { results: new Map(), errors: new Map() };
  }
  const sdk = assertSameSdk(tokens);
  // Pins one account for every decrypt and refuses a chain or account switch before any prompt.
  const { address } = await requireAlignedWalletAccount(
    "batchBalancesOf",
    sdk.signer,
    sdk.provider,
    account,
  );
  const results = new Map<Address, bigint>();
  const errors = new Map<Address, ZamaError>();
  // Grant every token up front so the per-token decrypts reuse the permits.
  await sdk.permits.grantPermitForAccount(
    tokens.map((t) => t.address),
    address,
  );

  // `pLimit` cannot cancel calls that already started. The shared flag stops
  // the queued tokens from starting once a fatal error is seen, so they do
  // not each trigger their own recovery wallet prompt.
  let aborted = false;
  let fatal: unknown;

  const outcomes = await pLimit(
    tokens.map((t) => async () => {
      if (aborted) {
        return { status: "aborted" as const };
      }
      try {
        return {
          status: "fulfilled" as const,
          value: await t.decryptBalance(owner, "batch-balances-of", address),
        };
      } catch (reason) {
        // A fatal error (rejected signature, revoked KMS context, rate limit,
        // wallet account switch) would fail every token: stop the batch.
        if (isFatalBatchError(reason)) {
          aborted = true;
          fatal ??= reason;
          return { status: "aborted" as const };
        }
        return { status: "rejected" as const, reason };
      }
    }),
    5,
  );

  // Some tokens were never attempted after the abort, so a partial result
  // would be wrong: reject the whole call.
  if (fatal !== undefined) {
    throw fatal;
  }

  for (const [index, token] of tokens.entries()) {
    const tokenAddress = token.address;
    const outcome = outcomes[index];
    if (!outcome || outcome.status === "aborted") {
      continue;
    }
    if (outcome.status === "fulfilled") {
      results.set(tokenAddress, outcome.value);
    } else {
      const reason = outcome.reason;
      const error =
        reason instanceof ZamaError
          ? reason
          : new DecryptionFailedError(toError(reason).message, { cause: reason });
      errors.set(tokenAddress, error);
    }
  }

  // Total failure: surface the first error so callers know nothing decrypted.
  if (errors.size === tokens.length) {
    const firstError = errors.values().next().value;
    throw firstError ?? new DecryptionFailedError("All token balance decryptions failed");
  }

  return { results, errors };
}

/** {@link Token.batchDecryptBalancesAs}. */
export async function batchDecryptBalancesAs(
  tokens: Token[],
  options: BatchDecryptAsOptions,
): Promise<Map<Address, bigint>> {
  if (tokens.length === 0) {
    return new Map();
  }

  const sdk = assertSameSdk(tokens);
  const results = new Map<Address, bigint>();
  const errors = new Map<Address, ZamaError>();
  const normalizedAccount = options.accountAddress
    ? getAddress(options.accountAddress)
    : getAddress(options.delegatorAddress);
  const maxConcurrency = options.maxConcurrency ?? 10;
  if (options.encryptedValues && tokens.length !== options.encryptedValues.length) {
    throw new DecryptionFailedError(
      `tokens.length (${tokens.length}) must equal encryptedValues.length (${options.encryptedValues.length})`,
    );
  }
  const resolvedEncryptedValues =
    options.encryptedValues ??
    (await readBalanceHandlesBatch(sdk, tokens, normalizedAccount, errors, maxConcurrency));

  const decryptRequests: Array<{ token: Token; encryptedValue: EncryptedValue }> = [];
  for (const [index, token] of tokens.entries()) {
    const encryptedValue = resolvedEncryptedValues[index];
    if (!encryptedValue || errors.has(token.address)) {
      continue;
    }
    if (isEncryptedValueZero(encryptedValue)) {
      // Zero balance → skip the relayer; no decryption needed.
      results.set(token.address, 0n);
    } else {
      decryptRequests.push({ token, encryptedValue });
    }
  }

  if (decryptRequests.length > 0) {
    const decrypted = await sdk.decryption.delegatedBatchDecryptValues({
      encryptedInputs: decryptRequests.map(({ token, encryptedValue }) => ({
        encryptedValue,
        contractAddress: token.address,
      })),
      delegatorAddress: options.delegatorAddress,
      maxConcurrency,
      operation: "batch-decrypt-balances-as",
    });

    for (const [index, item] of decrypted.items.entries()) {
      const request = decryptRequests[index];
      if (!request) {
        continue;
      }
      if (item.error) {
        errors.set(request.token.address, item.error);
        continue;
      }
      const value = item.value;
      if (value === undefined) {
        errors.set(
          request.token.address,
          new DecryptionFailedError(
            `Batch delegated decryption returned no value for ${item.encryptedValue} on token ${request.token.address}`,
          ),
        );
        continue;
      }
      assertBigint(value, "batchDecryptBalancesAs: result[encryptedValue]");
      results.set(request.token.address, value);
    }
  }

  if (errors.size === 0) {
    return results;
  }

  if (options.onError) {
    const callbackErrors: Array<{ address: Address; error: Error }> = [];
    for (const [address, error] of errors) {
      try {
        results.set(address, options.onError(error, address));
      } catch (callbackError) {
        callbackErrors.push({ address, error: toError(callbackError) });
      }
    }
    if (callbackErrors.length > 0) {
      const message = callbackErrors
        .map(({ address, error }) => `${address}: ${error.message}`)
        .join("; ");
      throw new DecryptionFailedError(
        `Batch delegated decryption onError callback failed for ${callbackErrors.length} token(s): ${message}`,
        { cause: callbackErrors[0]?.error },
      );
    }
    return results;
  }

  const errorEntries = Array.from(errors.entries());
  const message = errorEntries.map(([addr, e]) => `${addr}: ${e.message}`).join("; ");
  throw new DecryptionFailedError(
    `Batch delegated decryption failed for ${errors.size} token(s): ${message}`,
    { cause: errorEntries[0]?.[1] },
  );
}

/**
 * Reads the encrypted balance of each token, in one multicall when the provider supports it.
 * A multicall rejects when one read reverts, so on failure each token is read on its own,
 * unless the RPC is rate limiting: then the error is recorded in `errors` for every token.
 *
 * @throws if a read fails with an error that would fail every token. {@link isFatalBatchError}
 */
async function readBalanceHandlesBatch(
  sdk: ZamaSDK,
  tokens: Token[],
  accountAddress: Address,
  errors: Map<Address, ZamaError>,
  maxConcurrency: number,
): Promise<Array<EncryptedValue | undefined>> {
  if (sdk.provider.multicall !== undefined && tokens.length > 1) {
    try {
      return await readContracts(
        sdk.provider,
        tokens.map((token) => confidentialBalanceOfContract(token.address, accountAddress)),
      );
    } catch (error) {
      if (isFatalBatchError(error)) {
        throw error;
      }
      if (hasStructuredRpcRateLimitSignal(error)) {
        for (const token of tokens) {
          errors.set(token.address, toBatchReadError(error));
        }
        return [];
      }
    }
  }

  // `pLimit` cannot cancel calls that already started. The shared flag stops
  // the queued tokens from re-hitting an endpoint that already failed for
  // the whole batch.
  let aborted = false;
  let fatal: unknown;

  const outcomes = await pLimit(
    tokens.map((token) => async () => {
      if (aborted) {
        return { status: "aborted" as const };
      }
      try {
        return {
          status: "fulfilled" as const,
          value: await token.confidentialBalanceOf(accountAddress),
        };
      } catch (reason) {
        if (isFatalBatchError(reason)) {
          aborted = true;
          fatal ??= reason;
          return { status: "aborted" as const };
        }
        return { status: "rejected" as const, reason };
      }
    }),
    maxConcurrency,
  );

  if (fatal !== undefined) {
    throw fatal;
  }

  const encryptedValues: Array<EncryptedValue | undefined> = [];
  for (const [index, token] of tokens.entries()) {
    const outcome = outcomes[index];
    if (!outcome || outcome.status === "aborted") {
      continue;
    }
    if (outcome.status === "fulfilled") {
      encryptedValues[index] = outcome.value;
      continue;
    }
    errors.set(token.address, toBatchReadError(outcome.reason));
  }
  return encryptedValues;
}

function toBatchReadError(reason: unknown): ZamaError {
  return reason instanceof ZamaError
    ? reason
    : new DecryptionFailedError(toError(reason).message, { cause: reason });
}

/** Verify all tokens share the same SDK instance and return it. */
function assertSameSdk([first, ...rest]: Token[]): ZamaSDK {
  if (first === undefined) {
    throw new ConfigurationError("A batch operation needs at least one token");
  }
  if (rest.some((token) => token.sdk !== first.sdk)) {
    throw new ConfigurationError(
      "All tokens in a batch operation must share the same ZamaSDK instance",
    );
  }
  return first.sdk;
}
