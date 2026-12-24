import type { JsonValue, Schedule, WebhookEvent } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import {
	type InMemoryAccess,
	inMemoryAccess,
} from "../../../access/adapters/out/in-memory-access";
import type { Actor, StartRunInput } from "../../../contract";
import type { RunTrigger } from "../../../log";
import { PROJECT_NOT_FOUND } from "../../../projects/keep";
import type { RunSummary } from "../../../read";
import type { RunStatus } from "../../../run-status";
import type {
	Clock,
	PausedHere,
	PullRequestScorer,
	ScheduledProjects,
	ScheduledRuns,
	ScheduleNotices,
	ScheduleOffers,
	ScheduleSwitch,
	WebhookSecrets,
} from "../../application/ports";
import type { ScheduleHold } from "../../domain/schedule-history";
import type { MissedScheduleTime } from "../../domain/schedule-watch";
import type { SignalWakes } from "../../domain/webhook-delivery";
import {
	type InMemoryScheduleStore,
	inMemoryScheduleStore,
} from "./in-memory-schedule-store";

export function inMemoryPausedHere(
	paused: Record<string, string[]>,
): PausedHere & { paused: Record<string, string[]> } {
	return {
		paused,
		of: async (projectId) => new Set(paused[projectId] ?? []),
		async ended(projectId, ids) {
			paused[projectId] = (paused[projectId] ?? []).filter(
				(id) => !ids.includes(id),
			);
		},
	};
}

export type InMemoryClock = Clock & { set(at: number): void };

export function inMemoryClock(at: number): InMemoryClock {
	let now = at;
	const clock: InMemoryClock = Object.assign(() => now, {
		set(next: number) {
			now = next;
		},
	});
	return clock;
}

type HoldEnd = {
	holdId: string;
	projectId: string;
	how: "time" | "cancelled";
	runId: string | null;
	error: string | null;
};

export type InMemoryScheduledRuns = ScheduledRuns & {
	started: { input: StartRunInput; trigger: RunTrigger; run: RunSummary }[];
	held: { input: StartRunInput; trigger: RunTrigger; waitMinutes: number }[];
	holdsUntil(at: number | null, share?: number, latest?: number): void;
	startHeld(holdId: string): Promise<void>;
	tellsEnds(ended: (end: HoldEnd) => Promise<void>): void;
	signals: {
		projectId: string;
		signal: { name: string; key: string | null; data: JsonValue };
	}[];
	shown: { spaceId: string; actor: Actor }[];
	setStatus(runId: string, status: RunStatus | null): void;
	failNextStart(error: unknown): void;
	failSignals(error: unknown): void;
	wakes(count: number, missed?: Partial<Omit<SignalWakes, "woke">>): void;
	hidePaths(): void;
};

