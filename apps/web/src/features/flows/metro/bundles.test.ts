import { describe, expect, test } from "bun:test";
import { BAND_GAP, bundle } from "./bundles";
import { METRO, type MetroLine, type Point } from "./metro-model";

const track = (
	id: string,
	points: Point[],
	kind: MetroLine["kind"] = "fixing",
): MetroLine => ({
	id,
	from: id,
	to: id,
	edge: { id, from: id, outcome: "pass", to: id },
	kind,
	color: "green",
	points,
	cuts: points.slice(2).map(() => METRO.turn),
	name: null,
	max: null,
	length: 0,
	loop: false,
	ghost: false,
});

describe("bundle", () => {
	test("a line next to the trunk touches it, even where other lines join further on", () => {
		const trunk = track(
			"trunk",
			[
				{ x: 0, y: 0 },
				{ x: 400, y: 0 },
			],
			"usual",
		);
		const early = track("early", [
			{ x: 0, y: 0 },
			{ x: 150, y: 0 },
			{ x: 210, y: -60 },
		]);
		const joins = [60, 80].map((rise) =>
			track(`join-${rise}`, [
				{ x: 200 - rise, y: -rise },
				{ x: 200, y: 0 },
				{ x: 400, y: 0 },
			]),
		);
		const lines = [trunk, early, ...joins];
		bundle(lines);
		const gap = BAND_GAP;
		expect(trunk.points[0]?.y).toBeCloseTo(0, 5);
		expect(early.points[0]?.y).toBeCloseTo(-gap, 5);
	});
});

const RISE = 65;
const SHORT = 20;

describe("bundle on a short shared diagonal", () => {
	test("a line that climbs into a busy diagonal never doubles back", () => {
		const join = { x: 2196, y: 0 };
		const climb = (id: string, x: number, y: number) =>
			track(id, [
				{ x, y },
				{ x: 2036, y },
				{ x: 2036 + RISE, y: y - RISE },
				{ x: 2036 + RISE, y: SHORT },
				{ x: 2036 + RISE + SHORT, y: 0 },
				join,
			]);
		const lines = [
			track("main-a", [{ x: 1824, y: 0 }, join], "usual"),
			track("main-b", [{ x: 1824, y: 0 }, join], "usual"),
			...["side-a", "side-b"].map((id) =>
				track(id, [
					{ x: 1824, y: 130 },
					{ x: 2036 + RISE + SHORT - 130, y: 130 },
					{ x: 2036 + RISE + SHORT, y: 0 },
					join,
				]),
			),
			climb("far-a", 1824, 390),
			climb("far-b", 1824, 390),
			climb("near-a", 1525, 260),
			climb("near-b", 1525, 260),
		];
		bundle(lines);
		for (const line of lines)
			for (let i = 1; i < line.points.length; i++)
				expect(line.points[i]?.x ?? 0).toBeGreaterThanOrEqual(
					(line.points[i - 1]?.x ?? 0) - 0.01,
				);
	});
});
