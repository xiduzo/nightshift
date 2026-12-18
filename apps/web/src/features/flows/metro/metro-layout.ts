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
	type CaptionText,
	captionBox,
	captionDetail,
	captionOf,
	endsAt,
	PILL,
	spanOf,
} from "./captions";
import { cutCorners, grow, lengthOf, loopPath } from "./geometry";
import { placeGhost, withGhosts } from "./ghosts";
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
import { nameRoom, placeNames } from "./names";
import {
	crossings,
	FLUSH,
	type Overhang,
	routeForward,
	type Stop,
} from "./routes";

const FAILING = new Set(["fail", "error", "timeout", "halted", "stopped"]);

export function metroLayout(
	given: Flow,
	traffic?: MetroTraffic,
	showGhosts = false,
): MetroMap {
	const extra = new Map<number, number>();
	const overhang = new Map<string, Overhang>();
	for (let pass = 0; ; pass++) {
		const { map, short, wide } = layoutOnce(
			given,
			traffic,
			showGhosts,
			extra,
			overhang,
		);
		const grew = [...wide].filter(([id, side]) => {
			const was = overhang.get(id) ?? FLUSH;
			return (
				side.left > was.left + 1 ||
				side.right > was.right + 1 ||
				side.up > was.up + 1 ||
				side.down > was.down + 1
			);
		});
		if ((short.size === 0 && grew.length === 0) || pass === 5) return map;
		for (const [gap, need] of short)
			extra.set(gap, (extra.get(gap) ?? 0) + Math.ceil(need / 2));
		for (const [id, side] of grew) {
			const was = overhang.get(id) ?? FLUSH;
			overhang.set(id, {
				left: Math.max(was.left, side.left),
				right: Math.max(was.right, side.right),
				up: Math.max(was.up, side.up),
				down: Math.max(was.down, side.down),
			});
		}
	}
}

