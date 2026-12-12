import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import { harnessLabel } from "@nightshift/agents/harness-facts";
import type { AgentErrorKind } from "@nightshift/agents/types";
import type {
	Flow,
	FlowNode,
	JsonValue,
	ResolvedPolicy,
	TemplateContext,
	VariableType,
} from "@nightshift/flows";
import { Refusal, wordsFor } from "@nightshift/refusal";
import type { ArtifactStore } from "../../artifacts";
import type { LeaseAnswer, WalkSettings } from "../../contract";
import type { Device, GitAuthor } from "../../device";
import type {
	PolicyWaitReason,
	RunBus,
	RunLog,
	RunRow,
	Scope,
	ServiceHold,
	ServiceSpec,
} from "../../log";
import type { MemoryAt, Remembered } from "../../memory";
import type { UsageNotes } from "../../usage";
import type { KeptFlow } from "../../variables";
import type { Races } from "../branches";
import type { Recorders } from "../recorders";
import type { RunEvent, RunStateValues } from "../state";
import type { NodeKind } from "./node-kind";

export { harnessLabel };

export const isWaitKind = (
	kind: AgentErrorKind | null | undefined,
): kind is PolicyWaitReason => kind === "usage-limit" || kind === "network";

export const DEFAULT_RESUME_PROMPT = "Continue where you left off.";
export const STOP_TIME_REASON = "Reached the stop time";
export const STOP_AFTER_STEP_REASON =
	"Stopped after the running step, as asked.";
export const STOP_GRACE_MS = 5_000;

export type StepShared = {
	log: RunLog;
	bus: RunBus;
	recorders: Recorders;
	placement: StepPlacement;
	now(): number;
	minuteMs: number;
	settings(): WalkSettings;
	usage?: UsageNotes;
	kindOf(node: FlowNode): NodeKind;
	leases: LeaseTaker;
	services: ServiceRunner;
	artifacts: Pick<ArtifactStore, "answerFiles" | "save">;
	keptValues(flow: KeptFlow): Promise<Record<string, JsonValue>>;
	remembered(at: MemoryAt): Promise<Map<string, Remembered>>;
	keepShapes?(
		flow: KeptFlow,
		node: Pick<FlowNode, "id" | "type">,
		shapes: Record<string, Record<string, unknown>>,
	): Promise<void>;
	keepOutputTypes?(flow: KeptFlow, types: readonly OutputType[]): Promise<void>;
	gitAuthor(personId: string): Promise<GitAuthor | null>;
	runOfCopy(projectId: string, shortId: string): Promise<CopyRun | null>;
};

export type CopyRun = {
	id: string;
	title: string;
	flowName: string | null;
	startedAt: number;
};

export type OutputType = {
	name: string;
	value: string;
	type: VariableType;
	schema?: Record<string, unknown>;
};

export type StepContext = StepShared & {
	run: RunRow;
	flow: Flow;
	flowName: string;
	flows: Record<string, Flow>;
	callPath: readonly string[];
	policy(): ResolvedPolicy;
	signal(): AbortSignal;
	drive(): AbortSignal;
	races: Races;
	deviceLooks: Map<string, () => Promise<boolean>>;
};

export type StepPlacement = {
	deviceFor(node: FlowNode, run: RunRow, movedTo?: string | null): Device;
	deviceById(id: string, run: RunRow): Device;
	backupFor(input: StepBackup): Promise<Device | null>;
	moveStep(input: StepMove): Promise<Device | null>;
};

export type StepBackup = {
	log: Pick<RunLog, "state">;
	node: FlowNode;
	run: RunRow;
	hasSession: boolean;
	inWorktree: boolean;
};

export type StepMove = StepBackup & {
	log: Pick<RunLog, "append" | "state">;
	stepId: string;
	from: Device;
};

export type LeaseTaker = {
	take(
		run: Pick<RunRow, "id" | "spaceId" | "title">,
		input: { name: string; ttlMinutes?: number },
	): Promise<LeaseAnswer>;
	release(runId: string, names: readonly string[]): Promise<void>;
};

export type ServiceRunner = {
	bringUp(input: ServiceBringUp): Promise<ServiceBroughtUp>;
	stop(runId: string, services: readonly StopService[]): Promise<void>;
	tail(logPath: string): string;
};

export type ServiceBringUp = {
	runId: string;
	nodeId: string;
	scope: Scope | null;
	device: Device;
	here: boolean;
	cwd: string;
	spec: ServiceSpec;
	logPath: string;
	signal: AbortSignal;
	onStarted(started: {
		pid: number | null;
		startedAt: string | null;
	}): Promise<void>;
};

export type ServiceBroughtUp =
	| { kind: "ready"; data?: JsonValue; logTail: string }
	| { kind: "failed"; reason: string; logTail: string }
	| { kind: "aborted"; logTail: string };

export type StopService = { service: ServiceHold; device: Device | null };

export function stepFailure(error: unknown, where: string): string {
	if (!(error instanceof Refusal)) {
		console.error(`[engine] ${where} failed:`, error);
	}
	return wordsFor(error);
}

export function keptFlowOf(
	ctx: Pick<StepContext, "run" | "flowName">,
	scope: Scope | null,
): KeptFlow | null {
	const flowName = scope === null ? ctx.run.flowName : ctx.flowName;
	if (flowName === null) return null;
	return { spaceId: ctx.run.spaceId, projectId: ctx.run.projectId, flowName };
}

export function templateContext(
	ctx: StepContext,
	state: RunStateValues,
	config: LangGraphRunnableConfig,
): TemplateContext {
	const fields = (config.configurable?.run as
		| { branch: string; base_branch: string; index: string; due_at?: string }
		| undefined) ?? { branch: ctx.run.branch, base_branch: "", index: "" };
	return {
		nodes: state.nodes,
		inputs: state.inputs,
		vars: state.vars,
		run: {
			...fields,
			worktree: ctx.run.worktreePath,
			base_ref: ctx.run.baseRef,
			flow: ctx.flowName,
			due_at: fields.due_at ?? state.dueAt,
		},
	};
}

export function emit(config: LangGraphRunnableConfig, event: RunEvent): void {
	config.writer?.(event);
}

export function stopAtOf(
	state: RunStateValues,
	config: LangGraphRunnableConfig,
): number | null {
	if (state.wrappingUp) return null;
	const own = config.configurable?.stopAt as number | null | undefined;
	return own === undefined ? state.stopAt : own;
}

export function pastStopTime(
	ctx: StepContext,
	state: RunStateValues,
	config: LangGraphRunnableConfig,
): boolean {
	const stopAt = stopAtOf(state, config);
	return stopAt !== null && ctx.now() >= stopAt;
}
