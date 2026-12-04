import type {
	Flow,
	FlowEdge,
	FlowInputDef,
	FlowNode,
	FlowOutputDef,
	FlowSection,
	FlowVariableDef,
} from "../../flow";

export type NodeChange = {
	id: string;
	before: FlowNode;
	after: FlowNode;
	fields: string[];
	moved: boolean;
};

export type NodeMove = {
	id: string;
	before: FlowNode["position"];
	after: FlowNode["position"];
};

export type ItemChange<T> = { before: T; after: T; fields: string[] };

export type ListDiff<T> = {
	added: T[];
	removed: T[];
	changed: ItemChange<T>[];
};

export type FlowDiff = {
	nodes: {
		added: FlowNode[];
		removed: FlowNode[];
		changed: NodeChange[];
		moved: NodeMove[];
	};
	edges: ListDiff<FlowEdge>;
	inputs: ListDiff<FlowInputDef>;
	outputs: ListDiff<FlowOutputDef>;
	variables: ListDiff<FlowVariableDef>;
	sections: ListDiff<FlowSection>;
	flow: string[];
};

const listFields = new Set([
	"nodes",
	"edges",
	"inputs",
	"outputs",
	"variables",
	"sections",
]);

export function diffFlows(before: Flow, after: Flow): FlowDiff {
	return {
		nodes: diffNodes(before.nodes, after.nodes),
		edges: diffEdges(before.edges, after.edges),
		inputs: diffList(before.inputs, after.inputs, (i) => i.name),
		outputs: diffList(before.outputs, after.outputs, (o) => o.name),
		variables: diffList(
			before.variables ?? [],
			after.variables ?? [],
			(v) => v.name,
		),
		sections: diffList(
			before.sections ?? [],
			after.sections ?? [],
			(s) => s.id,
		),
		flow: changedFields(before, after, listFields),
	};
}

export const FLOW_DIFF_VERSION = 1;

export type FlowDiffSummary = {
	added: number;
	removed: number;
	changed: number;
	moved: number;
	edges: number;
	other: number;
	empty: boolean;
};

export function flowDiffSummary(diff: FlowDiff): FlowDiffSummary {
	const count = (list: ListDiff<unknown>) =>
		list.added.length + list.removed.length + list.changed.length;
	const summary = {
		added: diff.nodes.added.length,
		removed: diff.nodes.removed.length,
		changed: diff.nodes.changed.length,
		moved: diff.nodes.moved.length,
		edges: count(diff.edges),
		other:
			count(diff.inputs) +
			count(diff.outputs) +
			count(diff.variables) +
			count(diff.sections) +
			diff.flow.length,
	};
	return {
		...summary,
		empty:
			summary.added +
				summary.removed +
				summary.changed +
				summary.edges +
				summary.other ===
			0,
	};
}

function diffNodes(before: FlowNode[], after: FlowNode[]): FlowDiff["nodes"] {
	const { added, removed, pairs } = match(before, after, (n) => n.id);
	const changed: NodeChange[] = [];
	const moved: NodeMove[] = [];
	for (const [old, next] of pairs) {
		const all = changedFields(old, next);
		const fields = all.filter((field) => field !== "position");
		const didMove = all.includes("position");
		if (fields.length > 0) {
			changed.push({
				id: next.id,
				before: old,
				after: next,
				fields,
				moved: didMove,
			});
		} else if (didMove) {
			moved.push({ id: next.id, before: old.position, after: next.position });
		}
	}
	return { added, removed, changed, moved };
}

function diffEdges(before: FlowEdge[], after: FlowEdge[]): ListDiff<FlowEdge> {
	const byId = diffList(before, after, (e) => e.id);
	const ends = (e: FlowEdge) => JSON.stringify([e.from, e.outcome, e.to]);
	const byEnds = match(byId.removed, byId.added, ends);
	const changed = [...byId.changed];
	for (const [old, next] of byEnds.pairs) {
		const fields = changedFields(old, next).filter((field) => field !== "id");
		if (fields.length > 0) changed.push({ before: old, after: next, fields });
	}
	return { added: byEnds.added, removed: byEnds.removed, changed };
}

function diffList<T extends object>(
	before: T[],
	after: T[],
	key: (item: T) => string,
): ListDiff<T> {
	const { added, removed, pairs } = match(before, after, key);
	const changed: ItemChange<T>[] = [];
	for (const [old, next] of pairs) {
		const fields = changedFields(old, next);
		if (fields.length > 0) changed.push({ before: old, after: next, fields });
	}
	return { added, removed, changed };
}

function match<T>(
	before: T[],
	after: T[],
	key: (item: T) => string,
): { added: T[]; removed: T[]; pairs: [T, T][] } {
	const old = new Map<string, T>();
	for (const item of before) if (!old.has(key(item))) old.set(key(item), item);
	const seen = new Set<string>();
	const added: T[] = [];
	const pairs: [T, T][] = [];
	for (const item of after) {
		const k = key(item);
		if (seen.has(k)) continue;
		seen.add(k);
		const was = old.get(k);
		if (was === undefined) added.push(item);
		else pairs.push([was, item]);
	}
	const removed = [...old].filter(([k]) => !seen.has(k)).map(([, v]) => v);
	return { added, removed, pairs };
}

function changedFields(
	before: object,
	after: object,
	skipped?: ReadonlySet<string>,
): string[] {
	if (!skipped && same(before, after)) return [];
	const a = before as Record<string, unknown>;
	const b = after as Record<string, unknown>;
	const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
	return [...keys]
		.filter((key) => !skipped?.has(key) && !same(a[key], b[key]))
		.sort();
}

function same(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
			return false;
		for (let index = 0; index < a.length; index++) {
			if (!same(a[index], b[index])) return false;
		}
		return true;
	}
	const x = a as Record<string, unknown>;
	const y = b as Record<string, unknown>;
	for (const key of Object.keys(x)) {
		if (!same(x[key], y[key])) return false;
	}
	for (const key of Object.keys(y)) {
		if (!Object.hasOwn(x, key) && y[key] !== undefined) return false;
	}
	return true;
}
