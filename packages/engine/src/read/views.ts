import type {
	AskForm,
	Flow,
	FlowNodeType,
	GateUrgency,
	ItemState,
	JsonValue,
} from "@nightshift/flows";
import type {
	HourFact,
	RunCommandKind,
	StartedByNightShift,
} from "../contract";
import type {
	AnsweredBy,
	GateBrief,
	GateChoice,
	GateDeadline,
	HandOffFailure,
	ResumeAction,
	ResumedBy,
	RunEndReason,
	RunTrigger,
	RunWarningKind,
	Scope,
	SessionOutcome,
	StandIn,
	StepOutcome,
	TranscriptEntry,
	VariableChange,
} from "../log";
import type { RunResult, RunStatus } from "../run-status";
import type { NeededYou } from "./needed-you";
import type { RunMetrics } from "./run-metrics";

export type FeedStep = { spaceId: string; runId: string; stepId: string };

export type StepSource = {
	path: string;
	section: string | null;
	page: number | null;
	line: number;
	read: boolean;
};

export type SessionSummary = {
	id: string;
	harnessSessionId: string | null;
	prompt?: string;
	createdAt: number;
	outcome: SessionOutcome | null;
	error: string | null;
	costUsd: number | null;
	costEstimated: boolean;
};

export type StepSummary = {
	id: string;
	nodeId: string;
	nodeType: FlowNodeType;
	visit: number;
	startedAt: number;
	endedAt: number | null;
	outcome: StepOutcome | null;
	outputs: Record<string, JsonValue>;
	error: string | null;
	scope: { parentStepId: string; itemId: string | null } | null;
	items: ItemSummary[];
	sessions: SessionSummary[];
	costUsd: number;
	costEstimated: boolean;
	costMissing: number;
	costCalls: number;
	device: RunDevice;
	gate: {
		question: string;
		choices: GateChoice[];
		openedAt: number;
		deadline: GateDeadline | null;
		form?: AskForm;
		answerQueued?: true;
	} | null;
	sleeps: { from: number; to: number | null }[];
	metrics: RunMetrics;
	sources?: StepSource[];
	test?: StandIn;
	pinnedFrom?: { runId: string; stepId: string; endedAt: number };
	keptFrom?: { runId: string; stepId: string; endedAt: number };
	handOffFailed?: HandOffFailure;
};

export type StepDetail = Omit<StepSummary, "sessions" | "items"> & {
	sessions: (Omit<SessionSummary, "prompt"> & { prompt: string })[];
	items: (Omit<ItemSummary, "value"> & { value: JsonValue })[];
};

export type ItemSummary = {
	id: string;
	title: string;
	url: string | null;
	value?: JsonValue;
	state: ItemState;
	branch: string | null;
	baseBranch: string | null;
	startedAt: number;
	endedAt: number | null;
	reason: string | null;
};

export type RunWalker = {
	id: string;
	name: string | null;
	thisDevice: boolean;
};

export type RunDevice = RunWalker;

export type PendingCommand = {
	id: string;
	kind: RunCommandKind;
	createdAt: number;
};

export type RunPerson = { id: string; name: string | null };

export type RunReportGlance = {
	stepId: string;
	excerpt: string;
	more: boolean;
};

export type RunSummary = {
	id: string;
	projectId: string;
	walker: RunWalker;
	device: RunDevice;
	trigger: RunTrigger;
	hour?: HourFact;
	startedBy: RunPerson | StartedByNightShift;
	flowName: string | null;
	title: string;
	worktreePath: string;
	branch: string;
	baseRef: string;
	runFolder?: boolean;
	status: RunStatus;
	reason: string | null;
	endReason: RunEndReason | null;
	result: RunResult | null;
	wakeAt: number | null;
	signal: string | null;
	inputs: Record<string, JsonValue>;
	stopAt: number | null;
	stopAfterStep: boolean;
	createdAt: number;
	lastActivityAt: number;
	endedAt: number | null;
	costUsd: number;
	costEstimated: boolean;
	costMissing: number;
	costCalls: number;
	warnings: RunWarning[];
	subflows: SubflowRun[];
	gates: {
		openedAt: number;
		closedAt: number | null;
		answeredBy: AnsweredBy | null;
	}[];
	neededYou: NeededYou[];
	report?: RunReportGlance;
	sleeps: { from: number; to: number | null }[];
	metrics: RunMetrics;
	test?: { pinned: string[]; skipped: string[] };
	keptFrom?: { runId: string; endedAt: number; steps: string[] };
};

