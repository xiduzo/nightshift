import type {
	AgentEvent,
	AgentHarnessName,
	AgentSessionInput,
	DeciderName,
	DecisionInput,
	DecisionResult,
	StepReportSpec,
	ValueInput,
	ValueResult,
} from "@nightshift/agents/types";
import type {
	AnswerFile,
	JsonValue,
	ModelAddress,
	ModelPick,
	ProfileSettings,
} from "@nightshift/flows";
import type {
	CommandKnowledge,
	KnowledgeRequest,
	KnowledgeUseEvent,
	SessionKnowledge,
	SessionStep,
	StepRun,
} from "../contract";
import type { RestoredFrom } from "../git";
import type { WorktreeChanges } from "../log";
import type { WebRequestInput, WebRequestResult } from "./web-request";

export type Device = {
	id: string;
	name: string;
	state(): Promise<DeviceState>;
	capabilities(query?: CapabilityQuery): Promise<Capabilities>;
	session(
		input: SessionInput | OfferedSessionInput,
	): AsyncIterable<SessionEvent>;
	exec(input: ExecInput): AsyncIterable<ExecEvent>;
	callTool(input: ToolCallInput): Promise<ToolResult>;
	request(input: WebRequestInput): Promise<WebRequestResult>;
	readFile(input: ReadFileInput): Promise<ReadFileResult>;
	decide(input: DecisionInput): Promise<DecisionResult>;
	decide(input: ValueInput): Promise<ValueResult>;
	worktree(run: RunRef): Promise<Worktree>;
	restoreWorktree(input: {
		run: RunRef;
		cwd: string;
	}): Promise<RestoredWorktree | null>;
	runFolder?(run: RunRef): Promise<RunFolder>;
	handOff(input: {
		cwd: string;
		runBranch: string;
	}): Promise<{ commit: string; branch: string }>;
	receiveHandOff(input: {
		run: RunRef;
		branch: string;
		commit: string;
	}): Promise<Worktree>;
	itemBranch(input: {
		cwd: string;
		name: string;
		base: string | null;
		fallback: string;
	}): Promise<{ branch: string; base: string }>;
	snapshotWorktree?(input: {
		cwd: string;
		refresh?: boolean;
		signal?: AbortSignal;
	}): Promise<{ tree: string }>;
	worktreeChanges?(input: {
		cwd: string;
		from: string;
		refresh?: boolean;
		signal?: AbortSignal;
	}): Promise<WorktreeChanges>;
};

export type DeviceState = { online: boolean };

export type CapabilityQuery = {
	programs?: readonly string[];
	profiles?: readonly string[];
	addresses?: readonly AddressCheck[];
};

export type Capabilities = {
	elsewhere: string | null;
	harnesses: AgentHarnessName[];
	connections: string[];
	clis: string[];
	programs: Record<string, string | null>;
	profiles: Record<string, ProfileSettings>;
	decider: DeciderFacts | null;
	addresses?: Record<string, string | null>;
	flowVersion: number;
	testRuns: true;
};

export type AddressCheck = { decider: DeciderName; address: ModelAddress };

export function addressKey(check: AddressCheck): string {
	const { baseUrl, apiKey, headers } = check.address;
	return JSON.stringify([
		check.decider,
		baseUrl,
		apiKey ?? null,
		Object.entries(headers ?? {}).sort(([a], [b]) => a.localeCompare(b)),
	]);
}

export type DeciderFacts = {
	values: boolean;
	defaultModels: Record<DeciderName, { decision: string; value: string }>;
	builtin?: { decider?: ModelPick; briefWriter?: ModelPick };
};

export type SessionInput = Omit<
	AgentSessionInput,
	| "mcpServers"
	| "clis"
	| "prompt"
	| "saveArtifact"
	| "toolsPath"
	| "env"
	| "scrubEnv"
	| "harnessConfig"
	| "tools"
	| "toolsInstruction"
	| "addDirs"
	| "instructions"
	| "readOnly"
	| "stepReport"
> &
	KnowledgeRequest & {
		harness: AgentHarnessName;
		stepReport?: boolean | StepReportSpec;
		prompt: string;
		clis?: string[];
		connections?: string[];
		artifacts?: { runId: string; stepId: string };
		files?: AnswerFile[];
		underOffer?: true;
		run?: StepRun;
	};

export type OfferedSessionInput = Omit<
	SessionInput,
	"harness" | "model" | "permissionMode" | "effort" | "clis" | "connections"
> & {
	offered: {
		profile: string;
		permissionMode?: SessionInput["permissionMode"];
	};
};

export type SessionEvent =
	| AgentEvent
	| KnowledgeUseEvent
	| { type: "ready"; harness?: AgentHarnessName }
	| { type: "refused"; message: string };

export type ExecInput = {
	command: string;
	cwd: string;
	env?: Record<string, string>;
	secrets?: string[];
	outputFile?: boolean;
	knowledge?: { projectId: string };
	artifacts?: { runId: string; stepId: string };
	pid?: boolean;
	run?: StepRun;
	signal: AbortSignal;
};

export type ExecEvent =
	| { type: "started"; pid: number }
	| { type: "output"; stream: "stdout" | "stderr"; text: string }
	| {
			type: "exit";
			exitCode: number | null;
			spawnError: string | null;
			output?: string;
	  }
	| { type: "refused"; message: string };

export type ToolCallInput = {
	connection: string;
	tool: string;
	arguments: Record<string, JsonValue>;
	run?: StepRun;
	signal: AbortSignal;
};

export type ToolResult =
	| { kind: "refused"; message: string }
	| {
			kind: "called";
			arguments: Record<string, JsonValue>;
			text: string;
			structuredContent: Record<string, unknown> | null;
			isError: boolean;
	  }
	| {
			kind: "failed";
			message: string;
			arguments: Record<string, JsonValue> | null;
			asked?: Record<string, JsonValue>;
	  };

export type ReadFileInput = {
	cwd: string;
	path: string;
	maxBytes: number;
	signal?: AbortSignal;
};

export type ReadFileResult =
	| { kind: "text"; text: string; cut: boolean }
	| { kind: "missing" }
	| { kind: "not-text" }
	| { kind: "outside" };

export type RunRef = {
	id: string;
	projectId: string;
	baseRef?: string;
	author?: GitAuthor;
};

export type GitAuthor = { name: string; email: string };

export type Worktree = {
	worktreePath: string;
	branch: string;
	baseRef: string;
	warning?: string;
};

export type RestoredWorktree = Pick<
	Worktree,
	"worktreePath" | "branch" | "baseRef"
> & {
	from: RestoredFrom;
};

export type RunFolder = Pick<
	Worktree,
	"worktreePath" | "branch" | "baseRef"
> & {
	made: boolean;
};

export type StepKnowledge = {
	forCommand(
		projectId: string,
		step?: { secret?: (name: string) => Promise<string | undefined> },
	): Promise<CommandKnowledge>;
	forSession(
		request: KnowledgeRequest,
		step?: SessionStep,
	): Promise<SessionKnowledge>;
};