function layoutOnce(
	given: Flow,
	traffic: MetroTraffic | undefined,
	showGhosts: boolean,
	extra: ReadonlyMap<number, number>,
	overhang: ReadonlyMap<string, Overhang>,
): {
	map: MetroMap;
	short: Map<number, number>;
	wide: Map<string, Overhang>;
} {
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
	const main = mainLine(flow, forward, tail, traffic, ghosts);
	const row = rows(flow, forward, main, col, traffic, ghosts);
	const xOf = (c: number) =>
		c * METRO.col +
		[...extra].reduce((sum, [gap, more]) => (gap < c ? sum + more : sum), 0);
	const fixed = new Map<string, Point>();
	const at = (id: string): Point =>
		fixed.get(id) ?? {
			x: xOf(col.get(id) ?? 0),
			y: (row.get(id) ?? 0) * METRO.row,
		};

	const drawn = flow.edges.filter((edge) => nodes.has(edge.to));
	const busiest = traffic
		? Math.max(1, ...drawn.map((edge) => traffic.edges.get(edge.id) ?? 0))
		: 1;
	const leaving = groupBy(drawn, (edge) => edge.from);
	const twins = groupBy(drawn, (edge) => `${edge.from}\u0000${edge.to}`);
	const lines: MetroLine[] = drawn.map((edge) => {
		const runs = traffic ? (traffic.edges.get(edge.id) ?? 0) : null;
		const kind = kindOf(edge, nodes, main);
		const source = nodes.get(edge.from);
		return {
			id: edge.id,
			from: edge.from,
			to: edge.to,
			edge,
			kind,
			color:
				(source ? outcomeColor(source, edge.outcome) : null) ??
				MEANING_COLOR[kind],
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
			max: edge.max ?? null,
			length: 0,
			loop: back.has(edge.id),
			ghost: ghosts.has(edge.to),
		};
	});

	const loose = new Set([...ghosts.keys()].filter((id) => !row.has(id)));
	const stops: Stop[] = flow.nodes
		.filter((node) => !loose.has(node.id))
		.map((node) => ({ ...at(node.id), near: ghosts.has(node.id) ? 20 : 34 }));
	const routed: Point[][] = [];
	const reach = (line: MetroLine) =>
		(line.kind === "usual" ? 0 : 1e6) +
		Math.abs(at(line.to).x - at(line.from).x) +
		Math.abs(at(line.to).y - at(line.from).y);
	const ahead = lines
		.filter((each) => !each.loop && !loose.has(each.to))
		.sort((a, b) => reach(a) - reach(b));
	const route = (line: MetroLine, others: readonly Point[][]) =>
		routeForward(at(line.from), at(line.to), stops, others, {
			from: overhang.get(line.from) ?? FLUSH,
			to: overhang.get(line.to) ?? FLUSH,
		}).points;
	for (const line of ahead) {
		line.points = route(line, routed);
		routed.push(line.points);
	}
	ahead.forEach((line, i) => {
		const others = ahead
			.filter((other) => other !== line)
			.map((other) => other.points);
		if (crossings(line.points, others).tight === 0) return;
		line.points = route(line, others);
		routed[i] = line.points;
	});
	for (const line of lines.filter((each) => loose.has(each.to))) {
		const spot = placeGhost(
			at(line.from),
			overhang.get(line.from) ?? FLUSH,
			stops,
			routed,
			nameRoom(line.edge.outcome),
		);
		fixed.set(line.to, spot.at);
		col.set(line.to, (col.get(line.from) ?? 0) + 0.5);
		row.set(line.to, spot.at.y / METRO.row);
		line.points = spot.points;
		routed.push(spot.points);
		stops.push({ ...spot.at, near: 20 });
	}
	const stationPoints = flow.nodes.map((node) => ({
		...at(node.id),
		dashed: ghosts.has(node.id),
	}));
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
		const visits = traffic ? (traffic.nodes.get(node.id) ?? 0) : null;
		const text: CaptionText = {
			name: nameOf(node),
			detail: ghost
				? ""
				: captionDetail(node, visits, traffic?.costs.get(node.id)),
		};
		const caption = captionOf(
			{ span, shape, upright, at: point },
			text,
			ends,
			lines,
			taken,
		);
		if (!ghost) taken.push(captionBox({ caption, span, at: point }, text));
		return {
			node,
			at: point,
			col: col.get(node.id) ?? 0,
			row: row.get(node.id) ?? 0,
			shape,
			onMain: main.has(node.id),
			visits,
			detail: text.detail,
			span,
			upright,
			caption,
			ghost,
		};
	});

	const boxes = taken;
	const named = new Map<MetroLine, string>();
	const said = new Set<string>();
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
		const twinned =
			(twins.get(`${line.from}\u0000${line.to}`)?.length ?? 0) > 1;
		if (!line.loop && !peelsOff && !choosesGhost && !twinned) continue;
		const outcome = line.edge.outcome;
		if (said.has(`${line.from}\u0000${outcome}`)) continue;
		said.add(`${line.from}\u0000${outcome}`);
		named.set(line, line.runs ? `${outcome} · ${line.runs}×` : outcome);
	}
	const short = new Map<number, number>();
	for (const { line, need } of placeNames(lines, named, {
		stations: boxes.slice(0, placed.length),
		captions: boxes.slice(placed.length),
	})) {
		if (line.loop || line.ghost) continue;
		const gap = col.get(line.from) ?? 0;
		short.set(gap, Math.max(short.get(gap) ?? 0, need));
	}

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
	const map: MetroMap = {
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
	const wide = new Map(
		stations.map((s): [string, Overhang] => [
			s.node.id,
			{
				left: beyond(s.at.x - s.span.x0),
				right: beyond(s.span.x1 - s.at.x),
				up: beyond(s.at.y - s.span.y0),
				down: beyond(s.span.y1 - s.at.y),
			},
		]),
	);
	return { map, short, wide };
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

function beyond(extent: number): number {
	return extent > 1 ? extent + PILL : 0;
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
	ghosts: ReadonlyMap<string, Ghost>,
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
	const finishes = new Set(
		flow.nodes
			.filter(
				(node) =>
					node.type === "end" &&
					node.status !== "failed" &&
					!ghosts.has(node.id),
			)
			.map((node) => node.id),
	);
	for (let grew = true; grew; ) {
		grew = false;
		for (const edge of forward)
			if (finishes.has(edge.to) && !finishes.has(edge.from)) {
				finishes.add(edge.from);
				grew = true;
			}
	}
	const main = new Set<string>([flow.start]);
	let current = flow.start;
	for (;;) {
		const options = outgoing.get(current) ?? [];
		const ends = (edge: FlowEdge) => (finishes.has(edge.to) ? 1 : 0);
		const next = traffic
			? best(
					options,
					(edge) =>
						(traffic.edges.get(edge.id) ?? 0) * 1000 + (tail.get(edge.to) ?? 0),
				)
			: best(
					options.filter(usual),
					(edge) => ends(edge) * 1e6 - (order.get(edge.id) ?? 0),
				);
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
	const rest = flow.nodes
		.filter((node) => !main.has(node.id) && !ghosts.has(node.id))
		.sort((a, b) => (col.get(a.id) ?? 0) - (col.get(b.id) ?? 0));
	const free = (c: number, r: number) => !taken.has(cell(c, r));
	const ends = new Set(
		flow.nodes.filter((node) => node.type === "end").map((node) => node.id),
	);
	for (const node of rest) {
		placeRow(
			node.id,
			(incoming.get(node.id) ?? []).filter((edge) => row.has(edge.from)),
		);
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
			prefer ??
			(lanes()
				.sort((a, b) =>
					ends.has(id)
						? Math.abs(a - parentRow) - Math.abs(b - parentRow) || b - a
						: a - b,
				)
				.find((lane) => clear(lane)) as number);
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
