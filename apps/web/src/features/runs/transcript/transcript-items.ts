import type { JsonValue, OutcomeColor } from "@nightshift/flows";
import type {
	AgentErrorKind,
	AgentUsage,
	GateChoice,
	ItemState,
	WaitEvent,
} from "@/shared/api";

type ItemBase = {
	key: string;
	sessionId: string | null;
	at: number;
};

export type SessionItem = ItemBase & {
	kind: "session";
	sessionId: string;
	model?: string;
	harnessSessionId?: string;
};

export type MessageItem = ItemBase & { kind: "message"; text: string };

export type ThinkingItem = ItemBase & {
	kind: "thinking";
	text: string;
	startedAt: number;
	endedAt: number;
	done: boolean;
};

export type SubagentStep = ToolItem | MessageItem | ThinkingItem;

export type ToolItem = ItemBase & {
	kind: "tool";
	toolCallId: string;
	name: string;
	input?: unknown;
	hasInput: boolean;
	result?: string;
	endedAt?: number;
	steps?: SubagentStep[];
	lastAt?: number;
	connection?: string;
	failed?: boolean;
};

export type ReportItem = ItemBase & {
	kind: "report";
	outcome: string;
	summary: string;
	data?: unknown;
	learnings?: string[];
};

export type FinishedItem = ItemBase & { kind: "finished"; usage?: AgentUsage };

export type ErrorItem = ItemBase & {
	kind: "error";
	errorKind: AgentErrorKind;
	message: string;
	resetAt?: number;
};

export type CommandItem = ItemBase & { kind: "command"; command: string };

export type LogChunk = { stream: "stdout" | "stderr"; text: string };

export type LogItem = ItemBase & { kind: "log"; chunks: LogChunk[] };

export type ExitItem = ItemBase & { kind: "exit"; exitCode: number | null };

export type DecisionAskItem = ItemBase & {
	kind: "decision-ask";
	prompt: string;
	labels: string[];
	model: string;
};

export type DecisionItem = ItemBase & {
	kind: "decision";
	label: string;
	notes: string;
};

export type RuleItem = ItemBase & {
	kind: "rule";
	matched: string | null;
	evaluated: { option: string; result: JsonValue | null }[];
};

export type GateOpenItem = ItemBase & {
	kind: "gate-open";
	question: string;
	choices: GateChoice[];
	deadline?: { at: number; choose: string };
};

export type GateResolvedItem = ItemBase & {
	kind: "gate-resolved";
	choice: string;
	color?: OutcomeColor;
	note: string;
	byDeadline?: true;
};

export type EndItem = ItemBase & {
	kind: "end";
	status: "done" | "nothing-to-do" | "failed";
	message: string | null;
};

export type LeaseItem = ItemBase & {
	kind: "lease";
	name: string;
	held: boolean;
	holderTitle: string | null;
};

export type ConvertItem = ItemBase & {
	kind: "convert";
	from: string;
	to: string;
	bytes: number;
	problem: string | null;
};

export type ServiceItem = ItemBase & {
	kind: "service";
	state: "starting" | "ready" | "failed";
	command: string | null;
	reason: string | null;
};

export type SinceLastRunItem = ItemBase & {
	kind: "since-last-run";
	new: number;
	changed: number;
	same: number;
	firstRun: boolean;
	remembers: boolean;
};

export type WebRequestItem = ItemBase & {
	kind: "web-request";
	method: string;
	url: string;
	status?: number | null;
	text?: string;
	bytes?: number | null;
};

export type ItemsReadItem = ItemBase & {
	kind: "items-read";
	count: number;
	open: number;
};

export type ItemStartItem = ItemBase & {
	kind: "item-start";
	itemId: string;
	title: string;
	branch: string | null;
	baseBranch: string | null;
};

export type ItemEndItem = ItemBase & {
	kind: "item-end";
	itemId: string;
	state: ItemState;
	reason: string | null;
};

export type WaitReason = Extract<WaitEvent, { type: "wait" }>["reason"];

export type WaitItem = ItemBase & {
	kind: "wait";
	reason: WaitReason;
	until: number | null;
	message: string;
	signal?: string;
};

export type WakeItem = ItemBase & { kind: "wake"; signal?: string };

export type ValueAskItem = ItemBase & {
	kind: "value-ask";
	by: "rule" | "model";
	source: string;
	model: string | null;
};

export type ValueItem = ItemBase & {
	kind: "value";
	data: JsonValue | null;
	problem: string | null;
};

export type TranscriptItem =
	| SessionItem
	| ItemsReadItem
	| ItemStartItem
	| ItemEndItem
	| WaitItem
	| WakeItem
	| DecisionAskItem
	| DecisionItem
	| RuleItem
	| GateOpenItem
	| GateResolvedItem
	| MessageItem
	| ThinkingItem
	| ToolItem
	| ReportItem
	| FinishedItem
	| ErrorItem
	| CommandItem
	| ValueAskItem
	| ValueItem
	| LogItem
	| ExitItem
	| EndItem
	| LeaseItem
	| ServiceItem
	| SinceLastRunItem
	| ConvertItem
	| WebRequestItem;
