import type {
	AgentHarnessName,
	CustomHarnessName,
	DeciderName,
	HarnessName,
	ModelAddress,
} from "@nightshift/flows";

import type { AnyTool } from "@tanstack/ai";

export type { AgentHarnessName, CustomHarnessName, DeciderName, HarnessName };

export type BridgedTool = AnyTool;

export type McpServerConfig =
	| { command: string; args: string[]; env: Record<string, string> }
	| { url: string; headers: Record<string, string> };

export type PermissionMode =
	| "default"
	| "acceptEdits"
	| "auto"
	| "bypassPermissions"
	| "plan";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export type AgentSessionInput = {
	cwd: string;
	prompt: string;
	model: string;
	permissionMode: PermissionMode;
	effort?: Effort;
	resumeSessionId?: string;
	stepReport?: boolean | SessionReportSpec;
	clis?: string[];
	mcpServers?: Record<string, McpServerConfig>;
	toolsPath?: string;
	addDirs?: string[];
	instructions?: string;
	env?: Record<string, string>;
	scrubEnv?: string[];
	harnessConfig?: Record<string, string>;
	saveArtifact?: (file: { path: string; title?: string }) => Promise<string>;
	tools?: readonly BridgedTool[];
	toolsInstruction?: string;
	readOnly?: boolean;
	maxTurns?: number;
	maxBudgetUsd?: number;
	signal: AbortSignal;
};

export type SessionContribution = Pick<
	AgentSessionInput,
	"env" | "addDirs" | "instructions" | "tools" | "toolsInstruction"
> & {
	afterPrompt?: string;
	report?: Pick<SessionReportSpec, "learnings" | "notes">;
};

export type CostSource = "reported" | "estimated";

export type AgentUsage = {
	inputTokens: number;
	outputTokens: number;
	cacheReadTokens?: number;
	cacheWriteTokens?: number;
	cacheWrite1hTokens?: number;
	costUsd?: number;
};

export type StepReportOutcome = string;

export type StepReportSpec = {
	outcomes?: { name: string; description?: string }[];
	output?: Record<string, unknown>;
	outcome?: boolean;
	learnings?: boolean;
	ask?: { outcome: string; choices: string[] };
};

export type SessionReportSpec = StepReportSpec & {
	notes?: string[];
};

export type AgentAskBrief = {
	urgency?: string;
	situation?: string;
	background?: string[];
	recommend?: { choice: string; reason?: string };
	impacts?: Record<string, string>;
};

export type AgentErrorKind = "aborted" | "usage-limit" | "network" | "harness";

export type SessionLimit = "turns" | "budget";

export type SubagentPart = { parentToolCallId?: string };

export type AgentEvent =
	| { type: "session"; sessionId: string; model?: string }
	| ({ type: "text"; messageId: string; delta: string } & SubagentPart)
	| ({ type: "thinking"; messageId: string; delta: string } & SubagentPart)
	| ({ type: "tool-start"; toolCallId: string; name: string } & SubagentPart)
	| ({
			type: "tool-end";
			toolCallId: string;
			name: string;
			input: unknown;
	  } & SubagentPart)
	| ({
			type: "tool-result";
			toolCallId: string;
			content: string;
			isError?: true;
	  } & SubagentPart)
	| {
			type: "report";
			outcome: StepReportOutcome;
			summary: string;
			data?: unknown;
			learnings?: string[];
			helped?: string[];
			wrong?: string[];
			ask?: AgentAskBrief;
	  }
	| { type: "usage"; usage: AgentUsage }
	| {
			type: "finished";
			usage?: AgentUsage;
			limit?: SessionLimit;
	  }
	| {
			type: "error";
			kind: AgentErrorKind;
			message: string;
			resetAt?: number;
	  };

export interface AgentHarness {
	readonly name: AgentHarnessName;
	readonly label: string;
	run(input: AgentSessionInput): AsyncIterable<AgentEvent>;
	takeOverCommand(sessionId: string): string | null;
	secretValues?(): Promise<readonly string[]>;
}

export type DecisionInput = {
	decider: DeciderName;
	prompt: string;
	labels: { name: string; description?: string }[];
	model?: string;
	address?: ModelAddress;
	run?: DeciderRun;
	signal: AbortSignal;
};

export type DeciderRun = { spaceId: string; projectId: string; runId: string };

export type DecisionResult =
	| {
			kind: "decided";
			label: string;
			notes: string;
			probability?: number;
			costUsd: number | null;
			costSource?: CostSource | null;
	  }
	| {
			kind: "error";
			errorKind: AgentErrorKind;
			message: string;
			costUsd: number | null;
	  };

export type ValueInput = {
	decider: DeciderName;
	prompt: string;
	output: Record<string, unknown>;
	model?: string;
	address?: ModelAddress;
	run?: DeciderRun;
	signal: AbortSignal;
};

export type ValueResult =
	| {
			kind: "made";
			data: unknown;
			costUsd: number | null;
			costSource?: CostSource | null;
	  }
	| {
			kind: "error";
			errorKind: AgentErrorKind;
			message: string;
			costUsd: number | null;
	  };

export interface Decider {
	defaultModel(decider: DeciderName, makes: "decision" | "value"): string;
	decide(input: DecisionInput): Promise<DecisionResult>;
	value?(input: ValueInput): Promise<ValueResult>;
	checkAddress?(input: {
		decider: DeciderName;
		address: ModelAddress;
	}): Promise<string | null>;
}
