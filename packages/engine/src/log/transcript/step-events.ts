import type { AgentEvent } from "@nightshift/agents/types";
import type { ItemState, JsonValue } from "@nightshift/flows";
import type { RunResult } from "../../run-status";
import type { GateChoice, GateDeadline } from "../events";

export type DecisionEvent =
	| { type: "decision-start"; prompt: string; labels: string[]; model: string }
	| { type: "decision"; label: string; notes: string };

export type RuleEvent = {
	type: "rule";
	matched: string | null;
	evaluated: { option: string; result: JsonValue | null }[];
};

export type GateEvent =
	| {
			type: "gate-open";
			question: string;
			choices: GateChoice[];
			deadline?: GateDeadline;
	  }
	| {
			type: "gate-resolved";
			choice: string;
			note: string;
			byDeadline?: true;
	  };

export type EndEvent = {
	type: "end";
	status: RunResult;
	message: string | null;
	report?: { cut: boolean };
};

export type LeaseEvent = {
	type: "lease";
	name: string;
	held: boolean;
	holder?: string;
	holderTitle?: string;
};

export type ServiceEvent = {
	type: "service";
	state: "starting" | "ready" | "failed";
	command?: string;
	reason?: string;
};

export type SinceLastRunEvent = {
	type: "since-last-run";
	firstRun: boolean;
	remembers: boolean;
	new: number;
	changed: number;
	same: number;
};

export type ForEachEvent =
	| { type: "items-read"; count: number; open: number }
	| {
			type: "item-start";
			itemId: string;
			title: string;
			branch: string | null;
			baseBranch: string | null;
	  }
	| {
			type: "item-end";
			itemId: string;
			state: ItemState;
			reason: string | null;
	  };

export type WaitEvent =
	| {
			type: "wait";
			reason:
				| "usage-limit"
				| "network"
				| "duration"
				| "time"
				| "command"
				| "signal"
				| "any"
				| "url"
				| "device-offline"
				| "lease";
			until: number | null;
			message: string;
			signal?: string;
	  }
	| { type: "wake"; signal?: string };

export type CommandEvent =
	| { type: "command-start"; command: string }
	| { type: "command-output"; stream: "stdout" | "stderr"; text: string }
	| { type: "command-exit"; exitCode: number | null };

export type ValueEvent =
	| {
			type: "value-start";
			by: "rule" | "model";
			source: string;
			model: string | null;
	  }
	| { type: "value"; data: JsonValue | null; problem: string | null };

export type ConvertEvent = {
	type: "convert";
	from: string;
	to: string;
	bytes: number;
	problem: string | null;
};

export type ToolEvent =
	| {
			type: "tool-call";
			connection: string;
			tool: string;
			arguments: Record<string, JsonValue>;
			argumentsUnknown?: true;
	  }
	| {
			type: "tool-called";
			isError: boolean;
			text: string;
			data: JsonValue | null;
	  };

export type WebRequestEvent =
	| { type: "web-request"; method: string; url: string }
	| {
			type: "web-response";
			status: number | null;
			text: string;
			bytes: number | null;
	  };

export type WorktreeFileChange = {
	path: string;
	oldPath?: string;
	status: "added" | "modified" | "deleted" | "renamed";
	added: number;
	removed: number;
	binary?: true;
	patch?: string;
	truncated?: true;
};

export type WorktreeChanges = {
	tree: string;
	files: WorktreeFileChange[];
	omitted?: number;
};

export type WorktreeEvent =
	| { type: "worktree-snapshot"; tree: string }
	| {
			type: "worktree-changes";
			from: string;
			to: string;
			files: WorktreeFileChange[];
			omitted?: number;
			overlapped?: true;
	  };

export type StepEvent =
	| AgentEvent
	| CommandEvent
	| DecisionEvent
	| RuleEvent
	| GateEvent
	| ForEachEvent
	| WaitEvent
	| ValueEvent
	| ConvertEvent
	| ToolEvent
	| EndEvent
	| LeaseEvent
	| ServiceEvent
	| SinceLastRunEvent
	| WebRequestEvent
	| WorktreeEvent;

export type TranscriptEntry = {
	seq: number;
	stepId: string;
	sessionId: string | null;
	at: number;
	event: StepEvent;
};
