import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import type { RunStreamConnection } from "../runs";
import { keepRunBatch, keptRunQuery, keptRunSeq } from "./kept-run";
import { type EntryFold, emptyLiveRun, type LiveRun } from "./run-state";
import { type HostApi, useLiveCache } from "./use-live-cache";

export type LiveRunOptions<T> = {
	entries: EntryFold<T>;
	paused?: boolean;
	flushMs?: number;
	subscribed?: boolean;
};

export function useLiveRun<T>(
	host: HostApi,
	runId: string,
	{ entries, paused = false, flushMs, subscribed = true }: LiveRunOptions<T>,
): LiveRun<T> {
	const { client, orpc } = host;
	const live = useLiveCache(orpc);
	const queryClient = useQueryClient();
	const kept = useQuery({ ...keptRunQuery(runId, entries), subscribed });
	const empty = useMemo(() => emptyLiveRun(entries), [entries]);
	const [connection, setConnection] =
		useState<RunStreamConnection>("connecting");

	useEffect(() => {
		if (paused) return;
		const controller = new AbortController();
		void live.followRun({
			client,
			runId,
			afterSeq: keptRunSeq(queryClient, runId, entries),
			signal: controller.signal,
			flushMs,
			flushOnStop: true,
			onConnection: setConnection,
			onBatch: (batch) => keepRunBatch(queryClient, runId, entries, batch),
		});

		return () => controller.abort();
	}, [paused, runId, client, live, flushMs, queryClient, entries]);

	return { ...(kept.data?.state ?? empty), connection };
}
