import { describe, expect, test } from "bun:test";
import { type Flow, flowSchema, newFlow } from "@nightshift/flows";
import { afterStation } from "./after";
import { captionBox, captionWidth, PILL } from "./captions";
import { chevronStops, cutCorners, segmentHitsBox } from "./geometry";
import { placeGhost } from "./ghosts";
import { metroLayout } from "./metro-layout";
import { METRO, type Point } from "./metro-model";

const at = { x: 0, y: 0 };
const command = (id: string) => ({
	id,
	type: "command",
	command: "true",
	position: at,
});
const end = (id: string, status: "done" | "failed" | "nothing-to-do") => ({
	id,
	type: "end",
	status,
	position: at,
});
const gate = (id: string) => ({
	id,
	type: "decision",
	by: "person",
	prompt: "Merge?",
	options: [{ name: "yes" }, { name: "no" }],
	position: at,
});
const edge = (from: string, outcome: string, to: string) => ({
	id: `${from}-${outcome}-${to}`,
	from,
	outcome,
	to,
});

function flowOf(nodes: object[], edges: object[], start = "list"): Flow {
	return flowSchema.parse({ ...newFlow(), start, nodes, edges });
}

const renovate = flowOf(
	[
		command("list"),
		command("take"),
		command("review"),
		command("fix"),
		command("merge"),
		end("none", "nothing-to-do"),
		end("report", "done"),
	],
	[
		edge("list", "pass", "take"),
		edge("list", "fail", "none"),
		edge("take", "pass", "review"),
		edge("review", "pass", "merge"),
		edge("review", "fail", "fix"),
		edge("fix", "pass", "merge"),
		edge("merge", "pass", "take"),
		edge("take", "fail", "report"),
	],
);

function station(map: ReturnType<typeof metroLayout>, id: string) {
	const found = map.stations.find((s) => s.node.id === id);
	if (!found) throw new Error(`no station ${id}`);
	return found;
}

describe("metroLayout", () => {
	test("puts the first outcome of each step on one straight line", () => {
		const map = metroLayout(renovate);
		const main = ["list", "take", "review", "merge"];
		const ys = main.map((id) => station(map, id).at.y);
		expect(new Set(ys).size).toBe(1);
		expect(main.every((id) => station(map, id).onMain)).toBe(true);
		expect(station(map, "fix").onMain).toBe(false);
	});

	test("the main line never runs into a Gate", () => {
		const flow = flowOf(
			[command("list"), gate("ask"), end("report", "done")],
			[edge("list", "pass", "ask"), edge("ask", "yes", "report")],
		);
		expect(station(metroLayout(flow), "ask").onMain).toBe(false);
	});

	test("a dead end peels off at 45 degrees and ends on a row of its own", () => {
		const map = metroLayout(renovate);
		expect(station(map, "none").at.y).toBeGreaterThan(
			station(map, "list").at.y,
		);
		const [a, b, c] = lineOf(map, "list", "none").points;
		expect(b?.y).toBeCloseTo(a?.y ?? 0, 5);
		expect(Math.abs((c?.x ?? 0) - (b?.x ?? 0))).toBeCloseTo(
			Math.abs((c?.y ?? 0) - (b?.y ?? 0)),
			5,
		);
	});

	test("draws a route back as a loop on the main line", () => {
		const map = metroLayout(renovate);
		const back = map.lines.find((line) => line.from === "merge");
		expect(back?.loop).toBe(true);
		expect(back?.kind).toBe("usual");
	});

	test("the busiest route becomes the main line", () => {
		const traffic = {
			runs: 10,
			edges: new Map([
				["list-pass-take", 10],
				["take-pass-review", 10],
				["review-pass-merge", 9],
				["review-fail-fix", 1],
				["fix-pass-merge", 1],
			]),
			nodes: new Map<string, number>(),
		};
		const map = metroLayout(renovate, traffic);
		expect(station(map, "fix").onMain).toBe(false);
		expect(station(map, "merge").onMain).toBe(true);
		const busy = map.lines.find(
			(line) => line.from === "review" && line.to === "merge",
		);
		const quiet = map.lines.find(
			(line) => line.from === "review" && line.to === "fix",
		);
		expect(busy?.width ?? 0).toBeGreaterThan(quiet?.width ?? 0);
	});

	test("a route to a Gate stands out", () => {
		const flow = flowOf(
			[command("list"), gate("ask"), end("report", "done")],
			[
				edge("list", "fail", "ask"),
				edge("list", "pass", "report"),
				edge("ask", "yes", "report"),
			],
		);
		const map = metroLayout(flow);
		expect(map.lines.find((line) => line.to === "ask")?.kind).toBe("you");
	});

	test("every station lies inside the map", () => {
		const map = metroLayout(renovate);
		for (const s of map.stations) {
			expect(s.at.y).toBeGreaterThan(0);
			expect(s.at.y).toBeLessThan(map.height);
			expect(s.at.x).toBeLessThan(map.width);
		}
	});
});

