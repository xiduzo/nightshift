import {
	calledFlowNames,
	type Flow,
	type FlowSources,
	isKitName,
	isLearningScope,
	kitFlow,
	type LearningScope,
	parsedFlows,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";

/**
 * Whether a project has what the scope of a kept note names (ADR 47): the
 * flow, and for a node the path from that flow through its Subflow nodes.
 * Keep, Tell and a move refuse a scope the project does not have. A kept
 * note whose scope the project no longer has is stranded (ADR 48).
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