export function inMemoryScheduledRuns(): InMemoryScheduledRuns {
	const statuses = new Map<string, RunStatus | null>();
	let startFailure: { error: unknown } | null = null;
	let signalFailure: { error: unknown } | null = null;
	let wakes: SignalWakes = {
		woke: 0,
		otherKey: 0,
		noRule: 0,
		elsewhere: 0,
		gone: 0,
		failed: 0,
	};
	let hidden = false;
	let cleanerAt: number | null = null;
	let cleanerShare = 41;
	let cleanerLatest: number | null = null;
	let ended: (end: HoldEnd) => Promise<void> = async () => {};
	const open: (ScheduleHold & {
		projectId: string;
		input: StartRunInput;
		trigger: RunTrigger;
	})[] = [];
	const runs: InMemoryScheduledRuns = {
		started: [],
		held: [],
		holdsUntil: (at, share, latest) => {
			cleanerAt = at;
			cleanerShare = share ?? 41;
			cleanerLatest = latest ?? at;
		},
		async startHeld(holdId) {
			const index = open.findIndex((hold) => hold.holdId === holdId);
			const [hold] = open.splice(index, 1);
			if (!hold) return;
			const run = await runs.start(hold.input, hold.trigger);
			await ended({
				holdId,
				projectId: hold.projectId,
				how: "time",
				runId: run.id,
				error: null,
			});
		},
		tellsEnds(listener) {
			ended = listener;
		},
		signals: [],
		shown: [],
		setStatus: (runId, status) => {
			statuses.set(runId, status);
		},
		failNextStart: (error) => {
			startFailure = { error };
		},
		failSignals: (error) => {
			signalFailure = { error };
		},
		wakes: (count, missed = {}) => {
			wakes = { ...wakes, ...missed, woke: count };
		},
		hidePaths: () => {
			hidden = true;
		},

		async start(input, trigger) {
			if (startFailure) {
				const { error } = startFailure;
				startFailure = null;
				throw error;
			}
			const id = `run-${runs.started.length + 1}`;
			const run = {
				id,
				projectId: input.projectId,
				trigger,
				flowName: "flowName" in input ? input.flowName : null,
				inputs: input.inputs ?? {},
				stopAt: input.stopAt ?? null,
				status: "running",
				worktreePath: `/worktrees/${id}`,
			} as RunSummary;
			statuses.set(id, "running");
			runs.started.push({ input, trigger, run });
			return run;
		},
		async hold(input, trigger, waitMinutes) {
			if (cleanerAt === null || cleanerAt <= trigger.at) {
				return { runId: (await runs.start(input, trigger)).id };
			}
			runs.held.push({ input, trigger, waitMinutes });
			const holdId = `hold-${runs.held.length}`;
			open.push({
				holdId,
				scheduleId: trigger.scheduleId,
				projectId: input.projectId,
				at: trigger.at,
				startAt: cleanerAt,
				latest: cleanerLatest ?? cleanerAt,
				share: cleanerShare,
				input,
				trigger,
			});
			return { holdId };
		},
		async holds(projectId) {
			return open
				.filter((hold) => hold.projectId === projectId)
				.map(({ holdId, scheduleId, at, startAt, latest, share }) => ({
					holdId,
					scheduleId,
					at,
					startAt,
					latest,
					share,
				}));
		},
		async cancelHold(projectId, holdId) {
			const index = open.findIndex((hold) => hold.holdId === holdId);
			if (index < 0) return;
			open.splice(index, 1);
			await ended({
				holdId,
				projectId,
				how: "cancelled",
				runId: null,
				error: null,
			});
		},
		async status(runId) {
			return statuses.get(runId) ?? null;
		},
		async signal(projectId, signal) {
			if (signalFailure) throw signalFailure.error;
			runs.signals.push({ projectId, signal });
			return wakes;
		},
		async shownTo(spaceId, actor) {
			runs.shown.push({ spaceId, actor });
			return async (run) => (hidden ? { ...run, worktreePath: "" } : run);
		},
	};
	return runs;
}

export type InMemoryScheduledProjects = ScheduledProjects & {
	add(project: {
		id: string;
		spaceId: string;
		hasFolder?: boolean;
		clonedHere?: boolean;
		firesHere?: boolean;
	}): void;
	remove(projectId: string): void;
};

export function inMemoryScheduledProjects(): InMemoryScheduledProjects {
	const projects = new Map<
		string,
		{
			spaceId: string;
			hasFolder: boolean;
			clonedHere: boolean;
			firesHere: boolean;
		}
	>();
	return {
		add({ id, spaceId, hasFolder, clonedHere, firesHere }) {
			projects.set(id, {
				spaceId,
				hasFolder: hasFolder ?? true,
				clonedHere: clonedHere ?? true,
				firesHere: firesHere ?? true,
			});
		},
		remove(projectId) {
			projects.delete(projectId);
		},

		async all() {
			return [...projects.keys()].map((id) => ({ id }));
		},
		async inSpace(projectId, spaceId) {
			const project = projects.get(projectId);
			if (!project || project.spaceId !== spaceId) {
				throw new Refusal("not-found", PROJECT_NOT_FOUND);
			}
			return { hasFolder: project.hasFolder, clonedHere: project.clonedHere };
		},
		async firesHere(projectId) {
			const project = projects.get(projectId);
			if (!project) throw new Refusal("not-found", PROJECT_NOT_FOUND);
			return project.firesHere;
		},
	};
}

export type InMemoryScheduleOffers = ScheduleOffers & {
	asked: {
		projectId: string;
		spaceId: string;
		actor: Actor | undefined;
		schedules: readonly Schedule[];
	}[];
	writeFor(personId: string): void;
	refuse(error: unknown): void;
};

