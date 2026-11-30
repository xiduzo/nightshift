import type { Flow, FlowEdge, FlowSection } from "../flow";
import { nodeOutcomes } from "../flow";
import { nodesWithin, sectionPath } from "./tree";

export type SectionProblem =
	| { code: "empty" }
	| { code: "unknown-nodes"; nodes: string[] }
	| {
			code: "in-other-section";
			nodes: { node: string; section: string }[];
	  }
	| { code: "unknown-sections"; sections: string[] }
	| {
			code: "section-in-other-section";
			sections: { section: string; holder: string }[];
	  }
	| { code: "holds-itself"; sections: string[] }
	| { code: "not-together" }
	| { code: "not-connected"; parts: string[][] }
	| { code: "no-entry" }
	| { code: "several-entries"; entries: string[] };

export type SectionCheck =
	| { ok: true; entry: string }
	| { ok: false; problems: SectionProblem[] };

export type SectionCheckOptions = {
	section?: string;
	sections?: readonly string[];
	from?: string;
	index?: GraphIndex;
};

export function canMakeSection(
	flow: Flow,
	nodeIds: readonly string[],
	options: SectionCheckOptions = {},
): SectionCheck {
	const problems: SectionProblem[] = [];
	const known = new Set(flow.nodes.map((node) => node.id));
	const own = unique(nodeIds).filter((id) => known.has(id));
	const unknown = unique(nodeIds).filter((id) => !known.has(id));
	if (unknown.length > 0)
		problems.push({ code: "unknown-nodes", nodes: unknown });

	const index = options.index ?? graphIndex(flow);
	const childIds = unique(options.sections ?? []);
	const unknownSections = childIds.filter(
		(id) => index.holders.find(id) === undefined,
	);
	if (unknownSections.length > 0)
		problems.push({ code: "unknown-sections", sections: unknownSections });
	const around = new Set(
		options.section === undefined
			? []
			: sectionPath(flow, options.section).map((section) => section.id),
	);
	const loops = childIds.filter((id) => around.has(id));
	if (loops.length > 0)
		problems.push({ code: "holds-itself", sections: loops });
	const children = childIds.flatMap((id) => {
		const child = index.holders.find(id);
		return child && !around.has(id) ? [child] : [];
	});

	const mine = new Set(
		[options.section, options.from].filter(
			(id): id is string => id !== undefined,
		),
	);
	const heldSections: { section: string; holder: string }[] = [];
	for (const child of children) {
		const holder = index.holders.sectionOf(child.id, mine);
		if (holder) heldSections.push({ section: child.id, holder });
	}
	if (heldSections.length > 0)
		problems.push({ code: "section-in-other-section", sections: heldSections });

	const members = unique([
		...own,
		...children.flatMap((child) => nodesWithin(flow, child)),
	]);
	if (members.length === 0) {
		problems.push({ code: "empty" });
		return { ok: false, problems };
	}

	const taken: { node: string; section: string }[] = [];
	for (const id of own) {
		const other = index.holders.nodeOf(id, mine);
		if (other) taken.push({ node: id, section: other });
	}
	if (taken.length > 0)
		problems.push({ code: "in-other-section", nodes: taken });

	const parts = connectedParts(members, index);
	if (parts.length > 1) problems.push({ code: "not-connected", parts });

	const entries = entriesOf(flow, new Set(members), index);
	if (entries.length === 0) problems.push({ code: "no-entry" });
	if (entries.length > 1) problems.push({ code: "several-entries", entries });

	const [entry] = entries;
	if (problems.length > 0 || entry === undefined)
		return { ok: false, problems };
	return { ok: true, entry };
}

export type SectionExit = {
	from: string;
	outcome: string;
	label: string;
	edges: FlowEdge[];
};

export type SectionBoundary = {
	entry: string | null;
	entries: string[];
	start: boolean;
	incoming: FlowEdge[];
	outgoing: SectionExit[];
};

export function sectionBoundary(
	flow: Flow,
	nodeIds: readonly string[],
): SectionBoundary {
	const known = new Set(flow.nodes.map((node) => node.id));
	const members = new Set(nodeIds.filter((id) => known.has(id)));
	const entries = entriesOf(flow, members);
	const incoming: FlowEdge[] = [];
	const leaving = new Map<string, SectionExit>();
	for (const edge of flow.edges) {
		if (!known.has(edge.from) || !known.has(edge.to)) continue;
		const inside = members.has(edge.from);
		if (inside === members.has(edge.to)) continue;
		if (!inside) {
			incoming.push(edge);
			continue;
		}
		const key = `${edge.from}\u0000${edge.outcome}`;
		const exit = leaving.get(key);
		if (exit) exit.edges.push(edge);
		else {
			leaving.set(key, {
				from: edge.from,
				outcome: edge.outcome,
				label: `${edge.from} · ${edge.outcome}`,
				edges: [edge],
			});
		}
	}

	const nodeOrder = new Map(flow.nodes.map((node, at) => [node.id, at]));
	const outcomeOrder = (exit: SectionExit) => {
		const node = flow.nodes.find((candidate) => candidate.id === exit.from);
		const index = node ? nodeOutcomes(node).indexOf(exit.outcome) : -1;
		return index === -1 ? Number.MAX_SAFE_INTEGER : index;
	};
	const outgoing = [...leaving.values()].sort(
		(a, b) =>
			(nodeOrder.get(a.from) ?? 0) - (nodeOrder.get(b.from) ?? 0) ||
			outcomeOrder(a) - outcomeOrder(b),
	);

	return {
		entry: entries.length === 1 ? (entries[0] ?? null) : null,
		entries,
		start: members.has(flow.start),
		incoming,
		outgoing,
	};
}

