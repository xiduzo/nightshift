import type { AnswerCost } from "./assistant";
import type {
	Actor,
	KnowledgeUseEvent,
	LeaseHost,
	MemberChange,
} from "./contract";
import type { Dashboard } from "./dashboard";
import type { Energy } from "./energy";
import type { FlowMergePlan, ProjectFlows } from "./flows";
import type { Runner } from "./graph";
import type { createLeaseKeeper, createLeaseStore } from "./leases";
import {
	type createLandedFeed,
	knowledgeUseEvent,
	type LandedScope,
	logMemberChange,
	type RunLog,
} from "./log";
import { type LandedFact, landedFacts, type RunTrace } from "./read";
import type { RunHere, Views } from "./runs";
import type {
	ScheduleMissed,
	Schedules,
	WebhookAnswer,
	WebhookRequest,
} from "./schedules";
import type { createPullRequestWatch } from "./scores";
import type { SpaceEngine } from "./space-engine";
import type { MovedProjects, ProjectsMove, SpaceMove } from "./space-move";
import type { Spaces } from "./spaces";
import type { wireEngineAccess } from "./wire-access";
import type { wireEngineActions } from "./wire-actions";
import type { wireEngineAnswerCosts } from "./wire-answer-costs";
import type { wireEngineGates } from "./wire-gates";
import type { wireEngineMove } from "./wire-move";
import type { createScheduleNotices } from "./wire-schedules";
import type { wireEngineStart } from "./wire-start";
import type { wireEngineViews } from "./wire-views";

export interface Engine {
	space(spaceId: string, actor: Actor): SpaceEngine;
	keepAnswerCost(cost: AnswerCost): Promise<void>;
	logMemberChange(change: MemberChange): Promise<void>;
	keptWorkGone(run: { id: string; projectId: string }): Promise<string | null>;
	leases: LeaseHost;
	onLandedFacts(
		listener: (facts: readonly LandedFact[]) => void,
		scope?: LandedScope,
	): () => void;
	noteKnowledge(runId: string, event: KnowledgeUseEvent): Promise<void>;
	onScheduleMissed(listener: (missed: ScheduleMissed) => void): () => void;
	onSchedulesChanged(
		listener: (spaceId: string, projectId: string) => Promise<void>,
	): () => void;
	moveProjects(move: ProjectsMove): Promise<MovedProjects>;
	forgetSpace(spaceId: string): Promise<boolean>;
	readonly flows: Pick<ProjectFlows, "flows" | "schedules" | "note"> & {
		planMerge(
			source: string,
			destination: string,
			persons?: Readonly<Record<string, string>>,
		): Promise<FlowMergePlan>;
		merge(
			source: string,
			destination: string,
			options?: {
				persons?: Readonly<Record<string, string>>;
				apart?: string;
			},
		): Promise<FlowMergePlan>;
	};
	usageAllowed(): Promise<boolean>;
	runHere(runId: string): Promise<RunHere | null>;
	runTrace(runId: string): Promise<RunTrace | null>;
	deviceBack(deviceId: string): Promise<void>;
	hostBack(): Promise<void>;
	scoreOpenPullRequests(): Promise<void>;
	webhook(
		request: WebhookRequest,
	): Promise<{ answer: WebhookAnswer; done: Promise<void> }>;
	dispose(): Promise<void>;
	readonly runs: RunUseCases;
	readonly gates: GateUseCases;
	readonly answerCosts: SharedAnswerCosts;
	readonly dashboard: Dashboard;
	readonly energy: Energy;
}

export type RunUseCases = ReturnType<typeof wireEngineAccess>["runs"] &
	ReturnType<typeof wireEngineActions>["runs"] &
	ReturnType<typeof wireEngineStart>["runs"] &
	ReturnType<typeof wireEngineMove>["runs"] &
	ReturnType<typeof wireEngineViews>["runs"];

type ViewRuns = ReturnType<typeof wireEngineViews>["runs"];

export type GateUseCases = ReturnType<typeof wireEngineGates>["cases"];

export type SharedAnswerCosts = ReturnType<
	typeof wireEngineAnswerCosts
>["shared"];

export type EngineInternals = {
	minuteMs?: number;
	secondMs?: number;
	now?: () => number;
	signal?: AbortSignal;
	scheduleTickMs?: number;
	resumeGraceMs?: number;
	runLog?: RunLog;
	overdueSweepMs?: number;
	cleanupDelayMs?: number;
	cleanupEveryMs?: number;
	cleanupSwept?: () => void;
};