const lineOf = (
	map: ReturnType<typeof metroLayout>,
	from: string,
	to: string,
) => {
	const found = map.lines.find((l) => l.from === from && l.to === to);
	if (!found) throw new Error(`no line ${from} → ${to}`);
	return found;
};

describe("the rules of busy city maps", () => {
	const band = flowOf(
		[
			command("list"),
			command("take"),
			command("review"),
			command("merge"),
			command("fix"),
			end("report", "done"),
		],
		[
			edge("list", "pass", "take"),
			edge("take", "pass", "review"),
			edge("review", "pass", "merge"),
			edge("review", "fail", "fix"),
			edge("merge", "pass", "take"),
			edge("fix", "pass", "take"),
			edge("list", "fail", "report"),
		],
	);

	test("branches hang below the line and loops run above it", () => {
		const map = metroLayout(band);
		const main = station(map, "review").at.y;
		expect(station(map, "fix").at.y).toBeGreaterThan(main);
		const loop = lineOf(map, "merge", "take");
		expect(Math.min(...loop.points.map((p) => p.y))).toBeLessThan(main);
	});

	test("the shorter loop runs inside the longer one", () => {
		const map = metroLayout(band);
		const short = lineOf(map, "merge", "take");
		const long = lineOf(map, "fix", "take");
		const level = (line: typeof short) =>
			Math.min(...line.points.map((p) => p.y));
		expect(level(long)).toBeLessThan(level(short));
		expect(long.points.at(-1)?.x).toBeLessThan(short.points.at(-1)?.x ?? 0);
	});

	test("a loop from below the line climbs where nothing is in its way", () => {
		const map = metroLayout(band);
		const climb = lineOf(map, "fix", "take").points[1];
		expect(climb?.x).toBeGreaterThan(station(map, "merge").at.x);
	});

	test("a station where several lines stop is as wide as them", () => {
		const map = metroLayout(band);
		const take = station(map, "take");
		expect(take.span.x1 - take.span.x0).toBeGreaterThan(0);
		const report = station(map, "report");
		expect(report.span.x1 - report.span.x0).toBe(0);
	});

	test("every corner is a 45 degree cut", () => {
		const cut = cutCorners(
			[
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
				{ x: 100, y: 100 },
			],
			[10],
		);
		const [, a, b] = cut;
		expect(Math.abs((b?.x ?? 0) - (a?.x ?? 0))).toBe(
			Math.abs((b?.y ?? 0) - (a?.y ?? 0)),
		);
	});

	test("a line that peels off carries its outcome, the straight line does not", () => {
		const map = metroLayout(renovate);
		expect(lineOf(map, "review", "fix").name?.text).toBe("fail");
		expect(lineOf(map, "list", "none").name?.text).toBe("fail");
		expect(lineOf(map, "review", "merge").name).toBeNull();
		expect(lineOf(map, "fix", "merge").name).toBeNull();
	});

	test("a line that goes back carries its outcome", () => {
		const map = metroLayout(renovate);
		expect(lineOf(map, "merge", "take").name?.text).toBe("pass");
	});

	test("colour says what a line means", () => {
		const map = metroLayout(renovate);
		expect(lineOf(map, "review", "merge").color).toBe("green");
		expect(lineOf(map, "review", "fix").color).toBe("violet");
		expect(lineOf(map, "list", "none").color).toBe("gray");
		const asks = metroLayout(
			flowOf(
				[command("list"), gate("ask"), end("report", "done")],
				[edge("list", "fail", "ask"), edge("list", "pass", "report")],
			),
		);
		expect(lineOf(asks, "list", "ask").color).toBe("orange");
	});

	test("a colour set on the outcome wins", () => {
		const flow = flowOf(
			[
				command("list"),
				{
					...gate("ask"),
					options: [{ name: "yes", color: "pink" }, { name: "no" }],
				},
				end("report", "done"),
			],
			[
				edge("list", "pass", "ask"),
				edge("ask", "yes", "report"),
				edge("ask", "no", "list"),
			],
		);
		const map = metroLayout(flow);
		expect(lineOf(map, "ask", "report").color).toBe("pink");
		expect(lineOf(map, "ask", "list").color).toBe("orange");
	});

	test("a station name keeps clear of every line", () => {
		const map = metroLayout(renovate, undefined, true);
		for (const s of map.stations) {
			if (s.ghost) continue;
			const box = captionBox(s, captionWidth(s.node.id));
			for (const line of map.lines) {
				const points = cutCorners(line.points, line.cuts);
				const hits = points.some((b, i) => {
					const a = points[i - 1];
					return a !== undefined && segmentHitsBox(a, b, box);
				});
				expect(hits).toBe(false);
			}
		}
	});
});

