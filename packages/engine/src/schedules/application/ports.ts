import type {
	FlowSources,
	JsonValue,
	Schedule,
	ScheduleIssue,
	WebhookEvent,
} from "@nightshift/flows";
import type { Actor, OffersPort, StartRunInput } from "../../contract";
import type { RunTrigger } from "../../log";
import type { RunSummary } from "../../read";
import type { RunStatus } from "../../run-status";
import type {
	ScheduleFiredFact,
	ScheduleHeldFact,
	ScheduleHistories,
	ScheduleSkippedFact,
} from "../domain/schedule-history";
import type { MissedScheduleTime } from "../domain/schedule-watch";
import type {
	WebhookDelivery,
	WebhookReceivedFact,
} from "../domain/webhook-delivery";

export type ScheduleStore = {
	list(
		projectId: string,
		options?: { validate?: boolean },
	): Promise<{ path: string; schedules: Schedule[]; issues: ScheduleIssue[] }>;
	save(
		projectId: string,
		schedules: readonly Schedule[],
	): Promise<ScheduleIssue[]>;
	flows(projectId: string): Promise<FlowSources>;
};

/** @filledBy devices */
export type PausedHere = {
	of(projectId: string): Promise<ReadonlySet<string>>;
	ended(projectId: string, scheduleIds: readonly string[]): Promise<void>;
};

export type ScheduleLog = {
	histories(): Promise<ScheduleHistories>;
	fired(fact: ScheduleFiredFact): Promise<void>;
	skipped(fact: ScheduleSkippedFact): Promise<void>;
	held(fact: ScheduleHeldFact): Promise<void>;
	received(fact: WebhookReceivedFact): Promise<void>;
	deliveries(
		projectId: string,
		scheduleId: string,
		limit: number,
	): Promise<WebhookDelivery[]>;
};

/** @filledBy engine/wire */
export type ScheduledRuns = {
	start(input: StartRunInput, trigger: RunTrigger): Promise<RunSummary>;
	hold(
		input: StartRunInput,
		trigger: { kind: "webhook"; scheduleId: string; at: number },
		latest: number,
	): Promise<{ runId: string } | { holdId: string }>;
	status(runId: string): Promise<RunStatus | null>;
	signal(
		projectId: string,
		signal: { name: string; key: string | null; data: JsonValue },
	): Promise<number>;
	shownTo(
		spaceId: string,
		actor: Actor,
	): Promise<(run: RunSummary) => Promise<RunSummary>>;
};

/** @filledBy engine/wire */
export type ScheduledProjects = {
	all(): Promise<{ id: string }[]>;
	inSpace(
		projectId: string,
		spaceId: string,
	): Promise<{ hasFolder: boolean; clonedHere: boolean }>;
	firesHere(projectId: string): Promise<boolean>;
};

/** @filledBy devices */
export type ScheduleOffers = OffersPort;

/** @filledBy engine/scores */
export type PullRequestScorer = {
	take(projectId: string, webhook: WebhookEvent): Promise<number>;
};

/** @filledBy engine/wire */
export type WebhookSecrets = {
	value(name: string, projectId: string): Promise<string | undefined>;
};

/** @filledBy engine/wire */
export type ScheduleSwitch = {
	on(): boolean;
	started(): boolean;
};

/** @filledBy engine/wire */
export type ScheduleNotices = {
	changed(spaceId: string, projectId: string): Promise<void>;
	missed(time: MissedScheduleTime): void;
};

/** @filledBy engine/wire */
export type Clock = () => number;

/** @filledBy engine/wire */
export type CleanerHours = {
	pick(
		from: number,
		until: number,
	): Promise<{ at: number; share: number; now: boolean } | null>;
};
