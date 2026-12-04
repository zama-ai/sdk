// oxlint-disable no-empty-pattern
import { QueryClient } from "@tanstack/query-core";
import type { FixturesOf } from "./types";

function buildMockQueryContext<TQueryKey extends readonly unknown[]>(queryKey: TQueryKey) {
  return {
    queryKey,
    client: new QueryClient(),
    signal: AbortSignal.timeout(5000),
    meta: undefined,
  };
}

export type MockQueryContextFn = typeof buildMockQueryContext;

export interface QueryContextFixtures {
  mockQueryContext: MockQueryContextFn;
}

export const queryContextFixtures: FixturesOf<QueryContextFixtures> = {
  mockQueryContext: async ({}, use) => {
    await use(buildMockQueryContext);
  },
};
