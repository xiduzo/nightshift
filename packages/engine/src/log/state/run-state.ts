import type { AgentHarnessName } from "@nightshift/agents/types";
import type {
	AskForm,
	FlowNodeType,
	GateUrgency,
	ItemState,
	JsonValue,
	NodeOutputs,
} from "@nightshift/flows";
import type { ComputerEnergy } from "../../contract";
import type { RunResult, RunStatus } from "../../run-status";
import type {
	AnsweredBy,
	EnginePayloads,
	GateBrief,
	GateChoice,
	GateDeadline,
	InputValues,
	ItemFacts,
	KeptSteps,
	RunEnding,
	RunEndReason,
	Scope,
	StandIn,
	StepOutcome,
	StepOutputs,
	StepRung,
	StoppedBy,
	TestRun,
	WaitReason,
} from "../events";
import type { CostTally } from "./cost";
import type { Hold } from "./holds";
import type { SessionSpend } from "./live-spend";

export type DerivedSession = {
	id: string;
	stepId: string | null;
	prompt: string;
	promptKey: string;
	resumeSessionId: string | null;
	harness: AgentHarnessName;
	harnessSessionId: string | null;
	model: string | null;
	startedAt: number;
	startSeq: number;
	opening: number | null;
	endedAt: number | null;
	lastAt: number;
	ending: EnginePayloads["SessionEnded"] | null;
	spent: SessionSpend | null;
};

export type DerivedItem = {
	facts: ItemFacts;
	index: number | null;
	state: ItemState;
	open: boolean;
	branch: string | null;
	baseBranch: string | null;
	inputs: InputValues | null;
	outputs: StepOutputs;
	startedAt: number;
	endedAt: number | null;
	reason: string | null;
};

export type StepSleep = { from: number; to: number | null };

type PartSpan = StepSleep & { opening: number };

export type GateWait = PartSpan & {
	question: string;
	urgency: GateUrgency;
	choices: GateChoice[];
	brief: GateBrief;
	briefCost?: CostTally;
	answeredBy: AnsweredBy | null;
	answer: string | null;
	answeredAt?: number;
	ask?: true;
};

export type SleepSpan = PartSpan & {
	reason: WaitReason;
	signal: string | null;
};

export type StepEnd = {
	seq: number;
	at: number;
	payload: EnginePayloads["StepEnded"];
	cost: CostTally;
};

export type StepOpening = {
	kind: "start" | "reopen";
	seq: number;
	at: number;
	prompt: string | null;
	end: StepEnd | null;
};

export type DerivedStep = {
	id: string;
	nodeId: string;
	nodeType: FlowNodeType;
	visit: number;
	scope: Scope | null;
	transcriptPath: string;
	logPath: string | null;
	deviceId: string;
	moved?: true;
	rung?: StepRung;
	test?: StandIn;
	pinnedFrom?: { runId: string; stepId: string; endedAt: number };
	keptFrom?: { runId: string; stepId: string; endedAt: number };
	startedAt: number;
	startSeq: number;
	openedSeq: number;
	openings: readonly StepOpening[];
	endedAt: number | null;
	outcome: StepOutcome | null;
	outputs: StepOutputs;
	error: string | null;
	sessions: readonly DerivedSession[];
	cost: CostTally;
	gate: {
		question: string;
		choices: GateChoice[];
		urgency: GateUrgency;
		brief: GateBrief;
		lockScreen: boolean;
		openedAt: number;
		openedSeq: number;
		deadline: GateDeadline | null;
		form: AskForm | null;
		queued: EnginePayloads["AnswerQueued"] | null;
		dropped: string | null;
	} | null;
	sleeps: readonly SleepSpan[];
	gateWaits: readonly GateWait[];
	items: readonly DerivedItem[];
	knowledge: readonly KnowledgeUseFact[];
	computer: ComputerEnergy | null;
	call: EnginePayloads["FlowCalled"] | null;
	clock: { timeoutMs: number | null; idleMs: number | null; since: number };
};

