import type { Flow, FlowEdge, FlowNode } from "@nightshift/flows";
import { arrowsAlong, forwardPath, labelSpot, loopPath } from "./geometry";
import {
	type LineKind,
	METRO,
	type MetroLine,
	type MetroMap,
	type MetroStation,
	type MetroTraffic,
	type Point,
	type StationShape,
} from "./metro-model";
import { labelBox, splitSpot } from "./tags";
import { separate } from "./tracks";

const FAILING = new Set(["fail", "error", "timeout", "halted", "stopped"]);

export function metroLayout(flow: Flow, traffic?: MetroTraffic): MetroMap {
	const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
	const outgoing = groupBy(flow.edges, (edge) => edge.from);
	const back = backEdges(flow, outgoing);
	const forward = flow.edges.filter(
		(edge) => !back.has(edge.id) && nodes.has(edge.to),
	);
	const col = ranks(flow, forward);
	const tail = longestTail(flow, forward, col);
	const main = mainLine(flow, forward, tail, traffic);
	const row = rows(flow, forward, main, col, traffic);
	const at = (id: string): Point => ({
		x: METRO.pad + (col.get(id) ?? 0) * METRO.col,
		y: (row.get(id) ?? 0) * METRO.row,
	});

	const stations: MetroStation[] = flow.nodes.map((node) => ({
		node,
		at: at(node.id),
		col: col.get(node.id) ?? 0,
		row: row.get(node.id) ?? 0,
		shape: shapeOf(node, node.id === flow.start),
		onMain: main.has(node.id),
		visits: traffic ? (traffic.nodes.get(node.id) ?? 0) : null,
	}));

	const top = Math.min(0, ...stations.map((s) => s.at.y));
	const bottom = Math.max(0, ...stations.map((s) => s.at.y));
	const merged = mergeEdges(flow.edges.filter((edge) => nodes.has(edge.to)));
	const busiest = traffic
		? Math.max(1, ...merged.map((group) => runsOf(group, traffic)))
		: 1;

	let loopsAbove = 0;
	let loopsBelow = 0;
	const leaving = groupBy(merged, (group) => (group[0] as FlowEdge).from);
	const lines: MetroLine[] = merged.map((group) => {
		const [first] = group as [FlowEdge, ...FlowEdge[]];
		const from = at(first.from);
		const to = at(first.to);
		const loop = group.some((edge) => back.has(edge.id));
		const runs = traffic ? runsOf(group, traffic) : null;
		const width =
			runs === null
				? METRO.minWidth + 1
				: runs === 0
					? 1.5
					: METRO.minWidth +
						(METRO.maxWidth - METRO.minWidth) * Math.sqrt(runs / busiest);
		let points: Point[];
		if (loop && from.x === to.x) {
			points = [from, to];
		} else if (loop) {
			const above = Math.min(from.y, to.y) <= 0;
			const level = above
				? top - METRO.loopGap * ++loopsAbove
				: bottom + METRO.loopGap * ++loopsBelow;
			points = loopPath(from, to, level);
		} else {
			points = forwardPath(from, to, (row.get(first.from) ?? 0) === 0);
		}
		return {
			id: group.map((edge) => edge.id).join("+"),
			from: first.from,
			to: first.to,
			edges: group,
			kind: kindOf(group, nodes, main, loop),
			points,
			runs,
			width,
			label: null,
			tag: loop
				? "back"
				: (leaving.get(first.from)?.length ?? 0) > 1 &&
						from.y !== to.y &&
						from.x !== to.x
					? "to"
					: null,
			max: maxOf(group),
			arrows: [],
			loop,
		};
	});
	separate(lines);
	const boxes = stations.map(labelBox);
	for (const line of lines) {
		line.label =
			line.tag === "back"
				? labelSpot(line.points)
				: line.tag === "to"
					? splitSpot(line.points, boxes)
					: null;
	}

	const ys = [
		...stations.map((s) => s.at.y),
		...lines.flatMap((line) => line.points.map((p) => p.y)),
	];
	const minY = Math.min(...ys) - METRO.pad;
	const maxY = Math.max(...ys) + METRO.pad + 40;
	const shift = (p: Point): Point => ({ x: p.x, y: p.y - minY });
	const maxX = Math.max(...stations.map((s) => s.at.x)) + METRO.pad + 80;
	return {
		stations: stations.map((s) => ({ ...s, at: shift(s.at) })),
		lines: lines.map((line) => ({
			...line,
			points: line.points.map(shift),
			label: line.label ? shift(line.label) : null,
			arrows: arrowsAlong(line.points, line.label).map((arrow) => ({
				...shift(arrow),
				angle: arrow.angle,
			})),
		})),
		width: maxX,
		height: maxY - minY,
	};
}

