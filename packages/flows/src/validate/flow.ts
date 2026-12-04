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
	calledFlowNames,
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

type Checked = { issues: FlowIssue[]; errors: number };

type Results = {
	checked: Map<string, Checked>;
	reach: Map<string, ReadonlySet<string>>;
};

type Pass = Results & {
	flows: ProjectFlowMap | undefined;
	edited: string | undefined;
	kept: Results | undefined;
};

const keptByProject = new WeakMap<ProjectFlowMap, Results>();

export function validateFlow(
	flow: Flow,
	options: ValidateOptions = {},
): FlowIssue[] {
	const { flows, name } = options;
	if (flows === undefined || name === undefined)
		return validateIn(flow, name, [], newPass(flows));
	return validateIn(flow, name, [], {
		...newPass({ ...flows, [name]: flow }),
		edited: name,
		kept: keptOf(flows),
	});
}

export function projectValidation(
	flows: ProjectFlowMap,
): (name: string, flow: Flow) => FlowIssue[] {
	const pass = newPass(flows);
	return (name, flow) => [...checkedIn(flow, name, [], pass).issues];
}

function newPass(flows: ProjectFlowMap | undefined): Pass {
	return {
		flows,
		checked: new Map(),
		reach: new Map(),
		edited: undefined,
		kept: undefined,
	};
}

function keptOf(flows: ProjectFlowMap): Results {
	const known = keptByProject.get(flows);
	if (known !== undefined) return known;
	const kept: Results = { checked: new Map(), reach: new Map() };
	keptByProject.set(flows, kept);
	return kept;
}

function keepsWithout(
	name: string,
	reach: ReadonlySet<string>,
	pass: Pass,
): boolean {
	return (
		pass.edited === undefined ||
		(name !== pass.edited && !reach.has(pass.edited))
	);
}

function checkedIn(
	flow: Flow,
	name: string,
	ancestors: readonly string[],
	pass: Pass,
): Checked {
	const key = passKey(name, ancestors, pass);
	const known = pass.checked.get(key);
	if (known !== undefined) return known;
	const kept =
		pass.kept !== undefined && keepsWithout(name, reachOf(name, pass), pass)
			? pass.kept
			: undefined;
	const keptChecked = kept?.checked.get(key);
	if (keptChecked !== undefined) {
		pass.checked.set(key, keptChecked);
		return keptChecked;
	}
	const issues = validateIn(flow, name, ancestors, pass);
	const checked = {
		issues,
		errors: issues.filter((issue) => issue.severity === "error").length,
	};
	pass.checked.set(key, checked);
	kept?.checked.set(key, checked);
	return checked;
}

function passKey(
	name: string,
	ancestors: readonly string[],
	pass: Pass,
): string {
	if (ancestors.length === 0) return name;
	const reach = reachOf(name, pass);
	return [name, ...ancestors.filter((caller) => reach.has(caller)).sort()].join(
		"\u0000",
	);
}

function reachOf(name: string, pass: Pass): ReadonlySet<string> {
	const known = pass.reach.get(name);
	if (known !== undefined) return known;
	const kept = pass.kept?.reach.get(name);
	if (kept !== undefined && keepsWithout(name, kept, pass)) {
		pass.reach.set(name, kept);
		return kept;
	}
	const reach = new Set<string>();
	const queue = [name];
	for (let head = 0; head < queue.length; head++) {
		const at = queue[head] as string;
		const flow =
			pass.flows !== undefined && Object.hasOwn(pass.flows, at)
				? pass.flows[at]
				: null;
		for (const node of flow?.nodes ?? []) {
			if (node.type !== "call") continue;
			for (const next of calledFlowNames(node)) {
				if (reach.has(next)) continue;
				reach.add(next);
				queue.push(next);
			}
		}
	}
	pass.reach.set(name, reach);
	if (keepsWithout(name, reach, pass)) pass.kept?.reach.set(name, reach);
	return reach;
}

function validateIn(
	flow: Flow,
	name: string | undefined,
	ancestors: readonly string[],
	pass: Pass,
): FlowIssue[] {
	const issues: FlowIssue[] = [];
	const error: Report = (message, at) =>
		issues.push({ severity: "error", message, ...at });
	const warning: Report = (message, at) =>
		issues.push({ severity: "warning", message, ...at });

	const { flows } = pass;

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

	const chain = name === undefined ? ancestors : [...ancestors, name];
	const errorsOf: ErrorsOf = (called, calledName, callers) =>
		checkedIn(called, calledName, callers, pass).errors;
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

type UnreadFlow = { flow: null; why: FlowUnread; issues: FlowIssue[] };

export function parseFlow(
	json: unknown,
	options: ValidateOptions = {},
): { flow: Flow; issues: FlowIssue[] } | UnreadFlow {
	const read = readFlowJson(json);
	return read.flow === null
		? read
		: { flow: read.flow, issues: validateFlow(read.flow, options) };
}

export function readFlowJson(json: unknown): { flow: Flow } | UnreadFlow {
	const read = readFlow(json);
	if (read.flow !== null) return { flow: read.flow };
	const { why, issues } = read;
	return {
		flow: null,
		why,
		issues: issues.map(({ path, message }) => ({
			severity: "error",
			message: why === "invalid" ? `${path || "(root)"}: ${message}` : message,
		})),
	};
}
