import {
	type Flow,
	type FlowEdge,
	type FlowNode,
	type OutcomeColor,
	outcomeColor,
	standInOutcomes,
} from "@nightshift/flows";
import { bandGap, bundle } from "./bundles";
import {
	captionBox,
	captionOf,
	captionWidth,
	endsAt,
	PILL,
	spanOf,
} from "./captions";
import { cutCorners, lengthOf, loopPath } from "./geometry";
import { withGhosts } from "./ghosts";
import { planLoops } from "./loops";
import {
	type Box,
	type Ghost,
	type LineKind,
	METRO,
	type MetroLine,
	type MetroMap,
	type MetroStation,
	type MetroTraffic,
	type Point,
	type StationShape,
} from "./metro-model";
import { placeNames } from "./names";
import { routeForward } from "./routes";

const FAILING = new Set(["fail", "error", "timeout", "halted", "stopped"]);

export function metroLayout(
	given: Flow,
	traffic?: MetroTraffic,
	showGhosts = false,
): MetroMap {
	const { flow, ghosts } = showGhosts
		? withGhosts(given)
		: { flow: given, ghosts: new Map<string, Ghost>() };
	const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
	const outgoing = groupBy(flow.edges, (edge) => edge.from);
	const back = backEdges(flow, outgoing);
	const forward = flow.edges.filter(
		(edge) => !back.has(edge.id) && nodes.has(edge.to),
	);
	const col = ranks(flow, forward);
	const tail = longestTail(flow, forward, col);
	const main = mainLine(flow, forward, tail, traffic);
	const row = rows(flow, forward, main, col, traffic, ghosts);
	const at = (id: string): Point => ({
		x: (col.get(id) ?? 0) * METRO.col,
		y: (row.get(id) ?? 0) * METRO.row,
	});

	const merged = mergeEdges(flow.edges.filter((edge) => nodes.has(edge.to)));
	const busiest = traffic
		? Math.max(1, ...merged.map((group) => runsOf(group, traffic)))
		: 1;
	const leaving = groupBy(merged, (group) => (group[0] as FlowEdge).from);
	const lines: MetroLine[] = merged.map((group) => {
		const [first] = group as [FlowEdge, ...FlowEdge[]];
		const runs = traffic ? runsOf(group, traffic) : null;
		const kind = kindOf(first, nodes, main);
		const source = nodes.get(first.from);
		return {
			id: group.map((edge) => edge.id).join("+"),
			from: first.from,
			to: first.to,
			edges: group,
			kind,
			color:
				group
					.map((edge) => (source ? outcomeColor(source, edge.outcome) : null))
					.find((color) => color) ?? MEANING_COLOR[kind],
			points: [],
			cuts: [],
			runs,
			width:
				runs === null
					? METRO.minWidth + 2
					: runs === 0
						? 2
						: METRO.minWidth +
							(METRO.maxWidth - METRO.minWidth) * Math.sqrt(runs / busiest),
			name: null,
			max: maxOf(group),
			length: 0,
			loop: group.some((edge) => back.has(edge.id)),
			ghost: ghosts.has(first.to),
		};
	});

	const stationPoints = flow.nodes.map((node) => at(node.id));
	const stops = flow.nodes.map((node) => ({
		...at(node.id),
		near: ghosts.has(node.id) ? 20 : 34,
	}));
	const routed: Point[][] = [];
	const reach = (line: MetroLine) =>
		(line.kind === "usual" ? 0 : 1e6) +
		Math.abs(at(line.to).x - at(line.from).x) +
		Math.abs(at(line.to).y - at(line.from).y);
	for (const line of lines
		.filter((each) => !each.loop)
		.sort((a, b) => reach(a) - reach(b))) {
		line.points = routeForward(at(line.from), at(line.to), stops, routed);
		routed.push(line.points);
	}
	const gap = bandGap(lines);
	const loops = lines.filter((line) => line.loop);
	const plans = planLoops(
		loops
			.filter((line) => at(line.from).x !== at(line.to).x)
			.map((line) => ({ key: line.id, from: at(line.from), to: at(line.to) })),
		stationPoints,
		lines.filter((line) => !line.loop).map((line) => line.points),
		gap,
	);
	for (const line of loops) {
		const plan = plans.get(line.id);
		line.points = plan
			? loopPath(at(line.from), at(line.to), plan.climb, plan.level)
			: [at(line.from), at(line.to)];
		line.cuts = line.points.slice(2).map(() => plan?.cut ?? METRO.turn);
	}
	bundle(lines);

	const placed = flow.nodes.map((node) => {
		const point = at(node.id);
		const ends = endsAt(node.id, lines);
		const ghost = ghosts.get(node.id) ?? null;
		const shape: StationShape = ghost
			? "ghost"
			: shapeOf(node, node.id === flow.start);
		const span = spanOf(point, ends);
		const upright = ends.some((end) => Math.abs(end.next.y - end.at.y) < 1);
		return { node, point, ends, ghost, shape, span, upright };
	});
	const taken: Box[] = placed.map((station) => grow(station.span, PILL));
	const stations: MetroStation[] = placed.map((station) => {
		const { node, point, ends, ghost, shape, span, upright } = station;
		const caption = captionOf(
			{ span, shape, upright, at: point },
			nameOf(node),
			ends,
			lines,
			taken,
		);
		if (!ghost)
			taken.push(
				captionBox({ caption, span, at: point }, captionWidth(nameOf(node))),
			);
		return {
			node,
			at: point,
			col: col.get(node.id) ?? 0,
			row: row.get(node.id) ?? 0,
			shape,
			onMain: main.has(node.id),
			visits: traffic ? (traffic.nodes.get(node.id) ?? 0) : null,
			span,
			upright,
			caption,
			ghost,
		};
	});

	const boxes = taken;
	const named = new Map<MetroLine, string>();
	const ends = new Set(
		flow.nodes.filter((node) => node.type === "end").map((node) => node.id),
	);
	for (const line of lines) {
		const peelsOff =
			(leaving.get(line.from)?.length ?? 0) > 1 &&
			!(main.has(line.from) && main.has(line.to)) &&
			!(ends.has(line.to) && at(line.from).x === at(line.to).x);
		const giver = nodes.get(line.from);
		const choosesGhost =
			line.ghost &&
			giver !== undefined &&
			new Set(standInOutcomes(giver)).size > 1;
		if (!line.loop && !peelsOff && !choosesGhost) continue;
		named.set(
			line,
			[...new Set(line.edges.map((edge) => edge.outcome))].join(" / "),
		);
	}
	placeNames(lines, named, boxes);

	const xs = [
		...boxes.flatMap((box) => [box.x0, box.x1]),
		...lines.flatMap((line) => line.points.map((p) => p.x)),
	];
	const ys = [
		...boxes.flatMap((box) => [box.y0, box.y1]),
		...lines.flatMap((line) => line.points.map((p) => p.y)),
	];
	const minX = Math.min(...xs) - MARGIN;
	const minY = Math.min(...ys) - MARGIN;
	const shift = (p: Point): Point => ({ x: p.x - minX, y: p.y - minY });
	return {
		stations: stations.map((s) => ({
			...s,
			at: shift(s.at),
			span: {
				x0: s.span.x0 - minX,
				y0: s.span.y0 - minY,
				x1: s.span.x1 - minX,
				y1: s.span.y1 - minY,
			},
			caption: { ...s.caption, x: s.caption.x - minX },
		})),
		lines: lines.map((line) => ({
			...line,
			points: line.points.map(shift),
			name: line.name ? { ...line.name, ...shift(line.name) } : null,
			length: lengthOf(cutCorners(line.points, line.cuts)),
		})),
		width: Math.max(...xs) + MARGIN - minX,
		height: Math.max(...ys) + MARGIN - minY,
	};
}