describe("pointing at a station", () => {
	test("lights what can come after it", () => {
		const map = metroLayout(renovate);
		const after = afterStation(map, "review");
		expect(after.stations.has("fix")).toBe(true);
		expect(after.stations.has("merge")).toBe(true);
		expect(after.stations.has("list")).toBe(false);
		expect(after.stations.has("none")).toBe(false);
		expect(after.lines.has(lineOf(map, "merge", "take").id)).toBe(true);
	});

	test("counts the ways a run can still end, also after going back", () => {
		const map = metroLayout(renovate);
		expect(afterStation(map, "list").ends).toBe(2);
		expect(afterStation(map, "review").ends).toBe(1);
	});
});

describe("parallel tracks", () => {
	const retry = flowOf(
		[command("list"), command("wait"), command("take"), end("report", "done")],
		[
			edge("list", "pass", "take"),
			edge("list", "fail", "wait"),
			edge("wait", "pass", "list"),
			edge("take", "pass", "report"),
		],
	);

	test("a route down and its route back run side by side", () => {
		const map = metroLayout(retry);
		const down = map.lines.find(
			(line) => line.from === "list" && line.to === "wait",
		);
		const back = map.lines.find(
			(line) => line.from === "wait" && line.to === "list",
		);
		expect(down?.points[0]?.x).not.toBe(back?.points[0]?.x);
	});

	test("loops that share a station's column keep their own track", () => {
		const map = metroLayout(renovate);
		const into = map.lines.filter((line) => line.loop && line.to === "take");
		const out = map.lines.filter((line) => line.loop && line.from === "take");
		const xs = [
			...into.map((line) => line.points.at(-1)?.x),
			...out.map((line) => line.points[0]?.x),
		];
		expect(new Set(xs).size).toBe(xs.length);
	});
});

describe("chevronStops", () => {
	test("chevrons sit one step apart along the whole line", () => {
		const stops = chevronStops(100, 20);
		expect(stops).toEqual([10, 30, 50, 70]);
	});

	test("a line too short for one step has no chevrons", () => {
		expect(chevronStops(15, 20)).toEqual([]);
	});
});

