import {
	type Flow,
	type FlowNode,
	fanOutsOf,
	nodeOutcomes,
	readFlow,
	tierNode,
} from "../flow";
import { isKitName } from "../kits";
import {
	isPersonTier,
	reservedNames,
	ruleOwnNames,
	templateOwnNames,
} from "../nodes";
import { checkBranches } from "./branches";
import { checkCall, type ErrorsOf } from "./calls";
import { findCycles } from "./cycles";
import type {
	FlowIssue,
	FlowUnread,
	ProjectFlowMap,
	Report,
	ValidateOptions,
} from "./issues";
import { checkNode } from "./nodes";
import { describeNode, type Scope } from "./scope";
import { checkSections } from "./sections";
import { checkServicePlacement } from "./services";
import { templateScope } from "./template-scope";
import {
	checkInputs,
	checkOutputs,
	checkUnusedVariables,
	checkVariables,
	checkWrites,
} from "./values";

export function validateFlow(
	flow: Flow,
	options: ValidateOptions = {},
): FlowIssue[] {
	return validateIn(flow, options, []);
}

function validateIn(
	flow: Flow,
	options: ValidateOptions,
	ancestors: readonly string[],
): FlowIssue[] {
	const issues: FlowIssue[] = [];
	const error: Report = (message, at) =>
		issues.push({ severity: "error", message, ...at });
	const warning: Report = (message, at) =>
		issues.push({ severity: "warning", message, ...at });

	const flows: ProjectFlowMap | undefined =
		options.flows === undefined
			? undefined
			: options.name === undefined
				? options.flows
				: { ...options.flows, [options.name]: flow };

	const nodes = new Map<string, FlowNode>();
	const reserved: readonly string[] = reservedNames;
	const ruleOwn: readonly string[] = ruleOwnNames;
	const templateOwn: readonly string[] = templateOwnNames;
	for (const node of flow.nodes) {
		if (nodes.has(node.id)) {
			error(
				`Two nodes have the id "${node.id}". Give one of them another id.`,
				{
					nodeId: node.id,
				},
			);
			continue;
		}
		nodes.set(node.id, node);
		if (
			"device" in node &&
			node.device !== undefined &&
			(node.type === "decision" || node.type === "value") &&
			node.by !== "model"
		) {
			error(
				`Node "${node.id}" names a device, but ${node.type === "decision" ? (node.by === "person" ? "you decide it" : "a rule decides it") : "a rule makes it"}. Only a model runs on a device. Remove the device.`,
				{ nodeId: node.id },
			);
		}
		if (reserved.includes(node.id)) {
			error(`The node id "${node.id}" is reserved. Give the node another id.`, {
				nodeId: node.id,
			});
		} else if (ruleOwn.includes(node.id)) {
			warning(
				`Since last run rules read "${node.id}" as their own value, not this node. Give the node another id.`,
				{ nodeId: node.id },
			);
		} else if (templateOwn.includes(node.id)) {
			warning(
				`Nodes with a cascade read "${node.id}" as their own value, not this node. Give the node another id.`,
				{ nodeId: node.id },
			);
		}
	}

	const scope: Scope = {
		flow,
		nodes,
		flows,
		template: templateScope(flow, { flows }),
		readVars: new Set(),
		routed: new Set(
			flow.edges.map((edge) => `${edge.from}\u0000${edge.outcome}`),
		),
		warning,
	};
	checkInputs(flow, nodes, error, warning);
	checkVariables(scope, error);

	if (!nodes.has(flow.start)) {
		error(
			`The start node "${flow.start}" does not exist. Choose another start node.`,
			{
				nodeId: flow.start,
			},
		);
	}

	const edgeIds = new Set<string>();
	for (const edge of flow.edges) {
		if (edgeIds.has(edge.id)) {
			error(
				`Two edges have the id "${edge.id}". Give one of them another id.`,
				{
					edgeId: edge.id,
				},
			);
		}
		edgeIds.add(edge.id);

		const source = nodes.get(edge.from);
		if (!source) {
			error(
				`Edge "${edge.id}" leaves "${edge.from}", but the flow has no node "${edge.from}".`,
				{
					edgeId: edge.id,
				},
			);
		} else if (
			source.type === "agent" &&
			source.ask === "person" &&
			edge.outcome === "needs-input"
		) {
			error(
				`Edge "${edge.id}" leaves "${edge.from}" on "needs-input", but that agent asks a person when it needs input. Remove the edge, or let the agent end on needs-input.`,
				{ edgeId: edge.id },
			);
		} else if (source.type === "end") {
			error(
				`Edge "${edge.id}" leaves the End node "${edge.from}". An End node ends the run, so no edge can leave it.`,
				{ edgeId: edge.id },
			);
		} else if (!nodeOutcomes(source).includes(edge.outcome)) {
			error(
				`Edge "${edge.id}" leaves "${edge.from}" on "${edge.outcome}", but ${describeNode(source)} ends with ${nodeOutcomes(source).join(", ")}.`,
				{ edgeId: edge.id },
			);
		}
		if (!nodes.has(edge.to)) {
			error(
				`Edge "${edge.id}" goes to "${edge.to}", but the flow has no node "${edge.to}".`,
				{
					edgeId: edge.id,
				},
			);
		}
	}

	const unbounded = new Map<string, string>();
	const fannedOut = new Set(
		fanOutsOf(flow).map((fanOut) => `${fanOut.from}\u0000${fanOut.outcome}`),
	);
	for (const edge of flow.edges) {
		const key = `${edge.from}\u0000${edge.outcome}`;
		if (fannedOut.has(key)) continue;
		const earlier = unbounded.get(key);
		if (earlier !== undefined) {
			warning(
				`The run never takes edge "${edge.id}": edge "${earlier}" leaves "${edge.from}" on "${edge.outcome}" first and has no max.`,
				{ edgeId: edge.id },
			);
		} else if (edge.max === undefined) {
			unbounded.set(key, edge.id);
		}
	}

	for (const node of nodes.values()) {
		checkNode(node, scope, error, warning);
		checkWrites(node, scope, error);
	}

	checkServicePlacement(flow, error);
	checkOutputs(scope, error);
	checkUnusedVariables(scope, warning);
	checkBranches(flow, nodes, error, warning);

	const chain =
		options.name === undefined ? ancestors : [...ancestors, options.name];
	for (const node of nodes.values()) {
		if (node.type !== "call") continue;
		const calls = [
			node,
			...(node.cascade ?? []).flatMap((tier, index) => {
				if (isPersonTier(tier)) return [];
				if (tier.flow === undefined && tier.inputs === undefined) return [];
				return [tierNode(node, index) ?? node];
			}),
		];
		for (const call of calls) {
			if (flows !== undefined) {
				checkCall(call, flows, chain, error, warning, errorsOf);
			} else if (isKitName(call.flow)) {
				checkCall(call, {}, chain, error, warning, errorsOf);
			}
		}
	}

	const bounded = flow.edges.filter(
		(edge) =>
			edge.max === undefined && nodes.has(edge.from) && nodes.has(edge.to),
	);
	for (const cycle of findCycles([...nodes.keys()], bounded)) {
		const path = [...cycle, cycle[0]].join(" → ");
		error(`Loop without a max: ${path}. Give one of its edges a max.`, {
			nodeId: cycle[0],
		});
	}

	if (nodes.has(flow.start)) {
		const next = new Map<string, string[]>();
		for (const edge of flow.edges) {
			if (!nodes.has(edge.from) || !nodes.has(edge.to)) continue;
			const list = next.get(edge.from);
			if (list) list.push(edge.to);
			else next.set(edge.from, [edge.to]);
		}
		const reached = new Set<string>([flow.start]);
		const queue = [flow.start];
		for (let head = 0; head < queue.length; head++) {
			const id = queue[head] as string;
			for (const to of next.get(id) ?? []) {
				if (!reached.has(to)) {
					reached.add(to);
					queue.push(to);
				}
			}
		}
		for (const id of nodes.keys()) {
			if (!reached.has(id)) {
				warning(`Node "${id}" cannot be reached from the start.`, {
					nodeId: id,
				});
			}
		}
	}

	checkSections(flow, warning);

	return issues;
}

const errorsOf: ErrorsOf = (flow, options, chain) =>
	validateIn(flow, options, chain).filter((issue) => issue.severity === "error")
		.length;

export function parseFlow(
	json: unknown,
	options: ValidateOptions = {},
):
	| { flow: Flow; issues: FlowIssue[] }
	| { flow: null; why: FlowUnread; issues: FlowIssue[] } {
	const read = readFlow(json);
	if (read.flow === null) {
		const { why, issues } = read;
		return {
			flow: null,
			why,
			issues: issues.map(({ path, message }) => ({
				severity: "error",
				message:
					why === "invalid" ? `${path || "(root)"}: ${message}` : message,
			})),
		};
	}
	return { flow: read.flow, issues: validateFlow(read.flow, options) };
}
