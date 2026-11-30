import { ORPCError } from "@orpc/client";
import {
	MutationCache,
	type Query,
	QueryCache,
	QueryClient,
} from "@tanstack/react-query";

import { heldByDocuments } from "../changes";

const RETRIES = 3;
const STALE_MS = 60 * 1000;
const DOCUMENT_MS = 10 * STALE_MS;
const KEPT_MS = 30 * STALE_MS;

const UNTIL_STREAM: readonly (readonly string[])[] = [
	["gates", "list"],
	["gates", "answered"],
	["runs", "list"],
	["runs", "get"],
	["runs", "step"],
	["runs", "artifacts"],
	["runs", "files"],
];

const UNTIL_DOCUMENT = heldByDocuments();

const NO_ANSWER_STATUSES = new Set([408, 502, 503, 504]);

function hostDidNotAnswer(error: unknown): boolean {
	if (!(error instanceof ORPCError)) return true;
	return !error.defined && NO_ANSWER_STATUSES.has(error.status);
}

export type QueryClientOptions = {
	handle?: (client: QueryClient, error: unknown) => boolean;
	show?: (error: Error, query: Query<unknown, unknown, unknown>) => void;
};

export function createQueryClient({
	handle,
	show,
}: QueryClientOptions = {}): QueryClient {
	const handled = (error: unknown) => handle?.(client, error) ?? false;
	const client: QueryClient = new QueryClient({
		mutationCache: new MutationCache({
			onError: (error) => {
				handled(error);
			},
		}),
		queryCache: new QueryCache({
			onError: (error, query) => {
				if (handled(error)) return;
				if (query.meta?.quietErrors) return;
				if (query.meta?.quietRefetchErrors && query.state.data !== undefined) {
					return;
				}
				show?.(error, query);
			},
		}),
		defaultOptions: {
			queries: {
				staleTime: STALE_MS,
				retry: (failureCount, error) =>
					failureCount < RETRIES && hostDidNotAnswer(error),
			},
		},
	});
	for (const path of UNTIL_STREAM) {
		client.setQueryDefaults([path], {
			staleTime: Number.POSITIVE_INFINITY,
			gcTime: KEPT_MS,
		});
	}
	for (const path of UNTIL_DOCUMENT) {
		client.setQueryDefaults([path], {
			staleTime: DOCUMENT_MS,
			gcTime: KEPT_MS,
		});
	}
	return client;
}