function groupBy<T>(items: readonly T[], key: (item: T) => string) {
	const groups = new Map<string, T[]>();
	for (const item of items) {
		const k = key(item);
		const group = groups.get(k);
		if (group) group.push(item);
		else groups.set(k, [item]);
	}
	return groups;
}

function backEdges(
	flow: Flow,
	outgoing: ReadonlyMap<string, FlowEdge[]>,
): Set<string> {
	const back = new Set<string>();
	const state = new Map<string, "open" | "done">();
	const visit = (id: string) => {
		state.set(id, "open");
		for (const edge of outgoing.get(id) ?? []) {
			const seen = state.get(edge.to);
			if (seen === "open") back.add(edge.id);
			else if (seen === undefined) visit(edge.to);
		}
		state.set(id, "done");
	};
	visit(flow.start);
	for (const node of flow.nodes) if (!state.has(node.id)) visit(node.id);
	return back;
}

function ranks(flow: Flow, forward: readonly FlowEdge[]): Map<string, number> {
	const incoming = new Map(flow.nodes.map((node) => [node.id, 0]));
	for (const edge of forward)
		incoming.set(edge.to, (incoming.get(edge.to) ?? 0) + 1);
	const outgoing = groupBy(forward, (edge) => edge.from);
	const rank = new Map<string, number>();
	const ready = flow.nodes
		.filter((node) => incoming.get(node.id) === 0)
		.map((node) => node.id);
	for (const id of ready) rank.set(id, 0);
	while (ready.length > 0) {
		const id = ready.shift() as string;
		for (const edge of outgoing.get(id) ?? []) {
			rank.set(
				edge.to,
				Math.max(rank.get(edge.to) ?? 0, (rank.get(id) ?? 0) + 1),
			);
			const left = (incoming.get(edge.to) ?? 0) - 1;
			incoming.set(edge.to, left);
			if (left === 0) ready.push(edge.to);
		}
	}
	return rank;
}

function longestTail(
	flow: Flow,
	forward: readonly FlowEdge[],
	col: ReadonlyMap<string, number>,
): Map<string, number> {
	const outgoing = groupBy(forward, (edge) => edge.from);
	const tail = new Map<string, number>();
	const order = [...flow.nodes].sort(
		(a, b) => (col.get(b.id) ?? 0) - (col.get(a.id) ?? 0),
	);
	for (const node of order) {
		const next = (outgoing.get(node.id) ?? []).map(
			(edge) => (tail.get(edge.to) ?? 0) + 1,
		);
		tail.set(node.id, Math.max(0, ...next));
	}
	return tail;
}

function mainLine(
	flow: Flow,
	forward: readonly FlowEdge[],
	tail: ReadonlyMap<string, number>,
	traffic: MetroTraffic | undefined,
): Set<string> {
	const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
	const order = new Map(flow.edges.map((edge, index) => [edge.id, index]));
	const outgoing = groupBy(forward, (edge) => edge.from);
	const usual = (edge: FlowEdge) => {
		const target = nodes.get(edge.to);
		const asksPerson = target?.type === "decision" && target.by === "person";
		const fails = target?.type === "end" && target.status === "failed";
		return !asksPerson && !fails && !FAILING.has(edge.outcome);
	};
	const main = new Set<string>([flow.start]);
	let current = flow.start;
	for (;;) {
		const options = outgoing.get(current) ?? [];
		const next = traffic
			? best(
					options,
					(edge) =>
						(traffic.edges.get(edge.id) ?? 0) * 1000 + (tail.get(edge.to) ?? 0),
				)
			: best(options.filter(usual), (edge) => -(order.get(edge.id) ?? 0));
		if (!next || main.has(next.to)) return main;
		main.add(next.to);
		current = next.to;
	}
}

