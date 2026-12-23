import { describe, expect, test } from "bun:test";
import type { Flow } from "@nightshift/flows";
import { afterStation } from "./after";
import { captionBox } from "./captions";
import { cutCorners, segmentHitsBox } from "./geometry";
import { nearGhost, placeGhost } from "./ghosts";
import { metroLayout } from "./metro-layout";
import { METRO, type Point } from "./metro-model";
import { placeNames } from "./names";
import { FLUSH, nearMisses, routeForward, type Stop, trackOf } from "./routes";
import {
	command,
	edge,
	end,
	flowOf,
	gate,
	lineOf,
	renovate,
	station,
} from "./test-support";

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
			costs: new Map<string, number>(),
		};
		const map = metroLayout(renovate, traffic);
		expect(station(map, "fix").onMain).toBe(false);
		expect(station(map, "merge").onMain).toBe(true);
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
			const box = captionBox(s, { name: s.node.id, detail: s.detail });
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
	test("lights what can come after it, also after going back", () => {
		const map = metroLayout(renovate);
		const after = afterStation(map, "review");
		expect(after.stations.has("fix")).toBe(true);
		expect(after.stations.has("merge")).toBe(true);
		expect(after.lines.has(lineOf(map, "merge", "take").id)).toBe(true);
		expect(after.stations.has("take")).toBe(true);
		expect(after.lines.has(lineOf(map, "take", "review").id)).toBe(true);
		expect(after.stations.has("list")).toBe(false);
		expect(after.stations.has("none")).toBe(false);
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

	test("a line into a wide station keeps a straight piece past its edge", () => {
		const wide = { ...FLUSH, left: 60 };
		const { points } = routeForward(
			{ x: 0, y: 0 },
			{ x: 300, y: 260 },
			[],
			[],
			{
				from: FLUSH,
				to: wide,
			},
		);
		const [before, at] = points.slice(-2) as [Point, Point];
		expect(before.y).toBe(at.y);
		expect(at.x - before.x).toBeGreaterThanOrEqual(wide.left + METRO.stub);
	});

	test("a line that must cross another crosses it away from its bends", () => {
		const { points } = routeForward(
			{ x: 224, y: 130 },
			{ x: 455, y: 390 },
			[],
			[
				trackOf([
					{ x: 0, y: 130 },
					{ x: 30, y: 130 },
					{ x: 160, y: 260 },
					{ x: 455, y: 260 },
				]),
			],
			{ from: FLUSH, to: FLUSH },
		);
		const pieces = points.slice(1).map((b, i) => [points[i] as Point, b]);
		const [a, b] = pieces.find(
			([a, b]) => (a as Point).y < 260 && (b as Point).y > 260,
		) as [Point, Point];
		const t = (260 - a.y) / (b.y - a.y);
		const meet = { x: a.x + t * (b.x - a.x), y: 260 };
		for (const bend of points.slice(1, -1))
			expect(
				Math.hypot(bend.x - meet.x, bend.y - meet.y),
			).toBeGreaterThanOrEqual(2 * METRO.stub);
	});

	test("an end takes the free row nearest to the line into it", () => {
		const map = metroLayout(
			flowOf(
				[
					command("list"),
					command("review"),
					command("go"),
					end("draft", "failed"),
					command("change"),
					command("ready"),
					command("update"),
					end("ok", "done"),
					end("notready", "failed"),
					end("shipped", "done"),
				],
				[
					edge("list", "pass", "review"),
					edge("review", "pass", "go"),
					edge("go", "pass", "shipped"),
					edge("review", "keep", "draft"),
					edge("review", "revise", "change"),
					edge("review", "ready", "ready"),
					edge("change", "pass", "update"),
					edge("ready", "pass", "ok"),
					edge("ready", "fail", "notready"),
				],
			),
		);
		const gap = station(map, "notready").at.y - station(map, "ready").at.y;
		expect(Math.abs(gap)).toBeLessThanOrEqual(METRO.row);
	});

	test("a name with a count sits tight against a corner before it covers a station", () => {
		const back = {
			...lineOf(metroLayout(renovate), "merge", "take"),
			points: [
				{ x: 200, y: 130 },
				{ x: 200, y: 186 },
				{ x: 10, y: 186 },
				{ x: 10, y: 0 },
			],
			cuts: [METRO.turn, METRO.turn],
			max: 5,
			loop: true,
		};
		const station = { x0: -2, y0: -47, x1: 22, y1: 47 };
		placeNames([back], new Map([[back, "cannot-revise"]]), {
			stations: [station],
			captions: [],
		});
		expect(back.name?.y).toBe(186);
	});

	test("a dashed station never lands on another station", () => {
		const taken = { x: 0, y: METRO.row, near: 20 };
		const walls = [-0.5, 0.5, 1, 1.5].map((c) => [
			{ x: c * METRO.col, y: -METRO.row },
			{ x: c * METRO.col, y: 4 * METRO.row },
		]);
		const spot = placeGhost(
			{ x: 0, y: 0 },
			FLUSH,
			[taken],
			walls.map(trackOf),
			0,
		);
		expect(
			Math.hypot(spot.at.x - taken.x, spot.at.y - taken.y),
		).toBeGreaterThanOrEqual(METRO.row / 2);
	});

	test("a dashed station's line never runs just beside another line", () => {
		const line = (...points: [number, number][]) =>
			points.map(([x, y]) => ({ x, y }));
		const fan = [
			line([0, 0], [190, 0]),
			line([0, 0], [30, 0], [160, 130], [190, 130]),
			line([0, 0], [30, 0], [95, 65], [95, 195], [160, 260], [190, 260]),
			line([0, 0], [30, 0], [95, 65], [95, 325], [160, 390], [190, 390]),
			line([190, 0], [781, 0]),
			line([190, 130], [220, 130], [285, 65], [686, 65], [751, 0], [781, 0]),
			line([190, 260], [621, 260], [686, 195], [686, 65], [751, 0], [781, 0]),
			line([-380, 0], [-328, 0], [192, 520], [1818, 520]),
			line([-190, 0], [-160, 0], [-30, 130], [0, 130]),
		];
		const stops = [
			[-570, 130, 34],
			[-570, 0, 34],
			[-380, 0, 34],
			[-190, 0, 34],
			[0, 0, 34],
			[190, 0, 34],
			[190, 130, 34],
			[190, 260, 34],
			[190, 390, 34],
			[-380, 130, 20],
			[0, 130, 20],
		].map(([x, y, near]) => ({ x, y, near }) as Stop);
		const spot = placeGhost(
			{ x: 0, y: 0 },
			{ ...FLUSH, down: 52 },
			stops,
			fan.map(trackOf),
			81,
		);
		expect(nearMisses(spot.points, fan.map(trackOf))).toBe(0);
	});

	test("a dashed station that reads only what is near lands where it lands with all", () => {
		let seed = 11;
		const next = () => {
			seed = (seed * 1664525 + 1013904223) >>> 0;
			return seed / 2 ** 32;
		};
		const on = (step: number, span: number) =>
			Math.round(((next() - 0.5) * span) / step) * step;
		for (let scene = 0; scene < 250; scene++) {
			const from = { x: on(95, 800), y: Math.abs(on(65, 800)) };
			const stops: Stop[] = Array.from({ length: 140 }, () => ({
				x: from.x + 95 + on(5, 1500),
				y: from.y + 95 + on(5, 1500),
				near: next() < 0.3 ? 20 : 34,
			})).filter((stop) => Math.hypot(stop.x - from.x, stop.y - from.y) > 60);
			const routed = Array.from({ length: 140 }, () => {
				const points = [
					{ x: from.x + 95 + on(5, 1700), y: from.y + 95 + on(5, 1700) },
				];
				const pieces = 1 + Math.floor(next() * 3);
				for (let piece = 0; piece < pieces; piece++) {
					const last = points.at(-1) as Point;
					const run = on(5, 300);
					const kind = next();
					points.push({
						x: last.x + (kind < 0.4 ? run : kind < 0.7 ? 0 : Math.abs(run)),
						y: last.y + (kind < 0.4 ? 0 : run),
					});
				}
				return trackOf(points);
			});
			const side = { ...FLUSH, down: next() < 0.5 ? 0 : 52, right: on(4, 80) };
			const room = Math.floor(next() * 120);
			const near = nearGhost(from, stops, routed);
			expect(near.stops.length).toBeLessThan(stops.length);
			expect(near.routed.length).toBeLessThan(routed.length);
			expect(placeGhost(from, side, near.stops, near.routed, room)).toEqual(
				placeGhost(from, side, stops, routed, room),
			);
		}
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
