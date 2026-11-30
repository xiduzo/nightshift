import {
	type Flow,
	type FlowEdge,
	type FlowNode,
	type FlowSection,
	mapNodeTexts,
} from "../flow";
import type { Position } from "../nodes";
import { nodesWithin } from "../sections";
import { rewriteRuleNames } from "../template";
import { uniqueSectionId } from "./graph";
import { rewriteRefs, uniqueEdgeId, uniqueNodeId } from "./names";

export type FlowClip = {
	nodes: FlowNode[];
	edges: FlowEdge[];
	sections: FlowSection[];
};

export function copyNodes(flow: Flow, ids: readonly string[]): FlowClip | null {
	const wanted = new Set(ids);
	const nodes = flow.nodes.filter((node) => wanted.has(node.id));
	if (nodes.length === 0) return null;
	const copied = new Set(nodes.map((node) => node.id));
	return {
		nodes,
		edges: flow.edges.filter(
			(edge) => copied.has(edge.from) && copied.has(edge.to),
		),
		sections: copiedSections(flow, copied),
	};
}

function copiedSections(
	flow: Flow,
	copied: ReadonlySet<string>,
): FlowSection[] {
	const whole = (flow.sections ?? []).filter((section) => {
		const nodes = nodesWithin(flow, section);
		return nodes.length > 0 && nodes.every((id) => copied.has(id));
	});
	const kept = new Set(whole.map((section) => section.id));
	return whole.map((section) => {
		const { sections: inner, ...rest } = section;
		const sections = (inner ?? []).filter((id) => kept.has(id));
		return sections.length > 0 ? { ...rest, sections } : rest;
	});
}

export function pasteNodes(
	flow: Flow,
	clip: FlowClip,
	offset: Position = { x: 0, y: 0 },
): { flow: Flow; ids: string[] } {
	const names = new Map<string, string>();
	let next: Flow = flow;
	for (const node of clip.nodes) {
		const id = uniqueNodeId(next, node.id);
		names.set(node.id, id);
		next = {
			...next,
			nodes: [
				...next.nodes,
				{
					...node,
					id,
					position: {
						x: Math.round(node.position.x + offset.x),
						y: Math.round(node.position.y + offset.y),
					},
				},
			],
		};
	}
	const pasted = new Set(names.values());
	const renamed = (text: string) =>
		rewriteRefs(text, (ref) => {
			const to = names.get(ref.name);
			if (to === undefined || to === ref.name) return undefined;
			const at = ref.raw.indexOf(ref.name);
			return ref.raw.slice(0, at) + to + ref.raw.slice(at + ref.name.length);
		});
	next = {
		...next,
		nodes: next.nodes.map((node) =>
			pasted.has(node.id)
				? mapNodeTexts(node, (text, field) =>
						field.kind === "rule"
							? rewriteRuleNames(text, (name) =>
									field.also.includes(name) ? undefined : names.get(name),
								)
							: renamed(text),
					)
				: node,
		),
	};
	for (const edge of clip.edges) {
		const from = names.get(edge.from);
		const to = names.get(edge.to);
		if (from === undefined || to === undefined) continue;
		const id = uniqueEdgeId(next, `${from}-${edge.outcome}-${to}`);
		next = { ...next, edges: [...next.edges, { ...edge, id, from, to }] };
	}
	const sectionNames = new Map<string, string>();
	for (const section of clip.sections) {
		const id = uniqueSectionId(next, section.id);
		sectionNames.set(section.id, id);
		const nodes = section.nodes.flatMap((node) => names.get(node) ?? []);
		next = {
			...next,
			sections: [...(next.sections ?? []), { ...section, id, nodes }],
		};
	}
	if (clip.sections.some((section) => section.sections)) {
		const pastedIds = new Set(sectionNames.values());
		next = {
			...next,
			sections: (next.sections ?? []).map((section) =>
				pastedIds.has(section.id) && section.sections
					? {
							...section,
							sections: section.sections.flatMap(
								(id) => sectionNames.get(id) ?? [],
							),
						}
					: section,
			),
		};
	}
	const ids = [...names.values()];
	if (flow.nodes.length === 0 && ids[0] !== undefined)
		next = { ...next, start: ids[0] };
	return { flow: next, ids };
}
