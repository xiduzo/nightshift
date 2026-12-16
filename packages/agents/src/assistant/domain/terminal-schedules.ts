import type { JsonValue, Schedule, ScheduleIssue } from "@nightshift/flows";
import { iso } from "@nightshift/time";

export const SCHEDULE_TOOLS = {
	listSchedules: "list_schedules",
	saveSchedule: "save_schedule",
	removeSchedule: "remove_schedule",
} as const;

export const NEXT_TIMES = 3;

export type TerminalScheduleLast =
	| { kind: "fired"; at: number; runId: string; runStatus: string | null }
	| { kind: "failed"; at: number; error: string }
	| { kind: "skipped"; at: number; reason: string; runId: string | null };

export type TerminalSchedule = Schedule & {
	nextAt: number | null;
	last: TerminalScheduleLast | null;
	issues: ScheduleIssue[];
};

export type TerminalSchedulePort = {
	schedules(projectId: string): Promise<TerminalSchedule[]>;
	saveSchedules(
		projectId: string,
		schedules: readonly Schedule[],
	): Promise<ScheduleIssue[]>;
	nextTimes(
		cron: string,
		timeZone: string | undefined,
	): Promise<{
		error: string | null;
		description: string | null;
		times: number[];
	}>;
};

export type ScheduleChange = {
	id: string;
	flow?: string;
	cron?: string;
	timeZone?: string;
	inputs?: Record<string, JsonValue>;
	enabled?: boolean;
};

export function savedSchedule({
	nextAt: _next,
	last: _last,
	issues: _issues,
	...schedule
}: TerminalSchedule): Schedule {
	return schedule;
}

export function withChange(
	schedules: readonly TerminalSchedule[],
	change: ScheduleChange,
): { schedules: Schedule[]; added: boolean } {
	const saved = schedules.map(savedSchedule);
	const index = saved.findIndex((schedule) => schedule.id === change.id);
	const before: Schedule =
		index >= 0
			? (saved[index] as Schedule)
			: { id: change.id, inputs: {}, enabled: true };
	const after: Schedule = {
		...before,
		...(change.flow !== undefined ? { flow: change.flow } : {}),
		...(change.cron !== undefined ? { cron: change.cron } : {}),
		...(change.timeZone !== undefined ? { timeZone: change.timeZone } : {}),
		...(change.inputs !== undefined ? { inputs: change.inputs } : {}),
		...(change.enabled !== undefined ? { enabled: change.enabled } : {}),
	};
	if (index < 0) return { schedules: [...saved, after], added: true };
	return {
		schedules: saved.map((schedule, at) => (at === index ? after : schedule)),
		added: false,
	};
}

function lastRow(last: TerminalScheduleLast | null) {
	if (!last) return null;
	switch (last.kind) {
		case "fired":
			return { started: iso(last.at), run: last.runId, status: last.runStatus };
		case "failed":
			return { failed: iso(last.at), error: last.error };
		case "skipped":
			return { skipped: iso(last.at), reason: last.reason };
	}
}

export function scheduleRow(schedule: TerminalSchedule) {
	return {
		id: schedule.id,
		flow: schedule.flow ?? null,
		...(schedule.cron ? { cron: schedule.cron } : {}),
		...(schedule.timeZone ? { timeZone: schedule.timeZone } : {}),
		...(schedule.webhook ? { webhook: true } : {}),
		...(Object.keys(schedule.inputs).length > 0
			? { inputs: schedule.inputs }
			: {}),
		enabled: schedule.enabled,
		next: schedule.nextAt === null ? null : iso(schedule.nextAt),
		last: lastRow(schedule.last),
		...(schedule.issues.length > 0
			? {
					issues: schedule.issues.map(
						(issue) => `${issue.severity}: ${issue.message}`,
					),
				}
			: {}),
	};
}