export const DAY_RANGES = [7, 30, 90] as const;
export type DayRange = (typeof DAY_RANGES)[number];

export type ProjectRuns = {
	total: number;
	statuses: Partial<Record<RunStatus, number>>;
	tests?: Partial<Record<RunStatus, number>>;
	ranges: {
		range: DayRange;
		total: number;
		statuses: Partial<Record<RunStatus, number>>;
	}[];
	last: { id: string; title: string; createdAt: number } | null;
	nextWakeAt: number | null;
};

export type RunCursor = {
	createdAt: number;
	id: string;
	lastActivityAt: number;
};

type RunOrder = "started" | "activity";

export type RunPage = {
	limit?: number;
	cursor?: RunCursor;
	statuses?: readonly RunStatus[];
	order?: RunOrder;
};

export type SubflowRun = {
	flowName: string;
	status: RunStatus;
	costUsd: number;
	costEstimated: boolean;
	costMissing: number;
	costCalls: number;
	startedAt: number;
	endedAt: number | null;
};

export type RunWarning = {
	kind: RunWarningKind;
	message: string;
	stepId: string | null;
	nodeId: string | null;
	at: number;
};

export type RunResume = {
	at: number;
	by: ResumedBy;
	nodeId: string;
	reason: string | null;
	action: "resume" | ResumeAction;
};

export type RunDetail = RunSummary & {
	flow: Flow;
	flowUnread?: "older" | "newer" | "invalid";
	calledFlows: Record<string, Flow>;
	flowRevision: string | null;
	steps: StepSummary[];
	traversals: Record<string, number>;
	calledTraversals: ScopeTraversals[];
	takeOverCommand: string | null;
	resumes: RunResume[];
	resumeStepId: string | null;
	commands: PendingCommand[];
	handOffs: HandOff[];
	variables: VariableChange[];
	leases: RunLease[];
	services: RunService[];
};

export type RunService = {
	nodeId: string;
	scopeKey: string;
	state: "running" | "stopped";
	section: string | null;
	since: number;
	deviceId: string;
	command: string;
};

export type RunLease = {
	name: string;
	state: "held" | "waiting";
	nodeId: string;
	section: string | null;
	since: number;
	holder: { runId: string; title: string } | null;
};

export type ScopeTraversals = {
	scope: Scope;
	traversals: Record<string, number>;
};

export type HandOff = {
	at: number;
	stepId: string | null;
	from: RunDevice;
	to: RunDevice;
	commit: string;
};

export type OpenGate = {
	spaceId: string;
	runId: string;
	runTitle: string;
	flowName: string | null;
	projectId: string;
	projectName: string;
	stepId: string;
	nodeId: string;
	question: string;
	choices: GateChoice[];
	urgency: GateUrgency;
	brief: GateBrief;
	lockScreen: boolean;
	openedAt: number;
	deadline: GateDeadline | null;
	form: AskForm | null;
	walker: RunWalker;
	answerPending: boolean;
	answerDropped: string | null;
	branchesWork: boolean;
};

export type AnsweredGate = Pick<
	OpenGate,
	| "spaceId"
	| "runId"
	| "runTitle"
	| "flowName"
	| "projectId"
	| "projectName"
	| "stepId"
	| "nodeId"
	| "question"
	| "choices"
	| "urgency"
	| "brief"
	| "openedAt"
> & {
	closedAt: number;
	answeredBy: "person" | "deadline" | null;
	answer: string | null;
	note: string | null;
	run: { status: RunStatus; result: RunResult | null };
};

export type RunStreamItem =
	| { kind: "transcript"; entry: TranscriptEntry }
	| { kind: "status"; status: RunStatus }
	| { kind: "step"; step: StepSummary };

export type StepTranscript = {
	entries: TranscriptEntry[];
	holds: "whole" | "so-far" | "cut";
};
