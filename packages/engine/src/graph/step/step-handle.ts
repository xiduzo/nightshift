import type { Command } from "@langchain/langgraph";
import type { CostSource } from "@nightshift/agents/pricing";
import type { TemplateContext } from "@nightshift/flows";
import type { Device } from "../../device";
import type {
	DerivedStep,
	EnginePayloads,
	GateChoice,
	HandOffFailure,
	KnowledgeUseEvent,
	RunEndReason,
	RunState,
	RunWarningKind,
	SessionSpend,
	StepEvent,
	StepGuard,
	StepOutcome,
	StepOutputs,
	StepStandIn,
} from "../../log";
import type { StepMemory } from "../../memory";
import type { Climb } from "../cascade";
import type { ResumeRules } from "../context";
import type { StepEnd } from "../route";
import type { CascadeTry, RunStateUpdate } from "../state";
import type { WrittenBrief } from "./gate-brief";
import type { StepEntry } from "./resume-point";
import type { DeviceWait, OwnWait, WaitRequest } from "./sleep";

export type AbortReason =
	| "stopped"
	| "timeout"
	| "idle"
	| "outrun"
	| "cut"
	| GuardReason;

export type GuardReason = "budget" | "turns" | "looping";

export type StepStart = (
	| { kind: "new"; untimed?: true; standIn?: StepStandIn }
	| { kind: "reopen"; stepId: string; prompt: string | null }
	| { kind: "continue"; stepId: string; quiet?: boolean }
) & {
	climb?: Climb;
};

export type SessionRecord = {
	id: string;
	assigned(harnessSessionId: string, model: string | null): Promise<void>;
	spent(spent: SessionSpend): Promise<void>;
	ended(payload: EnginePayloads["SessionEnded"]): Promise<void>;
};

export type StepHandle = {
	stepId: string;
	visit: number;
	device: Device;
	worktree: string;
	existing: DerivedStep | null;
	runState: RunState;
	tctx: TemplateContext;
	signal: AbortSignal;
	record(sessionId: string | null, event: StepEvent): void;
	touch(): void;
	session(start: EnginePayloads["SessionStarted"]): Promise<SessionRecord>;
	warn(kind: RunWarningKind, message: string): Promise<void>;
	usedKnowledge(sessionId: string, used: KnowledgeUseEvent): Promise<void>;
	halt(reason: GuardReason, message: string): void;
	whenIdle(take: (() => boolean) | null): void;
	stall(more?: string): void;
};

export type OpenStep = StepHandle & {
	opened: StepStart["kind"];
	end(
		outcome: StepOutcome,
		outputs: StepOutputs,
		error: string | null,
		extra?: EndExtra & {
			skipWrites?: boolean;
		},
	): Promise<StepEnd>;
	endAndGo(
		outcome: StepOutcome,
		outputs: StepOutputs,
		error: string | null,
		extra?: EndExtra & {
			update?: RunStateUpdate;
			trail?: Partial<CascadeTry>;
		},
	): Promise<Command>;
	leaveOpen(): void;
};

export type EndExtra = {
	costUsd?: number | null;
	costSource?: CostSource | null;
	harnessSessionId?: string | null;
	guard?: StepGuard;
	endReason?: RunEndReason;
	handOffFailed?: HandOffFailure;
	memory?: StepMemory;
};

export type BeginStep =
	| { kind: "step"; step: OpenStep }
	| { kind: "parked"; command: Command };

export type BodyEnd = {
	kind: "end";
	outcome: StepOutcome;
	outputs: StepOutputs;
	error: string | null;
	costUsd?: number | null;
	costSource?: CostSource | null;
	harnessSessionId?: string | null;
	handOffFailed?: HandOffFailure;
	memory?: StepMemory;
	trail?: Partial<CascadeTry>;
};

export type BodyResult =
	| BodyEnd
	| {
			kind: "aborted";
			outputs: StepOutputs;
			costUsd?: number | null;
			costSource?: CostSource | null;
			harnessSessionId?: string | null;
	  }
	| ({
			kind: "wait";
			costUsd?: number | null;
			costSource?: CostSource | null;
	  } & WaitRequest)
	| ({ kind: "sleep" } & OwnWait)
	| ({ kind: "offline" } & DeviceWait)
	| {
			kind: "ask";
			question: string;
			choices: GateChoice[];
			outputs: StepOutputs;
			brief?: Omit<WrittenBrief, "cost">;
	  };

export type StepSpec = {
	rules: ResumeRules;
	body(step: StepHandle, entry: StepEntry): Promise<BodyResult>;
	outputs?(step: StepHandle): StepOutputs | Promise<StepOutputs>;
	givesUp?(step: StepHandle, why: string | null): Promise<BodyEnd>;
	update?: RunStateUpdate;
	climb?: Climb;
	standIn?: StepStandIn;
};
