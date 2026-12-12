import type { AgentHarnessName } from "@nightshift/agents/types";
import type { Outcome } from "@nightshift/flows";
import { iso } from "@nightshift/time";
import type { HourFact } from "../../../contract";
import type { RunResult, RunStatus } from "../../../run-status";
import type {
	InputValues,
	RunEndReason,
	Scope,
	StepOutcome,
	StepOutputs,
} from "../step";

export type RunEnding = Exclude<RunStatus, "running">;

export type PinnedOutput = {
	runId: string;
	stepId: string;
	endedAt: number;
	outcome: StepOutcome;
	outputs: StepOutputs;
};

export type TestRun = {
	pinned: Record<string, PinnedOutput>;
	skipped: Record<string, Outcome>;
};

export type KeptSteps = {
	runId: string;
	endedAt: number;
	steps: Record<string, PinnedOutput>;
};

export type ResumedBy = "person" | "daemon";
export type StoppedBy = "person" | "daemon";
export type ResumeAction = "restart" | "rerun";

export type RunPayloads = {
	RunStarted: {
		projectId: string;
		flowName: string | null;
		flowRevision?: string;
		title: string;
		start: string;
		stopAt?: number | null;
		inputs: InputValues;
		trigger?: RunTrigger;
		startedBy?: string | null;
		runFolder?: true;
		test?: TestRun;
		kept?: KeptSteps;
		hour?: HourFact;
	};
	WorktreeCreated: { worktreePath: string; branch: string; baseRef: string };
	StepMoved: {
		from: string;
		to: string;
	};
	HandedOff: {
		from: string;
		to: string;
		commit: string;
		branch: string;
		worktreePath: string;
	};
	WalkerMoved: { from: string; to: string; by: string | null };
	WalkerArrived: { from: string };
	RunResumed: {
		nodeId: string;
		stepId: string | null;
		prompt: string | null;
		scope?: Scope | null;
		clearStopAt?: boolean;
		by: ResumedBy;
		reason?: string;
		action?: ResumeAction;
	};
	StopRequested: { by: StoppedBy; restart?: true };
	RunTakenOver: { by: string | null; harness: AgentHarnessName };
	StopAfterStepRequested: Record<string, never>;
	StopAfterStepCancelled: Record<string, never>;
	RunEnded: {
		status: RunEnding;
		reason: string | null;
		endReason: RunEndReason;
		node?: string;
		result?: RunResult;
		again?: true;
	};
	RunWarned: { kind: RunWarningKind; message: string };
	PullRequestOpened: { url: string };
	Scored: {
		score: string;
		value: number;
		label: string | null;
		by?: "person" | "deadline";
		via?: GateVia;
	};
};

export type RunWarningKind =
	| "cost-unknown"
	| "budget"
	| "turns"
	| "stalled"
	| "looping"
	| "base-ref"
	| "score"
	| "device-fallback"
	| "shape"
	| "report"
	| "answer-dropped";

export type ScoreName =
	| "gate_decision"
	| "useful"
	| "pr_merged"
	| "pr_closed"
	| "reverted_within_7d";

export type GateVia = "web" | "phone" | "lock_screen" | "_OTHER";

export type RunTrigger =
	| { kind: "manual" }
	| { kind: "schedule"; scheduleId: string; at: number }
	| { kind: "webhook"; scheduleId: string; at: number };

export function runDueAt(trigger: RunTrigger | undefined): string {
	return trigger?.kind === "schedule" ? iso(trigger.at) : "";
}
