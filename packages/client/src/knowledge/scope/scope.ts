import {
	calledFlow,
	calledFlowNames,
	type Flow,
	type LearningScope,
	type ProjectFlowMap,
} from "@nightshift/flows";

/**
 * Where a note applies, in words for a person: the whole project, one flow,
 * or one step of a flow. The flows of the project give the names: a step is
 * named by the labels of its nodes, never by their ids when a label is there.
 */

/** One step of a flow that a note can apply to: its path from the flow, and its name. */
export type ScopeStep = { node: string; label: string };

/** One flow of the project, with the steps of it that get notes. */
export type ScopePlace = { flow: string; steps: ScopeStep[] };

/** How deep the steps of a flow are listed through its Subflow nodes. */
const MAX_DEPTH = 4;

/** Between the names of the nodes on the way to a step. */
const WAY = " › ";

const nameOf = (node: { id: string; label?: string | undefined }) =>
	node.label?.trim() || node.id;

/** The Agent steps of a flow, also those in the flows it runs, each with its path. */
function agentSteps(
	flows: ProjectFlowMap,
	flow: Flow,
	path: readonly string[],
	names: readonly string[],
	chain: readonly Flow[],
): ScopeStep[] {
	return flow.nodes.flatMap((node): ScopeStep[] => {
		const at = [...path, node.id];
		const called = [...names, nameOf(node)];
		if (node.type === "agent") {
			return [{ node: at.join("/"), label: called.join(WAY) }];
		}
		if (node.type !== "call" || at.length >= MAX_DEPTH) return [];
		return calledFlowNames(node).flatMap((name) => {
			const next = calledFlow(name, flows);
			return next === undefined || chain.includes(next)
				? []
				: agentSteps(flows, next, at, called, [...chain, next]);
		});
	});
}

/** The flows of a project by name, each with the steps a note can apply to. */
export function scopePlaces(flows: ProjectFlowMap): ScopePlace[] {
	return Object.keys(flows)
		.sort((a, b) => a.localeCompare(b))
		.map((name) => {
			const flow = flows[name];
			const steps = flow ? agentSteps(flows, flow, [], [], [flow]) : [];
			const seen = new Set<string>();
			return {
				flow: name,
				steps: steps.filter(
					(step) => !seen.has(step.node) && seen.add(step.node),
				),
			};
		});
}

/** The names of the nodes on the way from `flow` along `path`. Null: the path leads to no node. */
function namesAlong(
	flows: ProjectFlowMap,
	flow: Flow,
	path: readonly string[],
): string[] | null {
	const [id, ...rest] = path;
	const node = flow.nodes.find((each) => each.id === id);
	if (!node) return null;
	if (rest.length === 0) return [nameOf(node)];
	if (node.type !== "call") return null;
	for (const name of calledFlowNames(node)) {
		const next = calledFlow(name, flows);
		const names = next ? namesAlong(flows, next, rest) : null;
		if (names) return [nameOf(node), ...names];
	}
	return null;
}

/** The name of the step a scope names, or null when its flow has no such step. */
function stepName(
	scope: Extract<LearningScope, { kind: "node" }>,
	flows: ProjectFlowMap,
): string | null {
	const flow = Object.hasOwn(flows, scope.flow) ? flows[scope.flow] : null;
	const names = flow ? namesAlong(flows, flow, scope.node.split("/")) : null;
	return names ? names.join(WAY) : null;
}

/**
 * Whether the project has the flow, and the step, that a scope names. A
 * note for one that is gone reaches no step. True while the flows load.
 */
export function scopeKnown(
	scope: LearningScope,
	flows: ProjectFlowMap | undefined,
): boolean {
	if (scope.kind === "project" || flows === undefined) return true;
	if (!Object.hasOwn(flows, scope.flow)) return false;
	return scope.kind === "flow" || stepName(scope, flows) !== null;
}

/** Where a note applies: "The whole project", "The flow nightly", "The step Fix in nightly". */
export function scopeWords(
	scope: LearningScope,
	flows: ProjectFlowMap | undefined,
): string {
	switch (scope.kind) {
		case "project":
			return "The whole project";
		case "flow":
			return `The flow ${scope.flow}`;
		case "node": {
			const name =
				(flows && stepName(scope, flows)) ?? scope.node.split("/").join(WAY);
			return `The step ${name} in ${scope.flow}`;
		}
	}
}

/**
 * What to say when a scope names a flow or a step that is gone, or null
 * when the project has it.
 */
export function scopeGoneWords(
	scope: LearningScope,
	flows: ProjectFlowMap | undefined,
): string | null {
	if (scopeKnown(scope, flows) || scope.kind === "project") return null;
	return flows && !Object.hasOwn(flows, scope.flow)
		? `The flow ${scope.flow} no longer exists.`
		: `The flow ${scope.flow} no longer has this step.`;
}

/** One key for one scope: for a list, a group or a choice. */
export function scopeKey(scope: LearningScope): string {
	switch (scope.kind) {
		case "project":
			return "project";
		case "flow":
			return `flow:${scope.flow}`;
		case "node":
			return `node:${scope.flow}:${scope.node}`;
	}
}