describe("dashed stations for outcomes with no line yet", () => {
	const open = flowOf(
		[command("list"), command("take"), end("report", "done")],
		[edge("list", "pass", "take"), edge("list", "fail", "report")],
	);
	const ghostsOf = (flow: Flow) =>
		metroLayout(flow, undefined, true).stations.flatMap((station) =>
			station.ghost ? [{ ...station.ghost, row: station.row }] : [],
		);

	test("every outcome with no line gets one, named on its track", () => {
		const map = metroLayout(open, undefined, true);
		const [pass, fail] = ghostsOf(open);
		expect(pass).toEqual({ from: "take", outcome: "pass", row: 0 });
		expect(fail?.outcome).toBe("fail");
		expect(fail?.row).toBeGreaterThan(0);
		const names = map.lines
			.filter((line) => line.ghost)
			.map((line) => line.name?.text);
		expect(names).toEqual(["pass", "fail"]);
	});

	test("a dashed station never lands on another station", () => {
		const taken = { x: 0, y: METRO.row, near: 20 };
		const walls = [-0.5, 0.5, 1, 1.5].map((c) => [
			{ x: c * METRO.col, y: -METRO.row },
			{ x: c * METRO.col, y: 4 * METRO.row },
		]);
		const spot = placeGhost({ x: 0, y: 0 }, [taken], walls);
		expect(
			Math.hypot(spot.at.x - taken.x, spot.at.y - taken.y),
		).toBeGreaterThanOrEqual(METRO.row / 2);
	});

	test("the usual way goes on along the main line to its dashed station", () => {
		const next = metroLayout(open, undefined, true).stations.find(
			(station) => station.ghost?.outcome === "pass",
		);
		expect(next?.onMain).toBe(true);
		expect(next?.shape).toBe("ghost");
	});

	test("a map that only shows the flow has none", () => {
		expect(metroLayout(open).stations.some((s) => s.ghost)).toBe(false);
	});

	test("they do not count as ways to end", () => {
		const map = metroLayout(open, undefined, true);
		expect(afterStation(map, "list").ends).toBe(1);
	});
});

