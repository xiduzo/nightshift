import {
	calledFlowNames,
	type Flow,
	type FlowSources,
	isKitName,
	isLearningScope,
	kitFlow,
	type LearningScope,
	PROJECT_SCOPE,
	parsedFlows,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import type { LearningRun } from "./signals";

/**
 * The scope of a learning (ADR 47), as the learnings decide it: whether a
 * scope names a flow and a node that the project has, the scope of a note
 * the Learner proposes, and how a note says its scope to the Learner. The
 * names and the folders are in `flows` (`learning-scope.ts`).
 */

/** A flow by name, as a Call node finds it: a kit of this Night Shift, else a flow of the project. */
function flowNamed(
	flows: Record<string, Flow | null>,
	name: string,
): Flow | null {
	if (isKitName(name)) return kitFlow(name) ?? null;
	return Object.hasOwn(flows, name) ? (flows[name] ?? null) : null;
}

/** Whether `path` (node ids) leads from `flow` through Subflow nodes to a node. */
function hasNode(
	flows: Record<string, Flow | null>,
	flow: Flow,
	path: readonly string[],
): boolean {
	const [id, ...rest] = path;
	const node = flow.nodes.find((each) => each.id === id);
	if (!node) return false;
	if (rest.length === 0) return true;
	if (node.type !== "call") return false;
	return calledFlowNames(node).some((name) => {
		const called = flowNamed(flows, name);
		return called !== null && hasNode(flows, called, rest);
	});
}

/**
 * Whether the project has what a scope names: the flow, and for a node the
 * path from that flow through its Subflow nodes to the node. The project
 * itself always is.
 */
export function scopeExists(
	scope: LearningScope,
	sources: FlowSources,
): boolean {
	if (scope.kind === "project") return true;
	if (!isLearningScope(scope) || !Object.hasOwn(sources, scope.flow)) {
		return false;
	}
	if (scope.kind === "flow") return true;
	const flows = parsedFlows(sources);
	const flow = flows[scope.flow];
	return flow != null && hasNode(flows, flow, scope.node.split("/"));
}

/** The scope names a flow or a node the project does not have. */
export const scopeUnknown = (scope: LearningScope) =>
	new Refusal(
		"invalid",
		scope.kind === "node"
			? `The flow "${scope.flow}" has no node "${scope.node}". Choose a node of the flow, the flow or the project.`
			: scope.kind === "flow"
				? `This project has no flow "${scope.flow}". Choose a flow of the project, or the project.`
				: "Choose the project, a flow or a node.",
	);

/** A note as the Learner gives it: its text, and how far it holds. */
export type LearnedNote = {
	text: string;
	/** `node`: one node of the run's flow, named in `node`. Absent: the flow of the run. */
	scope?: "project" | "flow" | "node";
	/** The id of that node, as the evidence names it. */
	node?: string;
};

/**
 * The scope of a note the Learner proposes for a run: the project, the
 * flow the run started from (also when it says nothing), or one node of
 * that flow. A node is found among the run's steps, so its path leads
 * through the Subflow nodes it ran in. A node the run has no step of gives
 * the flow. A quick run has no flow: its notes are of the project.
 */
export function learnedScope(
	run: Pick<LearningRun, "flowName" | "steps">,
	learned: Pick<LearnedNote, "scope" | "node">,
): LearningScope {
	const { flowName: flow, steps } = run;
	if (flow === null || learned.scope === "project") return PROJECT_SCOPE;
	const ofFlow: LearningScope = { kind: "flow", flow };
	if (!isLearningScope(ofFlow)) return PROJECT_SCOPE;
	if (learned.scope !== "node" || learned.node === undefined) return ofFlow;
	const step = steps.find((each) => each.nodeId === learned.node);
	if (!step) return ofFlow;
	const path = [step.nodeId];
	let parent = step.scope?.parentStepId;
	while (parent !== undefined) {
		const above = steps.find((each) => each.id === parent);
		if (!above || path.length > steps.length) return ofFlow;
		path.unshift(above.nodeId);
		parent = above.scope?.parentStepId;
	}
	const ofNode: LearningScope = { kind: "node", flow, node: path.join("/") };
	return isLearningScope(ofNode) ? ofNode : ofFlow;
}

/** A note with its scope in front, as the Learner reads the notes the project has. */
export function knownLine(text: string, scope: LearningScope): string {
	switch (scope.kind) {
		case "project":
			return text;
		case "flow":
			return `[flow ${scope.flow}] ${text}`;
		case "node":
			return `[node ${scope.node} of flow ${scope.flow}] ${text}`;
	}
}
