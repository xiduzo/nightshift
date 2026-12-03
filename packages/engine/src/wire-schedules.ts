import type { Database } from "@nightshift/db";
import type { DeviceDirectory } from "./contract";
import type { EngineOptions } from "./engine-options";
import type { RunLog } from "./log";
import type { Projects } from "./projects";
import { type ScheduleMissed, wireSchedules } from "./schedules";
import { createPullRequestScores, createPullRequestWatch } from "./scores";
import type { RunSettings } from "./settings";

type SchedulesDeps = Parameters<typeof wireSchedules>[0];

type MissedTime = Omit<ScheduleMissed, "spaceId">;

type MissedListener = (missed: ScheduleMissed) => void;
type ChangedListener = (spaceId: string, projectId: string) => Promise<void>;

export function createScheduleNotices(deps: {
	spaceOf(projectId: string): Promise<string>;
}) {
	const missedListeners = new Set<MissedListener>();
	const changedListeners = new Set<ChangedListener>();

	return {
		notices: {
			missed(time: MissedTime): void {
				void deps
					.spaceOf(time.projectId)
					.then((spaceId) => {
						for (const listener of [...missedListeners]) {
							listener({ ...time, spaceId });
						}
					})
					.catch((error) =>
						console.error("[schedules] could not tell of a missed time", error),
					);
			},
			async changed(spaceId: string, projectId: string): Promise<void> {
				for (const listener of [...changedListeners]) {
					await listener(spaceId, projectId);
				}
			},
		},
		onMissed(listener: MissedListener): () => void {
			missedListeners.add(listener);
			return () => missedListeners.delete(listener);
		},
		onChanged(listener: ChangedListener): () => void {
			changedListeners.add(listener);
			return () => changedListeners.delete(listener);
		},
	};
}

export function wireEngineSchedules(deps: {
	db: Database;
	log: RunLog;
	flows: SchedulesDeps["flows"];
	pausedHere: EngineOptions["pausedHere"];
	now(): number;
	tickMs: SchedulesDeps["tickMs"];
	access: SchedulesDeps["access"];
	runs: SchedulesDeps["runs"];
	projects: Pick<Projects, "find" | "listInSpace">;
	directory: Pick<DeviceDirectory, "hostedElsewhere">;
	offers: SchedulesDeps["offers"];
	hours: SchedulesDeps["hours"];
	secret: EngineOptions["secret"];
	settings(): RunSettings;
	scheduler: EngineOptions["scheduler"];
	usage: EngineOptions["usage"];
	github: EngineOptions["github"];
	signal: AbortSignal;
	ready: Promise<unknown>;
	disposed(): boolean;
}) {
	const { db, log, now, projects, directory, signal, ready } = deps;

	const pullRequestScores = createPullRequestScores({
		db,
		log,
		now,
		usage: deps.usage,
	});

	const scheduleNotices = createScheduleNotices({
		spaceOf: async (projectId) => (await projects.find(projectId)).spaceId,
	});
	const schedules = wireSchedules({
		log: { db, log },
		flows: deps.flows,
		...(deps.pausedHere ? { pausedHere: deps.pausedHere } : {}),
		clock: now,
		tickMs: deps.tickMs,
		access: deps.access,
		runs: deps.runs,
		projects: {
			all: () => projects.listInSpace(),
			inSpace: async (projectId, spaceId) => {
				const row = await projects.find(projectId, spaceId);
				return {
					hasFolder: Boolean(row.folder),
					clonedHere: row.repoPath !== null,
				};
			},
			firesHere: async (projectId) => {
				const row = await projects.find(projectId);
				return !(await directory.hostedElsewhere(row.spaceId));
			},
		},
		offers: deps.offers,
		hours: deps.hours,
		scorer: {
			take: (projectId, webhook) => pullRequestScores.take(projectId, webhook),
		},
		secrets: {
			value: async (name, projectId) => {
				if (!deps.secret) return process.env[name];
				const { spaceId } = await projects.find(projectId);
				return deps.secret(name, { spaceId, projectId });
			},
		},
		switch: {
			on: () => deps.settings().scheduler,
			started: () => deps.scheduler !== false,
		},
		notices: scheduleNotices.notices,
		usage: deps.usage,
	});
	const pullRequestWatch = createPullRequestWatch({
		db,
		log,
		now,
		usage: deps.usage,
		github: deps.github ?? { viewPullRequest: async () => null },
	});
	if (deps.scheduler !== false) {
		const schedulerSignal = deps.scheduler?.signal;
		signal.addEventListener("abort", () => schedules.ticker.stop(), {
			once: true,
		});
		ready.then(
			() => {
				if (deps.disposed()) return;
				schedules.ticker.start(schedulerSignal);
				if (deps.github) pullRequestWatch.everyMorning(signal);
			},
			() => {},
		);
	}

	return { schedules, notices: scheduleNotices, pullRequestWatch };
}
