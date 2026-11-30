import type { FlowHealthRow } from "../dashboard";
import { hasEnded } from "../runs";
import type { ScheduleSummary } from "../schedules";
import type { FlowListItem } from "./types";

export type FlowStart =
	| { kind: "schedule"; schedule: ScheduleSummary }
	| { kind: "webhook"; schedule: ScheduleSummary }
	| { kind: "signal"; schedule: ScheduleSummary }
	| { kind: "subflow"; caller: string };

export type FlowProblem =
	| { kind: "does-not-load" }
	| { kind: "errors"; count: number }
	| { kind: "last-run-failed" };

export type FlowOverview = {
	flow: FlowListItem;
	starts: FlowStart[];
	schedules: ScheduleSummary[];
	lastRuns: FlowHealthRow["lastRuns"];
	ended: number;
	finished: number;
	report: NonNullable<FlowHealthRow["report"]> | null;
	problem: FlowProblem | null;
};

export function flowOverviews(
	flows: readonly FlowListItem[],
	schedules: readonly ScheduleSummary[],
	health: readonly FlowHealthRow[],
): FlowOverview[] {
	const healthOf = new Map(health.map((row) => [row.name, row]));
	return flows.map((flow) => {
		const own = schedules
			.filter((schedule) => schedule.flow === flow.name)
			.sort(
				(a, b) =>
					Number(b.enabled) - Number(a.enabled) ||
					(a.nextAt ?? Number.POSITIVE_INFINITY) -
						(b.nextAt ?? Number.POSITIVE_INFINITY),
			);
		const wakers = schedules.filter((schedule) => wakes(schedule, flow));
		const starts: FlowStart[] = [
			...own.map(
				(schedule): FlowStart =>
					schedule.webhook
						? { kind: "webhook", schedule }
						: { kind: "schedule", schedule },
			),
			...wakers.map((schedule): FlowStart => ({ kind: "signal", schedule })),
			...flow.callers.map((caller): FlowStart => ({ kind: "subflow", caller })),
		];
		const row = healthOf.get(flow.name);
		const lastRuns = row?.lastRuns ?? [];
		const ended = lastRuns.filter((run) => hasEnded(run.status));
		return {
			flow,
			starts,
			schedules: [...own, ...wakers],
			lastRuns,
			ended: ended.length,
			finished: ended.filter((run) => run.status === "finished").length,
			report: row?.report ?? null,
			problem: problemOf(flow, lastRuns[0]?.status),
		};
	});
}

function wakes(schedule: ScheduleSummary, flow: FlowListItem): boolean {
	return (
		schedule.flow === undefined &&
		schedule.signal !== undefined &&
		flow.signals.includes(schedule.signal.name)
	);
}

export function looseSchedules(
	flows: readonly FlowListItem[],
	schedules: readonly ScheduleSummary[],
): ScheduleSummary[] {
	return schedules.filter((schedule) =>
		schedule.flow === undefined
			? !flows.some((flow) => wakes(schedule, flow))
			: !flows.some((flow) => flow.name === schedule.flow),
	);
}

function problemOf(
	flow: FlowListItem,
	last: FlowHealthRow["lastRuns"][number]["status"] | undefined,
): FlowProblem | null {
	if (flow.nodeCount === null) return { kind: "does-not-load" };
	if (flow.errorCount > 0) return { kind: "errors", count: flow.errorCount };
	if (last === "failed" || last === "interrupted") {
		return { kind: "last-run-failed" };
	}
	return null;
}