function best<T>(items: readonly T[], score: (item: T) => number): T | null {
	let top: T | null = null;
	let topScore = Number.NEGATIVE_INFINITY;
	for (const item of items) {
		const value = score(item);
		if (value > topScore) {
			top = item;
			topScore = value;
		}
	}
	return top;
}

function rows(
	flow: Flow,
	forward: readonly FlowEdge[],
	main: ReadonlySet<string>,
	col: Map<string, number>,
	traffic: MetroTraffic | undefined,
): Map<string, number> {
	const row = new Map<string, number>();
	const taken = new Set<string>();
	const passed = new Set<string>();
	const cell = (c: number, r: number) => `${c}:${r}`;
	for (const id of main) {
		row.set(id, 0);
		taken.add(cell(col.get(id) ?? 0, 0));
	}
	const incoming = groupBy(forward, (edge) => edge.to);
	const outgoing = groupBy(forward, (edge) => edge.from);
	const rest = flow.nodes
		.filter((node) => !main.has(node.id))
		.sort((a, b) => (col.get(a.id) ?? 0) - (col.get(b.id) ?? 0));
	const free = (c: number, r: number) => !taken.has(cell(c, r));
	for (const node of rest) {
		const into = (incoming.get(node.id) ?? []).filter((edge) =>
			row.has(edge.from),
		);
		const from = best(into, (edge) =>
			traffic ? (traffic.edges.get(edge.id) ?? 0) : 0,
		);
		const parentRow = from ? (row.get(from.from) ?? 0) : 0;
		const isSpur =
			from !== null &&
			parentRow === 0 &&
			into.length === 1 &&
			(outgoing.get(node.id) ?? []).length === 0;
		if (isSpur) {
			const c = col.get(from.from) ?? 0;
			const r = lanes().find(
				(lane) => free(c, lane) && !passed.has(cell(c, lane)),
			) as number;
			col.set(node.id, c);
			row.set(node.id, r);
			taken.add(cell(c, r));
			continue;
		}
		const c = col.get(node.id) ?? 0;
		const starts = into.map((edge) => col.get(edge.from) ?? 0);
		const clear = (r: number) =>
			free(c, r) &&
			!passed.has(cell(c, r)) &&
			starts.every((start) => {
				for (let k = start + 1; k < c; k++) if (!free(k, r)) return false;
				return true;
			});
		const prefer = parentRow !== 0 && clear(parentRow) ? parentRow : undefined;
		const r =
			prefer ?? (lanes().find((lane) => lane !== 0 && clear(lane)) as number);
		row.set(node.id, r);
		taken.add(cell(c, r));
		for (const start of starts)
			for (let k = start + 1; k < c; k++) passed.add(cell(k, r));
	}
	return row;
}

function lanes(): number[] {
	const out: number[] = [];
	for (let i = 1; i <= 40; i++) out.push(i, -i);
	return out;
}

function shapeOf(node: FlowNode, isStart: boolean): StationShape {
	if (node.type === "end" || isStart) return "terminal";
	if (node.type === "decision") return "choice";
	return "stop";
}

function mergeEdges(edges: readonly FlowEdge[]): FlowEdge[][] {
	return [...groupBy(edges, (edge) => `${edge.from}\u0000${edge.to}`).values()];
}

function runsOf(group: readonly FlowEdge[], traffic: MetroTraffic): number {
	return group.reduce(
		(sum, edge) => sum + (traffic.edges.get(edge.id) ?? 0),
		0,
	);
}

function kindOf(
	group: readonly FlowEdge[],
	nodes: ReadonlyMap<string, FlowNode>,
	main: ReadonlySet<string>,
	loop: boolean,
): LineKind {
	const [first] = group as [FlowEdge];
	const target = nodes.get(first.to);
	if (target?.type === "decision" && target.by === "person") return "attention";
	if (target?.type === "end" && target.status === "failed") return "failure";
	if (group.every((edge) => FAILING.has(edge.outcome))) return "failure";
	if (main.has(first.from) && main.has(first.to)) return "main";
	if (loop && main.has(first.to)) return "main";
	if (target?.type === "end" && main.has(first.from)) return "spur";
	return "side";
}

function maxOf(group: readonly FlowEdge[]): number | null {
	const limits = group.flatMap((edge) =>
		edge.max === undefined ? [] : [edge.max],
	);
	return limits.length > 0 ? Math.max(...limits) : null;
}
