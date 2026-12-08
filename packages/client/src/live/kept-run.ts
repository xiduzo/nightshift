import {
	type QueryClient,
	queryOptions,
	skipToken,
} from "@tanstack/react-query";

import type { RunStreamBatch } from "./run-buffer";
import {
	applyRunBatch,
	type EntryFold,
	emptyLiveRun,
	type LiveRunState,
} from "./run-state";

export const KEPT_RUN_MS = 5 * 60 * 1000;

export type KeptRun<T> = { state: LiveRunState<T>; lastSeq: number | null };

const foldIds = new WeakMap<object, number>();
let nextFoldId = 0;

function foldId(fold: EntryFold<unknown>): number {
	let id = foldIds.get(fold);
	if (id === undefined) {
		id = nextFoldId++;
		foldIds.set(fold, id);
	}
	return id;
}

export function keptRunQuery<T>(runId: string, fold: EntryFold<T>) {
	return queryOptions<KeptRun<T>>({
		queryKey: ["live-run", runId, foldId(fold as EntryFold<unknown>)],
		queryFn: skipToken,
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: KEPT_RUN_MS,
		structuralSharing: false,
	});
}

export function keptRunKey<T>(runId: string, fold: EntryFold<T>): string {
	return `${runId}:${foldId(fold as EntryFold<unknown>)}`;
}

export function keptRunSeq<T>(
	queryClient: QueryClient,
	runId: string,
	fold: EntryFold<T>,
): number | undefined {
	const kept = queryClient.getQueryData(keptRunQuery(runId, fold).queryKey);
	return kept?.lastSeq ?? undefined;
}

export function keepRunBatch<T>(
	queryClient: QueryClient,
	runId: string,
	fold: EntryFold<T>,
	batch: RunStreamBatch,
): void {
	const options = keptRunQuery(runId, fold);
	const { queryKey, queryFn, gcTime, structuralSharing } = options;
	queryClient.getQueryCache().build(queryClient, {
		queryKey: queryKey as readonly unknown[],
		queryFn,
		gcTime,
		structuralSharing,
	});
	queryClient.setQueryData(options.queryKey, (kept) => {
		const known = kept?.lastSeq ?? null;
		const entries =
			known === null
				? batch.entries
				: batch.entries.filter((entry) => entry.seq > known);
		const lastSeq = Math.max(known ?? -1, batch.lastSeq ?? -1);
		return {
			state: applyRunBatch(
				kept?.state ?? emptyLiveRun(fold),
				{ ...batch, entries },
				fold,
			),
			lastSeq: lastSeq < 0 ? null : lastSeq,
		};
	});
}
