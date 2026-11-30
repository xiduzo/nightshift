import type { RunSummary } from "@nightshift/client";
import { groupStatuses, now as timeNow } from "@nightshift/client";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useSignedIn } from "@/features/access";
import { useLeftRuns } from "./left-runs";

const STOPPED = groupStatuses("failed", "stopped");

const STOPPED_WINDOW_MS = 24 * 60 * 60 * 1000;

const LIMIT = 20;

export function stoppedRuns(
	runs: readonly RunSummary[],
	left: readonly string[],
	now: number,
): RunSummary[] {
	const leftIds = new Set(left);
	return runs
		.filter(
			(run) =>
				STOPPED.includes(run.status) &&
				!leftIds.has(run.id) &&
				(run.endedAt ?? run.createdAt) >= now - STOPPED_WINDOW_MS,
		)
		.sort((a, b) => (b.endedAt ?? b.createdAt) - (a.endedAt ?? a.createdAt));
}

export function useStoppedRuns(subscribed = true): {
	runs: RunSummary[] | undefined;
	error: Error | null;
	refetch: () => Promise<unknown>;
} {
	const { host } = useSignedIn();
	const list = useQuery({
		...host.orpc.runs.list.queryOptions({
			input: { statuses: [...STOPPED], limit: LIMIT },
		}),
		meta: { quietRefetchErrors: true },
		subscribed,
	});
	const left = useLeftRuns();
	const page = list.data;
	const runs = useMemo(
		() => (page ? stoppedRuns(page, left, timeNow()) : undefined),
		[page, left],
	);
	return { runs, error: list.error, refetch: list.refetch };
}
