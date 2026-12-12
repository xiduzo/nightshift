import type { ApiInputs, ApiOutputs } from "../api";

export type RunSummary = ApiOutputs["runs"]["list"][number];
export type RunDetail = ApiOutputs["runs"]["get"];
export type StepSummary = RunDetail["steps"][number];
export type Artifact = ApiOutputs["runs"]["artifacts"][number];
export type RunFiles = ApiOutputs["runs"]["files"];
export type SessionSummary = StepSummary["sessions"][number];
export type ItemSummary = StepSummary["items"][number];
export type ItemState = ItemSummary["state"];
export type RunStatus = RunSummary["status"];
export type RunResult = NonNullable<RunSummary["result"]>;
export type StepOutcome = NonNullable<StepSummary["outcome"]>;
export type StartRunInput = ApiInputs["runs"]["start"];
export type RunTrigger = RunSummary["trigger"];
export type RunDevice = ApiOutputs["runs"]["devices"][number];
export type HeldStart = ApiOutputs["runs"]["held"][number];
export type HoldPreview = ApiOutputs["runs"]["previewHold"];
export type HoldPreviewInput = ApiInputs["runs"]["previewHold"];
export type RunAgainPreview = ApiOutputs["runs"]["againPreview"];

export type RunStreamItem =
	ApiOutputs["runs"]["watch"] extends AsyncIterable<infer Item> ? Item : never;
export type TranscriptEntry = Extract<
	RunStreamItem,
	{ kind: "transcript" }
>["entry"];
export type StepEvent = TranscriptEntry["event"];
export type CommandEvent = Extract<
	StepEvent,
	{ type: "command-start" | "command-output" | "command-exit" }
>;
export type DecisionEvent = Extract<
	StepEvent,
	{ type: "decision-start" | "decision" }
>;
export type GateEvent = Extract<
	StepEvent,
	{ type: "gate-open" | "gate-resolved" }
>;
export type ItemEvent = Extract<
	StepEvent,
	{ type: "items-read" | "item-start" | "item-end" }
>;
export type WaitEvent = Extract<StepEvent, { type: "wait" | "wake" }>;
export type ValueEvent = Extract<StepEvent, { type: "value-start" | "value" }>;
export type EndEvent = Extract<StepEvent, { type: "end" }>;
export type ToolNodeEvent = Extract<
	StepEvent,
	{ type: "tool-call" | "tool-called" }
>;
export type WorktreeEvent = Extract<
	StepEvent,
	{ type: "worktree-snapshot" | "worktree-changes" }
>;
export type WorktreeChangesEvent = Extract<
	StepEvent,
	{ type: "worktree-changes" }
>;
export type AgentEvent = Exclude<
	StepEvent,
	| CommandEvent
	| DecisionEvent
	| GateEvent
	| ItemEvent
	| WaitEvent
	| ValueEvent
	| ToolNodeEvent
	| EndEvent
	| WorktreeEvent
>;
export type AgentUsage = NonNullable<
	Extract<AgentEvent, { type: "finished" }>["usage"]
>;
export type AgentErrorKind = Extract<AgentEvent, { type: "error" }>["kind"];