export function inMemoryScheduleOffers(): InMemoryScheduleOffers {
	let person: string | null = null;
	let refusal: { error: unknown } | null = null;
	const offers: InMemoryScheduleOffers = {
		asked: [],
		writeFor: (personId) => {
			person = personId;
		},
		refuse: (error) => {
			refusal = { error };
		},
		async schedulesWithOffers(project, spaceId, actor, schedules) {
			offers.asked.push({ projectId: project.id, spaceId, actor, schedules });
			if (refusal) throw refusal.error;
			return schedules.map((schedule) =>
				person === null ? schedule : { ...schedule, person },
			);
		},
	};
	return offers;
}

export type InMemoryPullRequestScorer = PullRequestScorer & {
	taken: { projectId: string; webhook: WebhookEvent }[];
	fail(error: unknown): void;
};

export function inMemoryPullRequestScorer(): InMemoryPullRequestScorer {
	let failure: { error: unknown } | null = null;
	const scorer: InMemoryPullRequestScorer = {
		taken: [],
		fail: (error) => {
			failure = { error };
		},
		async take(projectId, webhook) {
			if (failure) throw failure.error;
			scorer.taken.push({ projectId, webhook });
			return 1;
		},
	};
	return scorer;
}

export type InMemoryWebhookSecrets = WebhookSecrets & {
	set(name: string, value: string): void;
	asked: { name: string; projectId: string }[];
};

export function inMemoryWebhookSecrets(): InMemoryWebhookSecrets {
	const values = new Map<string, string>();
	const secrets: InMemoryWebhookSecrets = {
		asked: [],
		set: (name, value) => {
			values.set(name, value);
		},
		async value(name, projectId) {
			secrets.asked.push({ name, projectId });
			return values.get(name);
		},
	};
	return secrets;
}

export type InMemoryScheduleSwitch = ScheduleSwitch & {
	turn(on: boolean): void;
	start(started: boolean): void;
};

export function inMemoryScheduleSwitch(): InMemoryScheduleSwitch {
	let on = true;
	let started = true;
	return {
		on: () => on,
		started: () => started,
		turn: (next) => {
			on = next;
		},
		start: (next) => {
			started = next;
		},
	};
}

export type InMemoryScheduleNotices = ScheduleNotices & {
	misses: MissedScheduleTime[];
	changes: { spaceId: string; projectId: string }[];
	failMissed(error: unknown): void;
	failChanged(error: unknown): void;
};

export function inMemoryScheduleNotices(): InMemoryScheduleNotices {
	let failure: { error: unknown } | null = null;
	let changeFailure: { error: unknown } | null = null;
	const notices: InMemoryScheduleNotices = {
		misses: [],
		changes: [],
		failMissed: (error) => {
			failure = { error };
		},
		failChanged: (error) => {
			changeFailure = { error };
		},
		async changed(spaceId, projectId) {
			if (changeFailure) throw changeFailure.error;
			notices.changes.push({ spaceId, projectId });
		},
		missed(time) {
			if (failure) throw failure.error;
			notices.misses.push(time);
		},
	};
	return notices;
}

export type InMemorySchedulePorts = {
	clock: InMemoryClock;
	access: InMemoryAccess;
	store: InMemoryScheduleStore;
	runs: InMemoryScheduledRuns;
	projects: InMemoryScheduledProjects;
	offers: InMemoryScheduleOffers;
	scorer: InMemoryPullRequestScorer;
	secrets: InMemoryWebhookSecrets;
	switch: InMemoryScheduleSwitch;
	notices: InMemoryScheduleNotices;
};

export function inMemorySchedulePorts(at: number): InMemorySchedulePorts {
	return {
		clock: inMemoryClock(at),
		access: inMemoryAccess(),
		store: inMemoryScheduleStore(),
		runs: inMemoryScheduledRuns(),
		projects: inMemoryScheduledProjects(),
		offers: inMemoryScheduleOffers(),
		scorer: inMemoryPullRequestScorer(),
		secrets: inMemoryWebhookSecrets(),
		switch: inMemoryScheduleSwitch(),
		notices: inMemoryScheduleNotices(),
	};
}
