import type { CostSource } from "@nightshift/agents/pricing";
import type {
	AgentErrorKind,
	AgentHarnessName,
	AgentUsage,
} from "@nightshift/agents/types";
import type {
	AskForm,
	FlowNodeType,
	GateUrgency,
	ItemState,
	JsonValue,
	Outcome,
	OutcomeColor,
} from "@nightshift/flows";
import type { ComputerEnergy } from "../../../contract";
import type { StepMemory } from "../../../memory";
import type { GateVia } from "../run";
import type { RunEndReason, StepGuard } from "./end-reason";

export type SessionOutcome = "finished" | "stopped" | "failed" | "interrupted";

export type StepOutputs = Record<string, JsonValue>;

export type StandIn = "pinned" | "skipped";

export type InputValues = Record<string, JsonValue>;

export type GateDeadline = { at: number; choose: string };

export type GateChoice = {
	name: string;
	description?: string;
	color?: OutcomeColor;
	needsNote?: true;
	impact?: string;
};

export type GateBriefPart =
	| "urgency"
	| "situation"
	| "background"
	| "recommendation"
	| "impacts";

export type GateBackgroundItem = { text: string; source: string | null };

export type GateBrief = {
	urgencyBy: "flow" | "model" | "default";
	situation: string | null;
	background: GateBackgroundItem[];
	recommendation: { option: string | null; reason: string | null } | null;
	byModel: GateBriefPart[];
};

export type Scope = { parentStepId: string; itemId: string | null };

export function scopeKey(scope: Scope | null | undefined): string {
	return scope ? `${scope.parentStepId}/${scope.itemId ?? ""}` : "";
}

export type ItemFacts = {
	id: string;
	title: string;
	url: string | null;
	value: JsonValue;
};

export type HandOffFailure = "send" | "receive";

export type StepPayloads = {
	StepStarted: {
		nodeId: string;
		nodeType: FlowNodeType;
		visit: number;
		transcriptPath: string;
		logPath: string | null;
		scope?: Scope | null;
		deviceId: string;
		rung?: StepRung;
		test?: StandIn;
	} & StepBudget;
	StepReopened: { prompt: string | null } & StepBudget;
	StepEnergyMeasured: ComputerEnergy & { from: number; to: number };
	StepEnded: {
		outcome: StepOutcome;
		outputs: StepOutputs;
		error: string | null;
		costUsd?: number | null;
		costSource?: CostSource | null;
		guard?: StepGuard;
		endReason?: RunEndReason;
		handOffFailed?: HandOffFailure;
		variables?: Record<string, JsonValue>;
		kept?: { flowName: string; names: string[] };
		memory?: StepMemory;
		shapes?: Record<string, Record<string, unknown>>;
	};
	VariablesSet: {
		values: Record<string, JsonValue>;
		scope: Scope | null;
		kept?: string[];
	};
	GateOpened: {
		question: string;
		choices: GateChoice[];
		urgency?: GateUrgency;
		brief?: GateBrief;
		briefCostUsd?: number | null;
		briefCostSource?: CostSource | null;
		lockScreen?: true;
		deadline?: GateDeadline;
		form?: AskForm;
	};
	AnswerQueued: {
		choice: string;
		note: string;
		data?: JsonValue;
		via?: GateVia;
	};
	SessionStarted: {
		prompt: string;
		resumeSessionId: string | null;
		harness: AgentHarnessName;
	};
	HarnessSessionAssigned: { harnessSessionId: string; model: string | null };
	SessionUsage: {
		usage: AgentUsage;
		costUsd: number | null;
		costSource?: CostSource | null;
	};
	SessionEnded: {
		outcome: SessionOutcome;
		error: string | null;
		errorKind: AgentErrorKind | null;
		usage: AgentUsage | null;
		costUsd: number | null;
		costSource?: CostSource | null;
		resetAt: number | null;
	};
	EdgeTaken: {
		edgeId: string;
		from: string;
		to: string;
		outcome: Outcome;
		scope?: Scope | null;
	};
	FlowCalled: { flow: string; inputs: InputValues };
	ItemsRead: { count: number; open: number };
	ItemStarted: {
		item: ItemFacts;
		index: number;
		branch: string | null;
		baseBranch: string | null;
		inputs: InputValues;
	};
	ItemBlocked: { item: ItemFacts; blocker: string; reason: string };
	ItemEnded: {
		itemId: string;
		state: Exclude<ItemState, "running" | "blocked">;
		reason: string | null;
		outputs?: StepOutputs;
	};
};

export type StepBudget = {
	timeoutMs?: number;
	idleMs?: number;
};

export type RungBy = "rule" | "model" | "agent" | "flow" | "person";

export type StepRung = {
	by: RungBy;
	tier?: number;
	last?: true;
};

export type StepOutcome = Outcome | "error" | "stopped" | "interrupted";