export type EngineParts = {
	ready: Promise<unknown>;
	recovered: Promise<unknown>;
	lifetime: AbortController;
	space: Engine["space"];
	log: RunLog;
	spaces: Pick<Spaces, "readUsageAllowed">;
	flows: Engine["flows"];
	spaceMove: Pick<SpaceMove, "moveProjects" | "forgetSpace">;
	leaseStore: Pick<
		ReturnType<typeof createLeaseStore>,
		"take" | "renew" | "release"
	>;
	leases: Pick<ReturnType<typeof createLeaseKeeper>, "renewAll">;
	landed: Pick<ReturnType<typeof createLandedFeed>, "subscribe" | "close">;
	runner: Pick<Runner, "release">;
	runs: Omit<RunUseCases, keyof ViewRuns>;
	gates: GateUseCases;
	answerCosts: Pick<
		ReturnType<typeof wireEngineAnswerCosts>,
		"keep" | "shared"
	>;
	dashboard: Dashboard;
	energy: Energy;

	scheduleNotices: Pick<
		ReturnType<typeof createScheduleNotices>,
		"onMissed" | "onChanged"
	>;
	schedules: Pick<Schedules, "receiveWebhook">;
	pullRequestWatch: Pick<ReturnType<typeof createPullRequestWatch>, "score">;

	views: { cases: Pick<Views, "readRunHere" | "readRunTrace">; runs: ViewRuns };

	keptWorkGone: Engine["keptWorkGone"];

	wakeLeaseSleeps(): void;
	wakeOfflineSleeps(): Promise<void>;
};

export function engineOf(parts: EngineParts): Engine {
	const {
		ready,
		recovered,
		lifetime,
		space,
		log: runLog,
		spaces,
		flows: projectFlows,
		spaceMove,
		leaseStore,
		leases,
		landed,
		runner,
		scheduleNotices,
		schedules,
		pullRequestWatch,
		views,
	} = parts;

	return {
		space,

		async keepAnswerCost(cost) {
			await ready;
			await parts.answerCosts.keep(cost);
		},
		logMemberChange: (change) => logMemberChange(runLog, change),
		async keptWorkGone(run) {
			await ready;
			return parts.keptWorkGone(run);
		},
		async moveProjects(move) {
			await ready;
			return spaceMove.moveProjects(move);
		},
		async forgetSpace(spaceId) {
			await ready;
			return spaceMove.forgetSpace({ spaceId });
		},
		flows: projectFlows,
		async usageAllowed() {
			await ready;
			return spaces.readUsageAllowed();
		},

		leases: {
			take: (take) => leaseStore.take(take),
			renew: (input) => leaseStore.renew(input),
			release: async (input) => {
				await leaseStore.release(input);
				parts.wakeLeaseSleeps();
			},
		},
		async hostBack() {
			await recovered;
			await leases.renewAll();
		},

		onLandedFacts: (listener, scope) =>
			landed.subscribe((events) => listener(landedFacts(events)), scope),
		async noteKnowledge(runId, { projectId, use }) {
			await ready;
			await runLog.append({
				...knowledgeUseEvent(projectId, use, "step"),
				runId,
			});
		},

		onScheduleMissed: scheduleNotices.onMissed,
		onSchedulesChanged: scheduleNotices.onChanged,
		async scoreOpenPullRequests() {
			await ready;
			await pullRequestWatch.score();
		},
		async webhook(request) {
			await ready;
			return schedules.receiveWebhook(request);
		},

		async runHere(runId) {
			await ready;
			return views.cases.readRunHere({ runId });
		},
		async runTrace(runId) {
			await ready;
			return views.cases.readRunTrace({ runId });
		},

		async deviceBack(_deviceId) {
			await ready;
			await parts.wakeOfflineSleeps();
		},

		runs: whenReady(ready, { ...parts.runs, ...views.runs }),

		gates: whenReady(ready, parts.gates),

		answerCosts: parts.answerCosts.shared,

		dashboard: parts.dashboard,
		energy: parts.energy,

		async dispose() {
			lifetime.abort();
			landed.close();
			await runner.release();
		},
	};
}

function whenReady<T extends Record<string, (...args: never[]) => unknown>>(
	ready: Promise<unknown>,
	cases: T,
): T {
	return Object.fromEntries(
		Object.entries(cases).map(([name, useCase]) => [
			name,
			async (...args: never[]) => {
				await ready;
				return useCase(...args);
			},
		]),
	) as T;
}
