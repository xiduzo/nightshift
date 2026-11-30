import {
	dayWord,
	hourOf,
	type KnownComputer,
	offlineNeeds,
	type PlannedSchedule,
	scheduleName,
} from "@nightshift/client";

import { formatTime } from "@/shared/format";
import { shownPaused } from "./schedule-words";

export function scheduleKey(projectId: string, scheduleId: string): string {
	return `${projectId}:${scheduleId}`;
}

export type TonightEntry = PlannedSchedule & {
	key: string;
	computer: string | null;
	offline: string | null;
	paused: boolean;
	started: { runId: string; at: number } | null;
};

const LIVE = new Set(["running", "waiting", "sleeping"]);

export function tonightEntries(
	soon: readonly PlannedSchedule[],
	known: readonly KnownComputer[],
	flowDevices: (projectId: string, flow: string) => readonly string[],
	hostName: string | null,
	now: number,
	pending: ReadonlyMap<string, "pause" | "resume">,
): TonightEntry[] {
	return soon.map((entry) => {
		const { schedule } = entry;
		const key = scheduleKey(entry.projectId, schedule.id);
		const computer = hostName;
		const ids =
			schedule.flow === undefined
				? []
				: flowDevices(entry.projectId, schedule.flow);
		const offline = offlineNeeds({ ids }, known)[0] ?? null;
		const last = schedule.last;
		const started =
			last?.kind === "fired" &&
			last.runStatus !== null &&
			LIVE.has(last.runStatus)
				? { runId: last.runId, at: last.at }
				: null;
		return {
			...entry,
			key,
			computer,
			offline,
			paused: shownPaused(schedule, now, pending.get(key)),
			started,
		};
	});
}

export function startWhen(at: number, now: number): string {
	const hour = hourOf(at);
	const night = hour >= 18 || hour < 6;
	if (night && at - now < 24 * 60 * 60 * 1000) {
		return `at ${formatTime(at)} tonight`;
	}
	return `${dayWord(at, now)} at ${formatTime(at)}`;
}

export type OfflineNotice = {
	key: string;
	sentence: string;
	entry: TonightEntry;
};

export function offlineNotices(
	entries: readonly TonightEntry[],
	now: number,
): OfflineNotice[] {
	return entries.flatMap((entry) => {
		const at = entry.schedule.nextAt;
		const { offline } = entry;
		if (offline === null || entry.paused || entry.started || at === null) {
			return [];
		}
		const name = scheduleName(entry.schedule);
		const when = startWhen(at, now);
		return [
			{
				key: entry.key,
				sentence: `${name} needs ${offline} ${when}.`,
				entry,
			},
		];
	});
}