const MARGIN = 40;

function nameOf(node: FlowNode): string {
	return node.label?.trim() || node.id;
}

const MEANING_COLOR: Record<LineKind, OutcomeColor> = {
	usual: "green",
	fixing: "violet",
	you: "orange",
	ends: "gray",
};

function grow(box: Box, by: number): Box {
	return {
		x0: box.x0 - by,
		y0: box.y0 - by,
		x1: box.x1 + by,
		y1: box.y1 + by,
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
	ghosts: ReadonlyMap<string, Ghost>,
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
		.sort(
			(a, b) =>
				Number(ghosts.has(a.id)) - Number(ghosts.has(b.id)) ||
				(col.get(a.id) ?? 0) - (col.get(b.id) ?? 0),
		);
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
			ghosts.has(node.id) &&
			from !== null &&
			parentRow === 0 &&
			into.length === 1 &&
			(outgoing.get(node.id) ?? []).length === 0;
		const under = from ? (col.get(from.from) ?? 0) : 0;
		if (isSpur && free(under, 1) && !passed.has(cell(under, 1))) {
			col.set(node.id, under);
			row.set(node.id, 1);
			taken.add(cell(under, 1));
			continue;
		}
		placeRow(node.id, into);
	}
	return row;

	function placeRow(id: string, into: readonly FlowEdge[]) {
		const from = best(into, (edge) =>
			traffic ? (traffic.edges.get(edge.id) ?? 0) : 0,
		);
		const parentRow = from ? (row.get(from.from) ?? 0) : 0;
		const c = col.get(id) ?? 0;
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
		row.set(id, r);
		taken.add(cell(c, r));
		for (const start of starts)
			for (let k = start + 1; k < c; k++) passed.add(cell(k, r));
	}
}

function lanes(): number[] {
	const out: number[] = [];
	for (let i = 1; i <= 40; i++) out.push(i);
	return out;
}

function shapeOf(node: FlowNode, isStart: boolean): StationShape {
	if (isStart) return "start";
	if (node.type === "end") return "end";
	if (node.type === "decision") return "choice";
	if (node.type === "call") return "ring";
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
	edge: FlowEdge,
	nodes: ReadonlyMap<string, FlowNode>,
	main: ReadonlySet<string>,
): LineKind {
	const source = nodes.get(edge.from);
	const target = nodes.get(edge.to);
	if (main.has(edge.from) && main.has(edge.to)) return "usual";
	if (target?.type === "end") return "ends";
	const asks = (node: FlowNode | undefined) =>
		node?.type === "decision" && node.by === "person";
	if (asks(source) || asks(target)) return "you";
	return "fixing";
}

function maxOf(group: readonly FlowEdge[]): number | null {
	const limits = group.flatMap((edge) =>
		edge.max === undefined ? [] : [edge.max],
	);
	return limits.length > 0 ? Math.max(...limits) : null;
}
