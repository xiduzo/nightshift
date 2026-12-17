import { describe, expect, test } from "bun:test";
import { type Flow, flowSchema, newFlow } from "@nightshift/flows";
import { afterStation } from "./after";
import { arrowsAlong } from "./geometry";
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
		expect(back?.kind).toBe("main");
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
		expect(map.lines.find((line) => line.to === "ask")?.kind).toBe("attention");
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

describe("reading direction", () => {
	const line = (
		map: ReturnType<typeof metroLayout>,
		from: string,
		to: string,
	) => map.lines.find((l) => l.from === from && l.to === to);

	test("the straight line and a spur have no tag, a line that splits off names where it goes", () => {
		const map = metroLayout(renovate);
		expect(line(map, "review", "merge")?.tag).toBeNull();
		expect(line(map, "review", "fix")?.tag).toBe("to");
		expect(line(map, "list", "none")?.tag ?? null).toBeNull();
	});

	test("a line that goes back is tagged back", () => {
		const map = metroLayout(renovate);
		expect(line(map, "merge", "take")?.tag).toBe("back");
	});

	test("a step with one way on has no tag", () => {
		const map = metroLayout(renovate);
		expect(line(map, "fix", "merge")?.tag ?? null).toBeNull();
	});

	test("pointing at a station lights what can come after it", () => {
		const map = metroLayout(renovate);
		const after = afterStation(map, "review");
		expect(after.stations.has("fix")).toBe(true);
		expect(after.stations.has("merge")).toBe(true);
		expect(after.stations.has("list")).toBe(false);
		expect(after.stations.has("none")).toBe(false);
		expect(after.lines.has(line(map, "merge", "take")?.id ?? "")).toBe(true);
	});

	test("it counts the ways a run can still end, also after going back", () => {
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

describe("arrowsAlong", () => {
	test("arrows point the way the route goes", () => {
		const right = arrowsAlong(
			[
				{ x: 0, y: 0 },
				{ x: 300, y: 0 },
			],
			null,
		);
		expect(right.length).toBeGreaterThan(0);
		expect(right.every((arrow) => arrow.angle === 0)).toBe(true);
		const back = arrowsAlong(
			[
				{ x: 300, y: 0 },
				{ x: 0, y: 0 },
			],
			null,
		);
		expect(back.every((arrow) => Math.abs(arrow.angle) === 180)).toBe(true);
	});

	test("no arrow sits under a route label or on a station", () => {
		const arrows = arrowsAlong(
			[
				{ x: 0, y: 0 },
				{ x: 200, y: 0 },
			],
			{ x: 100, y: 0 },
		);
		for (const arrow of arrows) {
			expect(Math.abs(arrow.x - 100)).toBeGreaterThanOrEqual(48);
			expect(arrow.x).toBeGreaterThanOrEqual(26);
			expect(arrow.x).toBeLessThanOrEqual(174);
		}
	});
});
