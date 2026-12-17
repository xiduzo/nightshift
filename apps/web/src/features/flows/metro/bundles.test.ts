import { describe, expect, test } from "bun:test";
import { bandGap, bundle } from "./bundles";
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
	runs: null,
	width: METRO.minWidth + 2,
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
		const gap = bandGap(lines);
		expect(trunk.points[0]?.y).toBeCloseTo(0, 5);
		expect(early.points[0]?.y).toBeCloseTo(-gap, 5);
	});
});
