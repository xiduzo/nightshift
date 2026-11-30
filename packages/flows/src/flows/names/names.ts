import type { Flow } from "../../flow";
import { reservedNames, ruleOwnNames, templateOwnNames } from "../../nodes";

export function takenNames(flow: Flow): Set<string> {
	return new Set([
		...reservedNames,
		...ruleOwnNames,
		...templateOwnNames,
		...flow.nodes.map((node) => node.id),
		...flow.inputs.map((input) => input.name),
		...(flow.variables ?? []).map((variable) => variable.name),
	]);
}

export type NameClash =
	| "reserved"
	| "rule"
	| "template"
	| "node"
	| "input"
	| "variable";

export type NameOwner =
	| { node: string }
	| { input: number }
	| { variable: number };

export function nameClash(
	flow: Flow,
	name: string,
	owner: NameOwner,
): NameClash | null {
	const reserved: readonly string[] = reservedNames;
	if (reserved.includes(name)) return "reserved";
	const ruleOwn: readonly string[] = ruleOwnNames;
	if (ruleOwn.includes(name) && !keepsName(flow, name, owner)) return "rule";
	const templateOwn: readonly string[] = templateOwnNames;
	if (templateOwn.includes(name) && !keepsName(flow, name, owner))
		return "template";
	if (
		flow.nodes.some(
			(node) => node.id === name && !("node" in owner && owner.node === name),
		)
	) {
		return "node";
	}
	if (
		flow.inputs.some(
			(input, index) =>
				input.name === name && !("input" in owner && owner.input === index),
		)
	) {
		return "input";
	}
	if (
		(flow.variables ?? []).some(
			(variable, index) =>
				variable.name === name &&
				!("variable" in owner && owner.variable === index),
		)
	) {
		return "variable";
	}
	return null;
}

function keepsName(flow: Flow, name: string, owner: NameOwner): boolean {
	if ("variable" in owner) return true;
	if ("node" in owner) return owner.node === name;
	return flow.inputs[owner.input]?.name === name;
}

export function uniqueName(flow: Flow, base: string): string {
	const taken = takenNames(flow);
	if (!taken.has(base)) return base;
	for (let n = 2; ; n++) {
		const name = `${base}_${n}`;
		if (!taken.has(name)) return name;
	}
}

export function uniqueOutputName(flow: Flow, base: string): string {
	const taken = new Set(flow.outputs.map((output) => output.name));
	if (!taken.has(base)) return base;
	for (let n = 2; ; n++) {
		const name = `${base}_${n}`;
		if (!taken.has(name)) return name;
	}
}

export function uniqueNodeId(flow: Flow, base: string): string {
	return uniqueName(flow, base);
}

export function uniqueEdgeId(flow: Flow, base: string): string {
	const taken = new Set(flow.edges.map((edge) => edge.id));
	if (!taken.has(base)) return base;
	for (let n = 2; ; n++) {
		const id = `${base}-${n}`;
		if (!taken.has(id)) return id;
	}
}
