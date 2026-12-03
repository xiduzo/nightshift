import {
	flowLabel,
	formatTime,
	type RunStatus,
	type RunSummary,
	scheduleName,
	scheduleNudges,
} from "@nightshift/client";

import type { TonightEntry } from "@/features/schedules";

const MINUTE = 60_000;

export type Rail = "running" | "offline" | "quiet";

export type RunLine = {
	kind: "run";
	key: string;
	runId: string;
	status: RunStatus;
	at: number;
	title: string;
	caption: string;
	rail: Rail;
};

export type ScheduleAction = "pause" | "undo" | "open";

export type ScheduleLine = {
	kind: "schedule";
	key: string;
	entry: TonightEntry;
	at: number | null;
	title: string;
	caption: string;
	rail: Rail;
	muted: boolean;
	action: ScheduleAction | null;
	runId: string | null;
	runNow: "yes" | "offline" | "no";
};

export function runCaption(
	run: Pick<RunSummary, "status" | "createdAt" | "wakeAt">,
	now: number,
): string {
	if (run.status === "sleeping") {
		return run.wakeAt === null
			? "Sleeping"
			: `Sleeping until ${formatTime(run.wakeAt)}`;
	}
	const minutes = Math.floor(Math.max(0, now - run.createdAt) / MINUTE);
	if (minutes < 1) return "Started just now";
	if (minutes < 60) return `Running for ${minutes} min`;
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest === 0
		? `Running for ${hours} h`
		: `Running for ${hours} h ${rest} min`;
}

export function nowLines(runs: readonly RunSummary[], now: number): RunLine[] {
	return [...runs]
		.sort((a, b) => a.createdAt - b.createdAt)
		.map((run) => ({
			kind: "run",
			key: run.id,
			runId: run.id,
			status: run.status,
			at: run.createdAt,
			title: flowLabel(run),
			caption: runCaption(run, now),
			rail: "running",
		}));
}

function scheduleCaption(entry: TonightEntry): string {
	if (entry.started) return `Started at ${formatTime(entry.started.at)}`;
	if (entry.paused) return "Paused tonight";
	if (entry.offline !== null) return `${entry.offline} is offline`;
	return entry.projectName;
}

export function tonightLines(
	entries: readonly TonightEntry[],
	now: number,
): ScheduleLine[] {
	return entries.map((entry) => {
		const { schedule, started, paused, offline } = entry;
		const allowed = scheduleNudges(schedule, now);
		const action: ScheduleAction | null = started
			? "open"
			: paused
				? "undo"
				: allowed.pause
					? "pause"
					: null;
		const runNow =
			started || paused || !allowed.runNow
				? "no"
				: offline !== null
					? "offline"
					: "yes";
		return {
			kind: "schedule",
			key: entry.key,
			entry,
			at: started ? started.at : paused ? null : schedule.nextAt,
			title: scheduleName(schedule),
			caption: scheduleCaption(entry),
			rail: started
				? "running"
				: offline !== null && !paused
					? "offline"
					: "quiet",
			muted: paused && !started,
			action,
			runId: started?.runId ?? null,
			runNow,
		};
	});
}

export type Gesture = "swipe" | "hold";

export function nowHint(
	runs: number,
	limit: number,
	gesture: Gesture,
): string | undefined {
	if (runs === 0) return undefined;
	const stop =
		gesture === "swipe"
			? "Swipe a run left to stop it."
			: "Hold a run to stop it.";
	return runs >= limit ? `${stop} Shows ${limit} runs at most.` : stop;
}

export function tonightHint(
	lines: readonly Pick<ScheduleLine, "action" | "runNow">[],
	gesture: Gesture,
): string | undefined {
	const pause = lines.some(
		(line) => line.action === "pause" || line.action === "undo",
	);
	const run = lines.some((line) => line.runNow === "yes");
	if (gesture === "swipe") {
		if (pause && run) {
			return "Swipe left to pause a schedule tonight. Swipe right to run it now.";
		}
		if (pause) return "Swipe left to pause a schedule tonight.";
		if (run) return "Swipe right to run a schedule now.";
		return undefined;
	}
	if (pause && run) return "Hold a schedule to pause it tonight or run it now.";
	if (pause) return "Hold a schedule to pause it tonight.";
	if (run) return "Hold a schedule to run it now.";
	return undefined;
}

export type WaitingStart = {
	holdId: string;
	flowName: string | null;
	startAt: number;
	latest: number;
};

export type WaitingLine = {
	kind: "waiting";
	key: string;
	holdId: string;
	at: number;
	title: string;
	caption: string;
};

export function waitingLines(starts: readonly WaitingStart[]): WaitingLine[] {
	return [...starts]
		.sort((a, b) => a.startAt - b.startAt)
		.map((start) => ({
			kind: "waiting",
			key: start.holdId,
			holdId: start.holdId,
			at: start.startAt,
			title: start.flowName ?? "Quick run",
			caption: `Waits for a cleaner hour · at the latest ${formatTime(start.latest)}`,
		}));
}

export function waitingHint(gesture: Gesture): string {
	return gesture === "swipe"
		? "Swipe right to start it now. Swipe left to remove it."
		: "Hold a start to start it now or remove it.";
}
