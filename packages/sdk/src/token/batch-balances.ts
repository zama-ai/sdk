import { type Address, getAddress } from "viem";
import { ConfigurationError, DecryptionFailedError, isFatalBatchError, ZamaError } from "../errors";
import type { EncryptedValue } from "../relayer/types";
import { toError } from "../utils";
import { requireChainAlignment } from "../utils/alignment";
import { assertBigint } from "../utils/assertions";
import { pLimit } from "../utils/concurrency";
import { isEncryptedValueZero } from "../utils/handles";
import type { ZamaSDK } from "../zama-sdk";
import type { BatchBalancesResult, BatchDecryptAsOptions, Token } from "./token";

/** {@link Token.batchBalancesOf}. */
export async function batchBalancesOf(
  tokens: Token[],
  owner: Address,
): Promise<BatchBalancesResult> {
  const results = new Map<Address, bigint>();
  const errors = new Map<Address, ZamaError>();
  if (tokens.length === 0) {
    return { results, errors };
  }

  const sdk = assertSameSdk(tokens);
  // Fail fast on chain mismatch before prompting the wallet for a signature.
  await requireChainAlignment("batchBalancesOf", sdk.signer, sdk.provider);
  // Pre-authorize the full token set in one wallet signature so subsequent
  // per-token decryptValues calls reuse the cached credentials.
  await sdk.permits.grantPermit(tokens.map((t) => t.address));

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
          value: await t.decryptBalance(owner, "batch-balances-of"),
        };
      } catch (reason) {
        // A fatal error (rejected signature, revoked KMS context, rate
        // limit) would fail every token: stop the batch.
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

  for (let i = 0; i < tokens.length; i++) {
    const tokenAddress = tokens[i]!.address;
    const outcome = outcomes[i]!;
    if (outcome.status === "aborted") {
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
    (await readBalanceHandlesBatch(tokens, normalizedAccount, errors, maxConcurrency));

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

async function readBalanceHandlesBatch(
  tokens: Token[],
  accountAddress: Address,
  errors: Map<Address, ZamaError>,
  maxConcurrency: number,
): Promise<Array<EncryptedValue | undefined>> {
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
    errors.set(
      token.address,
      outcome.reason instanceof ZamaError
        ? outcome.reason
        : new DecryptionFailedError(toError(outcome.reason).message, { cause: outcome.reason }),
    );
  }
  return encryptedValues;
}

/** Verify all tokens share the same SDK instance and return it. */
function assertSameSdk(tokens: Token[]): ZamaSDK {
  const sdk = tokens[0]!.sdk;
  for (let i = 1; i < tokens.length; i++) {
    if (tokens[i]!.sdk !== sdk) {
      throw new ConfigurationError(
        "All tokens in a batch operation must share the same ZamaSDK instance",
      );
    }
  }
  return sdk;
}
