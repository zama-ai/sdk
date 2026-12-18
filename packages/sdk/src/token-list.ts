import { type Address, getAddress } from "viem";
import { z } from "zod/mini";
import type { TokenWrapperPair } from "./contracts";
import { TokenListReadFailedError } from "./errors/registry";
import { evmAddress } from "./schemas/primitives";

const TOKEN_LIST_TIMEOUT_MS = 10_000;

/** The fields of a Token Lists entry the registry reads. */
const TokenListEntrySchema = z.object({
  chainId: z.number(),
  address: evmAddress,
  extensions: z.object({ underlying: evmAddress }),
});

const TokenListSchema = z.object({ tokens: z.array(z.unknown()) });

/** @internal */
export type ListedPair = Omit<TokenWrapperPair, "isValid">;

/**
 * The pairs the token list at `url` lists on `chainId`, in list order, without duplicates.
 *
 * @throws if the list cannot be fetched in time or is not a token list. {@link TokenListReadFailedError}
 * @internal
 */
export async function readTokenList(url: string, chainId: number): Promise<ListedPair[]> {
  let body: unknown;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TOKEN_LIST_TIMEOUT_MS) });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    body = await response.json();
  } catch (error) {
    throw new TokenListReadFailedError(`Could not read the token list at ${url}`, { cause: error });
  }
  const list = TokenListSchema.safeParse(body);
  if (!list.success) {
    throw new TokenListReadFailedError(`${url} is not a token list`, { cause: list.error });
  }

  // Skip entries that are not wrappers on this chain instead of failing the whole list.
  const seen = new Set<Address>();
  const pairs: ListedPair[] = [];
  for (const token of list.data.tokens) {
    const entry = TokenListEntrySchema.safeParse(token);
    if (!entry.success || entry.data.chainId !== chainId) {
      continue;
    }
    const confidentialTokenAddress = getAddress(entry.data.address);
    if (seen.has(confidentialTokenAddress)) {
      continue;
    }
    seen.add(confidentialTokenAddress);
    pairs.push({
      tokenAddress: getAddress(entry.data.extensions.underlying),
      confidentialTokenAddress,
    });
  }
  return pairs;
}