describe("the rules of a clean route map", () => {
	const fan = flowOf(
		[
			command("list"),
			command("split"),
			command("a"),
			command("b"),
			command("c"),
			command("join"),
			end("report", "done"),
		],
		[
			edge("list", "pass", "split"),
			edge("split", "pass", "join"),
			edge("split", "pass", "a"),
			edge("split", "pass", "b"),
			edge("split", "pass", "c"),
			edge("a", "pass", "join"),
			edge("b", "pass", "join"),
			edge("c", "pass", "join"),
			edge("join", "pass", "report"),
			edge("join", "fail", "list"),
		],
	);
	const maps = [fan, renovate].map((flow) =>
		metroLayout(flow, undefined, true),
	);
	const pieces = (line: ReturnType<typeof metroLayout>["lines"][number]) => {
		const points = cutCorners(line.points, line.cuts);
		return points.slice(1).map((b, i) => [points[i] as Point, b] as const);
	};

	test("every piece of a line is straight or at 45 degrees", () => {
		for (const map of maps)
			for (const line of map.lines)
				for (const [a, b] of pieces(line)) {
					const dx = Math.abs(b.x - a.x);
					const dy = Math.abs(b.y - a.y);
					expect(dx < 0.01 || dy < 0.01 || Math.abs(dx - dy) < 0.01).toBe(true);
				}
	});

	test("two lines never run on top of each other", () => {
		for (const map of maps) {
			const all = map.lines.flatMap((line) =>
				line.points.slice(1).map((b, i) => ({
					line,
					a: line.points[i] as Point,
					b,
				})),
			);
			for (const one of all)
				for (const two of all) {
					if (one.line === two.line) continue;
					const d1 = { x: one.b.x - one.a.x, y: one.b.y - one.a.y };
					const d2 = { x: two.b.x - two.a.x, y: two.b.y - two.a.y };
					const parallel = Math.abs(d1.x * d2.y - d1.y * d2.x) < 0.01;
					const length = Math.hypot(d1.x, d1.y);
					const apart =
						Math.abs((two.a.x - one.a.x) * d1.y - (two.a.y - one.a.y) * d1.x) /
						length;
					if (!parallel || apart > 0.5) continue;
					const along = (p: Point) =>
						((p.x - one.a.x) * d1.x + (p.y - one.a.y) * d1.y) / length;
					const [s0, s1] = [along(two.a), along(two.b)].sort((x, y) => x - y);
					expect(Math.min(length, s1 ?? 0) - Math.max(0, s0 ?? 0)).toBeLessThan(
						1,
					);
				}
		}
	});

	test("tracks that run side by side touch, with no empty track between", () => {
		const map = maps[0] as ReturnType<typeof metroLayout>;
		const ys = map.lines
			.filter((line) => line.to === "join")
			.map((line) => line.points.at(-1)?.y ?? 0)
			.sort((a, b) => a - b);
		const steps = ys.slice(1).map((y, i) => y - (ys[i] ?? 0));
		const gap = METRO.minWidth + 2 + METRO.seam;
		for (const step of steps) expect(step).toBeCloseTo(gap, 5);
	});

	test("lines from one station leave on a straight stub and peel off together", () => {
		const map = maps[0] as ReturnType<typeof metroLayout>;
		const branches = ["a", "b", "c"].map((id) => lineOf(map, "split", id));
		for (const line of branches) {
			const [first, second, third] = line.points as [Point, Point, Point];
			expect(second.y).toBeCloseTo(first.y, 5);
			expect(Math.abs(second.x - first.x)).toBeGreaterThan(METRO.stub - 10);
			expect(Math.abs(third.x - second.x)).toBeCloseTo(
				Math.abs(third.y - second.y),
				5,
			);
		}
	});

	test("two outcomes between the same stations get a line each", () => {
		const twin = flowOf(
			[command("list"), command("fix"), end("report", "done")],
			[
				edge("list", "pass", "report"),
				edge("list", "fail", "fix"),
				edge("list", "skip", "fix"),
				edge("fix", "pass", "report"),
			],
		);
		const map = metroLayout(twin);
		const both = map.lines.filter(
			(line) => line.from === "list" && line.to === "fix",
		);
		expect(both.map((line) => line.name?.text).sort()).toEqual([
			"fail",
			"skip",
		]);
		const [one, two] = both;
		expect(one?.points).not.toEqual(two?.points);
	});

	test("two lines that never part keep their side all the way", () => {
		const climb = flowOf(
			[
				command("list"),
				command("check"),
				command("look"),
				command("fix"),
				end("report", "done"),
			],
			[
				edge("list", "pass", "check"),
				edge("check", "pass", "report"),
				edge("list", "odd", "look"),
				edge("look", "pass", "report"),
				edge("list", "fail", "fix"),
				edge("fix", "pass", "report"),
				edge("fix", "retry", "report"),
			],
		);
		const map = metroLayout(climb);
		const [one, two] = map.lines.filter((line) => line.from === "fix");
		const pieces = (line: typeof one) =>
			(line?.points ?? []).slice(1).map((b, i) => [line?.points[i], b]);
		const turn = (a: Point, b: Point, c: Point) =>
			Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
		const crossings = pieces(one).filter(([a, b]) =>
			pieces(two).some(
				([c, d]) =>
					a &&
					b &&
					c &&
					d &&
					turn(a, b, c) * turn(a, b, d) < 0 &&
					turn(c, d, a) * turn(c, d, b) < 0,
			),
		);
		expect(crossings).toEqual([]);
	});

	test("an outcome name keeps clear of every station", () => {
		for (const map of maps)
			for (const line of map.lines) {
				if (!line.name) continue;
				for (const station of map.stations) {
					const { span } = station;
					const inside =
						line.name.x > span.x0 - PILL &&
						line.name.x < span.x1 + PILL &&
						line.name.y > span.y0 - PILL &&
						line.name.y < span.y1 + PILL;
					expect(inside).toBe(false);
				}
			}
	});
});
