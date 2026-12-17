import { describe, expect, test } from "bun:test";
import { PILL } from "./captions";
import { cutCorners, distanceToBox, distanceToSegment, grow } from "./geometry";
import { metroLayout } from "./metro-layout";
import { METRO, type Point } from "./metro-model";
import { nameWidth } from "./names";
import {
	command,
	edge,
	end,
	flowOf,
	lineOf,
	renovate,
	station,
} from "./test-support";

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
	const reviews = flowOf(
		[
			command("list"),
			command("fe"),
			command("ux"),
			command("ui"),
			command("all"),
			end("report", "done"),
		],
		[
			edge("list", "pass", "fe"),
			edge("fe", "pass", "ux"),
			edge("fe", "skip", "all"),
			edge("fe", "review", "ui"),
			edge("ux", "pass", "all"),
			edge("ux", "changes", "all"),
			edge("ui", "pass", "all"),
			edge("ui", "changes", "all"),
			edge("all", "pass", "report"),
		],
	);
	const widened = flowOf(
		[
			command("list"),
			command("write"),
			command("side"),
			command("join"),
			end("report", "done"),
		],
		[
			edge("list", "found", "write"),
			edge("list", "none", "write"),
			edge("list", "unavailable", "write"),
			edge("list", "failed", "write"),
			edge("list", "odd", "side"),
			edge("write", "pass", "join"),
			edge("side", "pass", "join"),
			edge("side", "retry", "join"),
			edge("join", "pass", "report"),
		],
	);
	const climbs = flowOf(
		[
			command("list"),
			command("mid"),
			command("start"),
			command("write"),
			end("report", "done"),
		],
		[
			edge("list", "pass", "mid"),
			edge("list", "fail", "start"),
			edge("mid", "found", "write"),
			edge("mid", "none", "write"),
			edge("mid", "unavailable", "write"),
			edge("mid", "failed", "write"),
			edge("start", "started", "write"),
			edge("start", "not-built", "write"),
			edge("start", "failed", "write"),
			edge("write", "pass", "report"),
		],
	);
	const hub = flowOf(
		[
			command("collect"),
			command("prepare"),
			command("write"),
			command("where"),
			command("capture"),
			command("local"),
			command("draft"),
			command("review"),
			command("publish"),
			end("done", "done"),
		],
		[
			edge("collect", "ready", "write"),
			edge("collect", "ask", "prepare"),
			edge("prepare", "started", "write"),
			edge("prepare", "not-built", "write"),
			edge("prepare", "failed", "write"),
			edge("write", "capture", "where"),
			edge("write", "written", "draft"),
			edge("where", "live", "capture"),
			edge("where", "local", "local"),
			edge("capture", "taken", "write"),
			edge("capture", "broken", "write"),
			edge("capture", "failed", "write"),
			edge("local", "taken", "write"),
			edge("local", "broken", "write"),
			edge("local", "failed", "write"),
			edge("draft", "pass", "review"),
			edge("review", "pass", "publish"),
			edge("publish", "pass", "done"),
		],
		"collect",
	);
	const maps = [fan, renovate, reviews, widened, climbs, hub].map((flow) =>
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

	test("no piece of a line is shorter than a pixel", () => {
		for (const map of maps)
			for (const line of map.lines)
				for (const [a, b] of pieces(line))
					expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(1);
	});

	test("a line never turns back on itself", () => {
		for (const map of maps)
			for (const line of map.lines) {
				const steps = pieces(line).map(([a, b]) => {
					const length = Math.hypot(b.x - a.x, b.y - a.y);
					return { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
				});
				for (const [i, next] of steps.slice(1).entries()) {
					const before = steps[i] as Point;
					expect(before.x * next.x + before.y * next.y).toBeGreaterThan(-0.01);
				}
			}
	});

	test("a line meets a station straight, out past the station", () => {
		for (const map of maps)
			for (const line of map.lines) {
				const { points } = line;
				for (const [id, at, next] of [
					[line.from, points[0], points[1]],
					[line.to, points.at(-1), points.at(-2)],
				] as const) {
					if (!at || !next || points.length < 3) continue;
					expect(next.x === at.x || next.y === at.y).toBe(true);
					const box = grow(station(map, id).span, PILL);
					expect(distanceToBox(next, box)).toBeGreaterThan(0);
				}
			}
	});

	test("a route back never runs through a station", () => {
		for (const map of maps)
			for (const line of map.lines.filter((each) => each.loop))
				for (const each of map.stations) {
					if (each.ghost) continue;
					if (each.node.id === line.from || each.node.id === line.to) continue;
					for (const [a, b] of pieces(line))
						expect(distanceToSegment(each.at, a, b)).toBeGreaterThan(PILL);
				}
	});

	test("a route back from below the line returns below it", () => {
		const map = metroLayout(hub);
		const below = station(map, "capture").at.y;
		for (const outcome of ["taken", "broken", "failed"]) {
			const back = map.lines.find(
				(each) =>
					each.from === "capture" &&
					each.to === "write" &&
					each.edge.outcome === outcome,
			);
			expect(Math.max(...(back?.points ?? []).map((p) => p.y))).toBeGreaterThan(
				below,
			);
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

	test("a bundle off the main line leaves its station from the middle", () => {
		const map = maps[2] as ReturnType<typeof metroLayout>;
		const ui = station(map, "ui");
		const starts = map.lines
			.filter((line) => line.from === "ui" && !line.ghost)
			.map((line) => line.points[0]?.y ?? 0);
		const middle = (Math.min(...starts) + Math.max(...starts)) / 2;
		expect(starts.length).toBe(2);
		expect(middle).toBeCloseTo(ui.at.y, 5);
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

	test("the map makes room so each outcome keeps its own name", () => {
		const many = flowOf(
			[command("list"), command("write"), end("report", "done")],
			[
				edge("list", "found", "write"),
				edge("list", "none", "write"),
				edge("list", "unavailable", "write"),
				edge("list", "failed", "write"),
				edge("write", "pass", "report"),
			],
		);
		const names = metroLayout(many)
			.lines.filter((line) => line.from === "list")
			.map((line) => line.name?.text)
			.sort();
		expect(names).toEqual(["failed", "found", "none", "unavailable"]);
	});

	test("a dashed line is long enough for its name", () => {
		const asks = flowOf(
			[
				command("list"),
				command("take"),
				{
					id: "ask",
					type: "decision",
					by: "person",
					prompt: "Go on?",
					options: [{ name: "needs-input-now" }, { name: "hand-to-a-person" }],
					position: { x: 0, y: 0 },
				},
				end("report", "done"),
			],
			[
				edge("list", "pass", "take"),
				edge("take", "pass", "report"),
				edge("list", "fail", "ask"),
			],
		);
		const map = metroLayout(asks, undefined, true);
		const named = map.lines.filter((line) => line.ghost && line.name);
		expect(named.length).toBeGreaterThanOrEqual(2);
		for (const line of named) {
			const name = line.name as NonNullable<typeof line.name>;
			const reach = nameWidth(name.text, null) / 2 - 10;
			const turn = (name.angle * Math.PI) / 180;
			const along = { x: Math.cos(turn), y: Math.sin(turn) };
			for (const station of map.stations)
				for (let k = -1; k <= 1; k += 0.25) {
					const p = {
						x: name.x + along.x * reach * k,
						y: name.y + along.y * reach * k,
					};
					expect(distanceToBox(p, station.span)).toBeGreaterThan(10);
				}
		}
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
