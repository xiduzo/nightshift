import type { AgentHarnessName } from "@nightshift/agents/types";
import type { FlowNodeType } from "@nightshift/flows";
import {
	type CostTally,
	type DerivedSession,
	type DerivedStep,
	type RunEnding,
	type RunEndReason,
	type RunState,
	type RunTrigger,
	type StepOutcome,
	sessionCost,
	type WaitReason,
} from "../log";
import { isTestRun } from "../run-status";
import {
	type Ladder,
	type Landing,
	ladderOf,
	type Rung,
	type TryRung,
} from "./ladder";
import { type NeededYou, neededYouOf } from "./needed-you";
import {
	type CostBasis,
	costBasis,
	sessionTokens,
	type TokenCounts,
} from "./run-metrics";
import { deriveSteps, deriveTrigger } from "./run-views";

export type TraceRunEnd = {
	seq: number;
	openedAt: number;
	at: number;
	status: RunEnding;
	reason: string | null;
	endReason: RunEndReason;
	first: boolean;
	neededYou: boolean;
};

export type TraceStepEnd = {
	seq: number;
	openedAt: number;
	at: number;
	outcome: StepOutcome;
	error: string | null;
	guard?: string | null;
	costUsd: number | null;
	costBasis: CostBasis;
	first: boolean;
	sessions: TraceSession[];
	gateWaits: TraceGateWait[];
	sleeps: TraceSleep[];
	knowledge: { searches: number; reads: number };
	landing?: TraceLanding;
};

export type TraceLanding = {
	ladder: Ladder;
	rung: Rung;
	tier: string | null;
	tries: number;
	costUsd: number | null;
	unsure?: true;
};

export type TraceSession = {
	id: string;
	harness: AgentHarnessName;
	model: string | null;
	startedAt: number;
	endedAt: number | null;
	costUsd: number | null;
	costBasis: CostBasis;
	tokens: TokenCounts;
};

export type TraceSleep = { from: number; to: number; reason: WaitReason };

export type TraceGateWait = { from: number; to: number };

export type TraceStep = {
	id: string;
	nodeId: string;
	nodeType: FlowNodeType;
	visit: number;
	parentStepId: string | null;
	deviceId: string;
	rung?: TryRung;
	startedAt: number;
	ends: TraceStepEnd[];
};

export type RunTrace = {
	runId: string;
	projectId: string | null;
	flowName: string | null;
	trigger: RunTrigger["kind"];
	startedAt: number | null;
	ends: TraceRunEnd[];
	steps: TraceStep[];
	neededYou: NeededYou[];
	test: boolean;
};

export function runTrace(run: RunState, stepId?: string): RunTrace | null {
	if (!run.runId) return null;
	const started = run.started;
	const all = deriveSteps(run);
	const ladder = ladderOf(all);
	const neededYou = neededYouOf(run, ladder.fallbacks);
	const steps =
		stepId === undefined ? all : all.filter((step) => step.id === stepId);
	const landed = new Map(
		ladder.landings.map((landing) => [landing.stepId, landing]),
	);
	return {
		runId: run.runId,
		projectId: started?.payload.projectId ?? null,
		flowName: started?.payload.flowName ?? null,
		trigger: deriveTrigger(run).kind,
		startedAt: started?.at ?? null,
		ends: run.ends.map((end, i) => ({
			seq: end.seq,
			openedAt: end.openedAt,
			at: end.at,
			status: end.payload.status,
			reason: end.payload.reason,
			endReason: end.payload.endReason,
			first: i === 0,
			neededYou: neededYou.some((act) => act.at <= end.at),
		})),
		steps: steps.map((step) => {
			const rung = ladder.tries.get(step.id);
			return {
				id: step.id,
				nodeId: step.nodeId,
				nodeType: step.nodeType,
				visit: step.visit,
				parentStepId: step.scope?.parentStepId ?? null,
				deviceId: step.deviceId,
				...(rung ? { rung } : {}),
				startedAt: step.startedAt,
				ends: stepEnds(step, landed.get(step.id)),
			};
		}),
		neededYou,
		test: isTestRun(run),
	};
}

function traceLanding(landing: Landing): TraceLanding {
	const { cost } = landing;
	return {
		ladder: landing.ladder,
		rung: landing.rung,
		tier: landing.tier,
		tries: landing.tries,
		costUsd: cost.missing === 0 ? cost.usd : null,
		...(landing.unsure ? { unsure: true as const } : {}),
	};
}

function knownUsd(cost: CostTally): number | null {
	return cost.calls > 0 && cost.missing === 0 ? cost.usd : null;
}

function traceSession(session: DerivedSession): TraceSession {
	const spent = sessionCost(session);
	return {
		id: session.id,
		harness: session.harness,
		model: session.model,
		startedAt: session.startedAt,
		endedAt: session.endedAt,
		costUsd: knownUsd(spent),
		costBasis: costBasis(spent),
		tokens: sessionTokens(session),
	};
}

function knowledgeIn(step: DerivedStep, from: number, to: number) {
	let searches = 0;
	let reads = 0;
	for (const use of step.knowledge) {
		if (use.seq < from || use.seq > to) continue;
		if (use.type === "KnowledgeSearched") searches++;
		else reads++;
	}
	return { searches, reads };
}

function stepEnds(step: DerivedStep, landing?: Landing): TraceStepEnd[] {
	const ends: TraceStepEnd[] = [];
	step.openings.forEach((opening, index) => {
		const { end } = opening;
		if (!end) return;
		ends.push({
			seq: end.seq,
			openedAt: opening.at,
			at: end.at,
			outcome: end.payload.outcome,
			error: end.payload.error,
			...(end.payload.guard ? { guard: end.payload.guard } : {}),
			costUsd: knownUsd(end.cost),
			costBasis: costBasis(end.cost),
			first: ends.length === 0,
			sessions: step.sessions
				.filter((s) => s.opening === index)
				.map(traceSession),
			gateWaits: step.gateWaits
				.filter((w) => w.opening === index)
				.map(({ from, to }) => ({ from, to: to ?? end.at })),
			sleeps: step.sleeps
				.filter((w) => w.opening === index)
				.map(({ from, to, reason }) => ({ from, to: to ?? end.at, reason })),
			knowledge: knowledgeIn(step, opening.seq, end.seq),
		});
	});
	const last = ends.at(-1);
	if (landing && last) last.landing = traceLanding(landing);
	return ends;
}