export function sectionOf(flow: Flow, nodeId: string): FlowSection | undefined {
	return (flow.sections ?? []).find((section) =>
		section.nodes.includes(nodeId),
	);
}

function sectionHolders(flow: Pick<Flow, "sections">) {
	const byId = new Map<string, FlowSection>();
	const nodeHolders = new Map<string, string[]>();
	const childHolders = new Map<string, string[]>();
	for (const section of flow.sections ?? []) {
		if (!byId.has(section.id)) byId.set(section.id, section);
		for (const id of section.nodes) {
			const list = nodeHolders.get(id);
			if (list) list.push(section.id);
			else nodeHolders.set(id, [section.id]);
		}
		for (const id of section.sections ?? []) {
			if (id === section.id) continue;
			const list = childHolders.get(id);
			if (list) list.push(section.id);
			else childHolders.set(id, [section.id]);
		}
	}
	const first = (
		map: Map<string, string[]>,
		id: string,
		skip: ReadonlySet<string>,
	) => {
		for (const holder of map.get(id) ?? []) {
			if (!skip.has(holder)) return holder;
		}
		return undefined;
	};
	return {
		find: (id: string) => byId.get(id),
		nodeOf: (id: string, skip: ReadonlySet<string>) =>
			first(nodeHolders, id, skip),
		sectionOf: (id: string, skip: ReadonlySet<string>) =>
			first(childHolders, id, skip),
	};
}

type GraphIndex = {
	holders: ReturnType<typeof sectionHolders>;
	incoming: Map<string, FlowEdge[]>;
	outgoing: Map<string, FlowEdge[]>;
	order: Map<string, number>;
};

function graphIndex(flow: Flow): GraphIndex {
	const known = new Set(flow.nodes.map((node) => node.id));
	const incoming = new Map<string, FlowEdge[]>();
	const outgoing = new Map<string, FlowEdge[]>();
	for (const edge of flow.edges) {
		if (!known.has(edge.from) || !known.has(edge.to)) continue;
		const into = incoming.get(edge.to);
		if (into) into.push(edge);
		else incoming.set(edge.to, [edge]);
		const out = outgoing.get(edge.from);
		if (out) out.push(edge);
		else outgoing.set(edge.from, [edge]);
	}
	return {
		holders: sectionHolders(flow),
		incoming,
		outgoing,
		order: new Map(flow.nodes.map((node, at) => [node.id, at])),
	};
}

export function sectionChecks(flow: Flow): {
	section: FlowSection;
	index: number;
	check: SectionCheck;
}[] {
	const index = graphIndex(flow);
	return (flow.sections ?? []).map((section, at) => ({
		section,
		index: at,
		check: canMakeSection(flow, section.nodes, {
			section: section.id,
			sections: section.sections ?? [],
			index,
		}),
	}));
}

function entriesOf(
	flow: Flow,
	members: ReadonlySet<string>,
	index?: GraphIndex,
): string[] {
	const incoming = index?.incoming ?? edgesInto(flow);
	const entries = new Set<string>();
	if (members.has(flow.start)) entries.add(flow.start);
	for (const id of members) {
		for (const edge of incoming.get(id) ?? []) {
			if (!members.has(edge.from)) entries.add(edge.to);
		}
	}
	const order = index?.order;
	if (!order) {
		return flow.nodes.map((node) => node.id).filter((id) => entries.has(id));
	}
	return [...entries].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
}

function edgesInto(flow: Flow): Map<string, FlowEdge[]> {
	return graphIndex(flow).incoming;
}

function connectedParts(
	members: readonly string[],
	index: GraphIndex,
): string[][] {
	const inside = new Set(members);
	const neighbours = new Map<string, string[]>(members.map((id) => [id, []]));
	for (const id of members) {
		const list = neighbours.get(id);
		if (!list) continue;
		for (const edge of index.outgoing.get(id) ?? []) {
			if (inside.has(edge.to)) list.push(edge.to);
		}
		for (const edge of index.incoming.get(id) ?? []) {
			if (inside.has(edge.from)) list.push(edge.from);
		}
	}
	const seen = new Set<string>();
	const parts: string[][] = [];
	for (const first of members) {
		if (seen.has(first)) continue;
		const part = new Set<string>([first]);
		seen.add(first);
		const queue = [first];
		for (let head = 0; head < queue.length; head++) {
			const id = queue[head] as string;
			for (const next of neighbours.get(id) ?? []) {
				if (seen.has(next)) continue;
				seen.add(next);
				part.add(next);
				queue.push(next);
			}
		}
		parts.push(members.filter((id) => part.has(id)));
	}
	return parts;
}

function unique(ids: readonly string[]): string[] {
	return [...new Set(ids)];
}
