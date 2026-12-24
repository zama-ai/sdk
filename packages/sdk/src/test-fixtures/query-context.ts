// oxlint-disable no-empty-pattern
import { QueryClient, QueryObserver, type QueryObserverResult } from "@tanstack/query-core";
import type { QueryFactoryOptions } from "../query/factory-types";
import type { FixturesOf } from "./types";

function buildMockQueryContext<TQueryKey extends readonly unknown[]>(queryKey: TQueryKey) {
  return {
    queryKey,
    client: new QueryClient(),
    signal: AbortSignal.timeout(5000),
    meta: undefined,
  };
}

/** Mounts the options on a fresh client, lets any fetch start, and returns the observer's result. */
async function observeQuery<TData, TQueryKey extends readonly unknown[]>(
  options: QueryFactoryOptions<TData, Error, TData, TQueryKey>,
): Promise<QueryObserverResult<TData>> {
  const observer = new QueryObserver(new QueryClient(), options);
  const unsubscribe = observer.subscribe(() => {});
  await new Promise((resolve) => setTimeout(resolve, 0));
  unsubscribe();
  return observer.getCurrentResult();
}

export type MockQueryContextFn = typeof buildMockQueryContext;
export type ObserveQueryFn = typeof observeQuery;

export interface QueryContextFixtures {
  mockQueryContext: MockQueryContextFn;
  observeQuery: ObserveQueryFn;
}

export const queryContextFixtures: FixturesOf<QueryContextFixtures> = {
  mockQueryContext: async ({}, use) => {
    await use(buildMockQueryContext);
  },
  observeQuery: async ({}, use) => {
    await use(observeQuery);
  },
};