export type KnowledgeUseFact =
	| ({ type: "KnowledgeSearched" } & Logged<"KnowledgeSearched">)
	| ({ type: "KnowledgeRead" } & Logged<"KnowledgeRead">);

export type VariableChange = {
	scope: Scope | null;
	name: string;
	value: JsonValue;
	stepId: string | null;
	kept?: true;
	at: number;
};

export type Logged<T extends keyof EnginePayloads> = {
	seq: number;
	at: number;
	stepId: string | null;
	payload: EnginePayloads[T];
};

export type ScopeEdges = {
	scope: Scope | null;
	taken: readonly Logged<"EdgeTaken">[];
};

export type StopFact = {
	seq: number;
	at: number;
	by: StoppedBy;
	restart: boolean;
	afterStep: boolean;
};

export type EarlyWake = Logged<"WaitEnded"> & { reason: WaitReason | null };

export type RunEndFact = Logged<"RunEnded"> & { openedAt: number };

export type RunEnd = {
	seq: number;
	at: number;
	status: RunEnding;
	reason: string | null;
	result: RunResult | null;
	endReason: RunEndReason;
};

export type OpenGateFact = {
	stepId: string;
	nodeId: string;
	visit: number;
	question: string;
	choices: GateChoice[];
	urgency: GateUrgency;
	brief: GateBrief;
	lockScreen: boolean;
	openedAt: number;
	deadline: GateDeadline | null;
	form: AskForm | null;
	branchesWork: boolean;
	answerQueued: boolean;
	answerDropped: string | null;
};

export type SleepFact = {
	stepId: string;
	reason: WaitReason;
	until: number | null;
	message: string;
	signal: string | null;
	signalKey: string | null;
	signalRules: { outcome: string; when: string }[];
};

export type RunState = {
	runId: string | null;
	lastSeq: number;
	lastAt: number | null;
	status: RunStatus;
	end: RunEnd | null;
	gates: readonly OpenGateFact[];
	gate: OpenGateFact | null;
	sleep: SleepFact | null;
	started: Logged<"RunStarted"> | null;
	latest: { seq: number; at: number } | null;
	walk: { seq: number; at: number } | null;
	budgetFrom: number;
	ends: readonly RunEndFact[];
	resumes: readonly Logged<"RunResumed">[];
	daemonResumes: number;
	stopAt: number | null;
	stopAfterStep: boolean;
	stops: readonly StopFact[];
	takeOvers: readonly Logged<"RunTakenOver">[];
	earlyWakes: readonly EarlyWake[];
	stepsSinceWalk: number;
	warnings: readonly Logged<"RunWarned">[];
	scores: readonly Logged<"Scored">[];
	pullRequest: { url: string; at: number } | null;
	runFolder: boolean;
	test: TestRun | null;
	kept: KeptSteps | null;
	worktree: EnginePayloads["WorktreeCreated"] | null;
	moves: readonly (
		| ({ kind: "created" } & Logged<"WorktreeCreated">)
		| ({ kind: "handed-off" } & Logged<"HandedOff">)
	)[];
	edges: ReadonlyMap<string, ScopeEdges>;
	lastEdge: Logged<"EdgeTaken"> | null;
	waits: readonly Logged<"WaitStarted">[];
	variables: ReadonlyMap<string, Record<string, JsonValue>>;
	variableChanges: readonly VariableChange[];
	nodeOutputs: ReadonlyMap<string, NodeOutputs>;
	visits: ReadonlyMap<string, number>;
	steps: ReadonlyMap<string, DerivedStep>;
	sessions: ReadonlyMap<string, DerivedSession>;
	holds: readonly Hold[];
	endedHolding: readonly Hold[];
};

export function visitKey(nodeId: string, key: string): string {
	return `${key}\n${nodeId}`;
}
