import {
	type Flow,
	type FlowEdge,
	type OutcomeColor,
	outcomeColor,
	type SectionColor,
	sectionPath,
} from "@nightshift/flows";
import type { EndOf, Point } from "../edges";
import { type EdgeGroup, pairKey } from "../edges";
import type { Rect } from "./section-geometry";
import { outsideNodeId, sectionNodeId } from "./section-ids";

export type OutsideExit = {
	from: string;
	outcome: string;
	color?: OutcomeColor;
};

export type OutsideEnd = {
	id: string;
	side: "in" | "out";
	label: string;
	section?: { id: string; color?: SectionColor };
	level: string | null;
	exits: OutsideExit[];
	inside: string[];
};

function outsideEnd(
	flow: Flow,
	around: readonly string[],
	nodeId: string,
): Pick<OutsideEnd, "label" | "section" | "level"> & { end: string } {
	const holder = flow.sections?.find((section) =>
		section.nodes.includes(nodeId),
	);
	let level: string | null = null;
	for (const section of holder ? sectionPath(flow, holder.id) : []) {
		if (around.includes(section.id)) {
			level = section.id;
			continue;
		}
		return {
			end: sectionNodeId(section.id),
			label: section.label.trim() || section.id,
			section: { id: section.id, color: section.color },
			level,
		};
	}
	return { end: nodeId, label: nodeId, level };
}

export function outsideLinks(
	flow: Flow,
	openId: string,
	inside: ReadonlySet<string>,
	endOf: EndOf,
): { ends: OutsideEnd[]; groups: EdgeGroup[] } {
	const around = sectionPath(flow, openId).map((section) => section.id);
	const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
	const ends = new Map<string, OutsideEnd>();
	const pairs = new Map<
		string,
		{ from: string; to: string; edges: FlowEdge[] }
	>();
	for (const edge of flow.edges) {
		if (!nodes.has(edge.from) || !nodes.has(edge.to)) continue;
		const leaves = inside.has(edge.from);
		if (leaves === inside.has(edge.to)) continue;
		const side = leaves ? "out" : "in";
		const { end, ...shown } = outsideEnd(
			flow,
			around,
			leaves ? edge.to : edge.from,
		);
		const id = outsideNodeId(side, end);
		const near = endOf(leaves ? edge.from : edge.to);
		const known = ends.get(id);
		const outside = known ?? { id, side, ...shown, exits: [], inside: [] };
		if (!known) ends.set(id, outside);
		if (!outside.inside.includes(near)) outside.inside.push(near);
		if (
			!leaves &&
			!outside.exits.some(
				(exit) => exit.from === edge.from && exit.outcome === edge.outcome,
			)
		) {
			const source = nodes.get(edge.from);
			outside.exits.push({
				from: edge.from,
				outcome: edge.outcome,
				color: source ? outcomeColor(source, edge.outcome) : undefined,
			});
		}
		const from = leaves ? near : id;
		const to = leaves ? id : near;
		const key = pairKey(from, to);
		const pair = pairs.get(key);
		if (pair) pair.edges.push(edge);
		else pairs.set(key, { from, to, edges: [edge] });
	}
	const groups = [...pairs.entries()].map(([key, { from, to, edges }]) => ({
		id: (edges[0] as FlowEdge).id,
		key,
		from,
		to,
		edges,
	}));
	return { ends: [...ends.values()], groups };
}

const OUTSIDE_GAP = 160;
const STACK_GAP = 16;

export function placeOutside(
	ends: readonly OutsideEnd[],
	content: Rect,
	sizeOf: (id: string) => { width: number; height: number },
	middleOf: (id: string) => number | undefined,
): Map<string, Point> {
	const placed = new Map<string, Point>();
	for (const side of ["in", "out"] as const) {
		const wanted = ends
			.filter((end) => end.side === side)
			.map((end) => {
				const middles = end.inside.flatMap((id) => middleOf(id) ?? []);
				const middle =
					middles.length > 0
						? middles.reduce((sum, y) => sum + y, 0) / middles.length
						: content.y + content.height / 2;
				return { end, size: sizeOf(end.id), middle };
			})
			.sort((a, b) => a.middle - b.middle);
		let below = Number.NEGATIVE_INFINITY;
		for (const { end, size, middle } of wanted) {
			const y = Math.max(middle - size.height / 2, below);
			const x =
				side === "in"
					? content.x - OUTSIDE_GAP - size.width
					: content.x + content.width + OUTSIDE_GAP;
			placed.set(end.id, { x, y });
			below = y + size.height + STACK_GAP;
		}
	}
	return placed;
}
