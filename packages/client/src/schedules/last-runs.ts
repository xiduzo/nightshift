import { hasEnded, type RunSummary } from "../runs";

export type ScheduleLastRuns = {
	runs: RunSummary[];
	ended: number;
	finished: number;
};

export function scheduleLastRuns(
	runs: readonly RunSummary[],
	scheduleId: string,
	count: number,
): ScheduleLastRuns {
	const own = runs
		.filter(
			(run) =>
				run.trigger.kind !== "manual" && run.trigger.scheduleId === scheduleId,
		)
		.slice(0, count);
	const ended = own.filter((run) => hasEnded(run.status));
	return {
		runs: own,
		ended: ended.length,
		finished: ended.filter((run) => run.status === "finished").length,
	};
}
