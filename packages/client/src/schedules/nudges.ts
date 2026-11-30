import { ORPCError } from "@orpc/client";

import { isMissingOnHost } from "../api";
import { startsOnTime } from "./plan";
import { isPausedTonight } from "./tonight";
import type { ScheduleList, ScheduleSummary } from "./types";

export function scheduleNudges(
	schedule: ScheduleSummary,
	now: number,
): { pause: boolean; resume: boolean; runNow: boolean } {
	const paused = isPausedTonight(schedule, now);
	return {
		pause: !paused && startsOnTime(schedule),
		resume: paused,
		runNow: schedule.flow !== undefined,
	};
}

export type SchedulePause = {
	pausedUntil: number | null;
	nextAt: number | null;
};

export function withPause(
	list: ScheduleList,
	scheduleId: string,
	pause: SchedulePause,
): ScheduleList {
	return {
		...list,
		schedules: list.schedules.map((schedule) => {
			if (schedule.id !== scheduleId) return schedule;
			const { pausedUntil: _old, ...rest } = schedule;
			return {
				...rest,
				...(pause.pausedUntil !== null
					? { pausedUntil: pause.pausedUntil }
					: {}),
				nextAt: pause.nextAt,
			};
		}),
	};
}

export type NudgeProblem =
	| "host-outdated"
	| "busy"
	| "refused"
	| "forbidden"
	| "gone"
	| "other";

export function nudgeProblem(error: unknown): NudgeProblem {
	if (!(error instanceof ORPCError)) return "other";
	if (isMissingOnHost(error)) return "host-outdated";
	switch (error.code) {
		case "CONFLICT":
			return "busy";
		case "BAD_REQUEST":
			return "refused";
		case "FORBIDDEN":
			return "forbidden";
		case "NOT_FOUND":
			return "gone";
		default:
			return "other";
	}
}
