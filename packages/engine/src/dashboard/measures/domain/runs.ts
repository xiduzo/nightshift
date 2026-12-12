import type { Flow, FlowNodeType } from "@nightshift/flows";
import type { HourFact } from "../../../contract";
import type { RunResult, RunStatus } from "../../../run-status";

export const NEEDED_YOU_REASONS = [
	"gate",
	"ask",
	"resumed",
	"stopped",
	"took-over",
] as const;
export type NeededYouReason = (typeof NEEDED_YOU_REASONS)[number];

export type NeededYou = {
	reason: NeededYouReason;
	at: number;
	planned: boolean;
	nodeId?: string;
	question?: string;
};

export type Ladder = "work" | "choice";
export type Rung = "rule" | "first" | "later" | "person" | "deadline" | "none";
export type RungBy = "rule" | "model" | "agent" | "flow" | "person";

export type RunRung = {
	ladder: Ladder;
	nodeId: string;
	via?: string;
	rung: Rung;
	by: RungBy;
	tier: string | null;
	landed: number;
	costUsd: number;
	costEstimated: boolean;
	costMissing: number;
	picked?: number;
	unsure?: number;
};

export type RunScore = {
	score: string;
	value: number;
	label: string | null;
	stepId: string | null;
	at: number;
	by: "person" | "deadline" | null;
};

export type RunIn = {
	id: string;
	projectId: string;
	flowName: string | null;
	title: string;
	branch: string;
	trigger: { kind: "manual" } | { kind: "schedule" | "webhook"; at: number };
	hour?: Pick<HourFact, "cleaner">;
	energy?: { wh: number; measuredWh?: number } | null;
	status: RunStatus;
	reason: string | null;
	endReason: string | null;
	result: RunResult | null;
	createdAt: number;
	endedAt: number | null;
	costUsd: number;
	costEstimated: boolean;
	costMissing: number;
	costCalls: number;
	warnings: {
		kind: string;
		message: string;
		nodeId: string | null;
		at: number;
	}[];
	subflows: {
		flowName: string;
		status: RunStatus;
		costUsd: number;
		costEstimated: boolean;
		costMissing: number;
		costCalls: number;
		startedAt: number;
		endedAt: number | null;
	}[];
	gates: {
		openedAt: number;
		closedAt: number | null;
		answeredBy: "person" | "deadline" | null;
	}[];
	neededYou: NeededYou[];
	report?: { stepId: string; excerpt: string; more: boolean };
	sleeps: { from: number; to: number | null }[];
	metrics: {
		wallMs: number | null;
		agentMs: number;
		gateWaitMs: number;
		tokens: {
			input: number;
			output: number;
			cacheRead: number;
			cacheWrite: number;
		};
		scores?: RunScore[];
		ladder?: RunRung[];
	};
	test?: { pinned: string[]; skipped: string[] };
	keptFrom?: { steps: string[] };
};

export function keptSteps(run: Pick<RunIn, "keptFrom">): boolean {
	return (run.keptFrom?.steps.length ?? 0) > 0;
}

export type RunDetailIn = RunIn & { flow: Flow; steps: StepIn[] };

export type StepIn = {
	nodeId: string;
	nodeType: FlowNodeType;
	visit: number;
	endedAt: number | null;
	outcome: string | null;
	outputs: Record<string, unknown>;
	error: string | null;
	scope: { parentStepId: string; itemId: string | null } | null;
	costUsd: number;
	gate: { openedAt: number; deadline: unknown } | null;
	handOffFailed?: "send" | "receive";
};

export type RevisionIn = {
	at: number;
	kind: "save" | "restore" | "import" | "merge" | "copy" | "upgrade" | "infer";
	changes: {
		added: number;
		removed: number;
		changed: number;
		edges: number;
		other: number;
		empty: boolean;
	} | null;
};
