import type { Flow, FlowSection } from "../flow";

type Sections = Pick<Flow, "sections">;

export function findSection(
	flow: Sections,
	id: string,
): FlowSection | undefined {
	return (flow.sections ?? []).find((section) => section.id === id);
}

export function parentSection(
	flow: Sections,
	id: string,
): FlowSection | undefined {
	return (flow.sections ?? []).find(
		(section) => section.id !== id && (section.sections ?? []).includes(id),
	);
}

export function topSections(flow: Sections): FlowSection[] {
	const held = new Set<string>();
	for (const section of flow.sections ?? []) {
		for (const id of section.sections ?? []) {
			if (id !== section.id) held.add(id);
		}
	}
	return (flow.sections ?? []).filter((section) => !held.has(section.id));
}

export function childSections(
	flow: Sections,
	section: FlowSection,
): FlowSection[] {
	return (section.sections ?? []).flatMap((id) => {
		const child = findSection(flow, id);
		return child && child.id !== section.id ? [child] : [];
	});
}

export function sectionsWithin(
	flow: Sections,
	section: FlowSection,
): FlowSection[] {
	const seen = new Set([section.id]);
	const found: FlowSection[] = [];
	const queue = [section];
	for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
		for (const child of childSections(flow, at)) {
			if (seen.has(child.id)) continue;
			seen.add(child.id);
			found.push(child);
			queue.push(child);
		}
	}
	return found;
}

export function nodesWithin(
	flow: Pick<Flow, "sections"> & Partial<Pick<Flow, "nodes">>,
	section: FlowSection,
): string[] {
	const ids = new Set([
		...section.nodes,
		...sectionsWithin(flow, section).flatMap((inner) => inner.nodes),
	]);
	if (!flow.nodes) return [...ids];
	return flow.nodes.map((node) => node.id).filter((id) => ids.has(id));
}

export function sectionPath(flow: Sections, id: string): FlowSection[] {
	const path: FlowSection[] = [];
	const seen = new Set<string>();
	for (
		let at = findSection(flow, id);
		at !== undefined && !seen.has(at.id);
		at = parentSection(flow, at.id)
	) {
		seen.add(at.id);
		path.unshift(at);
	}
	return path;
}

export function sectionLevel(flow: Flow, id: string | null): Flow {
	const open = id === null ? undefined : findSection(flow, id);
	const flat = (section: FlowSection): FlowSection => {
		const { sections: _, ...rest } = section;
		return { ...rest, nodes: nodesWithin(flow, section) };
	};
	if (!open) {
		const top = topSections(flow).map(flat);
		const { sections: _, ...rest } = flow;
		return top.length > 0 ? { ...rest, sections: top } : rest;
	}
	const members = new Set(nodesWithin(flow, open));
	const inner = childSections(flow, open).map(flat);
	const { sections: _, ...rest } = flow;
	return {
		...rest,
		nodes: flow.nodes.filter((node) => members.has(node.id)),
		edges: flow.edges.filter(
			(edge) => members.has(edge.from) && members.has(edge.to),
		),
		...(inner.length > 0 && { sections: inner }),
	};
}
