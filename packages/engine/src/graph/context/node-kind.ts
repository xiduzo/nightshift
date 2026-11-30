import type { Command, LangGraphRunnableConfig } from "@langchain/langgraph";
import type { FlowNode, Outcome, ResolvedPolicy } from "@nightshift/flows";
import type { Capabilities } from "../../device";
import type { DerivedStep, StepOutputs } from "../../log";
import type { RunResult } from "../../run-status";
import type { RunStateValues } from "../state";
import type { StepContext } from "./context";

export type NodeAction = (
	state: RunStateValues,
	config: LangGraphRunnableConfig,
) => Promise<Command>;

export type NodeFactory<N extends FlowNode = FlowNode> = (
	node: N,
	ctx: StepContext,
) => NodeAction;

export type Aux<N extends FlowNode = FlowNode> =
	| { kind: "wait" }
	| { kind: "ask"; make: NodeFactory<N> };

export type TimeBudget = {
	timeoutMinutes: number | undefined;
	idleMinutes: number | undefined;
};

export type Requirement<N extends FlowNode = FlowNode> = (
	nodes: readonly N[],
	has: Capabilities,
) => string | null;

export function onDevice(has: Pick<Capabilities, "elsewhere">): string {
	return has.elsewhere === null ? "" : ` on ${has.elsewhere}`;
}

export type NodeKind<N extends FlowNode = FlowNode> = {
	type: N["type"];
	make: NodeFactory<N>;
	resumeRules(node: N): ResumeRules;
	aux(node: N): readonly Aux<N>[];
	endSentence(node: N, outcome: Outcome, outputs: StepOutputs): string | null;
	endResult(node: N, outcome: Outcome): RunResult | null;
	endReport(node: N, outputs: StepOutputs): string | null;
	logsCommandOutput(node: N): boolean;
	timeBudget(node: N, policy: Pick<ResolvedPolicy, "idleMinutes">): TimeBudget;
	cutShortOutputs(
		open: DerivedStep,
		node: N | undefined,
		outcome: CutShortOutcome,
	): StepOutputs;
	connections(node: N): readonly string[];
	programs(node: N): readonly string[];
	requirements: readonly Requirement<N>[];
	works(node: N): "worktree" | "device" | null;
	followsWork(node: N): boolean;
};

export type CutShortOutcome = "stopped" | "error" | "interrupted";

export function endedAtReason(node: FlowNode, outcome: Outcome): string {
	return `Ended at node "${node.id}" with "${outcome}".`;
}

export const PLAIN_KIND = {
	aux: () => [],
	endSentence: (node, outcome) =>
		outcome === "pass" ? null : endedAtReason(node, outcome),
	endResult: () => null,
	endReport: () => null,
	logsCommandOutput: () => false,
	timeBudget: (node) => ({
		timeoutMinutes: node.timeoutMinutes,
		idleMinutes: undefined,
	}),
	cutShortOutputs: (open, _node, outcome) => ({ ...open.outputs, outcome }),
	connections: () => [],
	programs: () => [],
	requirements: [],
	works: () => null,
	followsWork: () => false,
} satisfies Omit<NodeKind, "type" | "make" | "resumeRules">;

export type ResumeRules = {
	parked: "new" | "with-session" | "cut-short";
	crashed: "new" | "take-up" | "with-session" | "asked-gate";
	loop?: boolean;
};
