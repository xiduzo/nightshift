import { describe, expect, test } from "bun:test";
import { type Flow, flowSchema, newFlow } from "@nightshift/flows";
import { afterStation } from "./after";
import { chevronStops, cutCorners } from "./geometry";
import { metroLayout } from "./metro-layout";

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

	test("hangs a dead end under the station it leaves", () => {
		const map = metroLayout(renovate);
		expect(station(map, "none").at.x).toBe(station(map, "list").at.x);
		expect(station(map, "none").at.y).not.toBe(station(map, "list").at.y);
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
			10,
		);
		const [, a, b] = cut;
		expect(Math.abs((b?.x ?? 0) - (a?.x ?? 0))).toBe(
			Math.abs((b?.y ?? 0) - (a?.y ?? 0)),
		);
	});

	test("a line that peels off carries its outcome, the straight line and a dead end do not", () => {
		const map = metroLayout(renovate);
		expect(lineOf(map, "review", "fix").name?.text).toBe("fail");
		expect(lineOf(map, "review", "merge").name).toBeNull();
		expect(lineOf(map, "list", "none").name).toBeNull();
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

	test("a station with lines going down has its name above", () => {
		const map = metroLayout(renovate);
		expect(station(map, "list").caption.side).toBe("above");
		expect(station(map, "none").caption.side).toBe("right");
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
		expect(ghostsOf(open)).toEqual([
			{ from: "take", outcome: "pass", row: 0 },
			{ from: "take", outcome: "fail", row: 1 },
		]);
		const names = map.lines
			.filter((line) => line.ghost)
			.map((line) => line.name?.text);
		expect(names).toEqual(["pass", "fail"]);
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
