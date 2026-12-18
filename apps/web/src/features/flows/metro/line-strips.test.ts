import { describe, expect, test } from "bun:test";
import { afterStation } from "./after";
import { shaderLines, stripOf, stripsOf } from "./line-strips";
import { metroLayout } from "./metro-layout";
import { renovate } from "./test-support";

describe("stripOf", () => {
	test("a straight line is one band, its distance counted along it", () => {
		const strip = [
			...stripOf(
				[
					{ x: 0, y: 0 },
					{ x: 10, y: 0 },
				],
				4,
			),
		];
		expect(strip).toEqual([
			0, 2, 0, -1, 0, -2, 0, 1, 10, 2, 10, -1, 10, -2, 10, 1,
		]);
	});

	test("a corner keeps the full width of the line", () => {
		const strip = stripOf(
			[
				{ x: 0, y: 0 },
				{ x: 10, y: 0 },
				{ x: 20, y: 10 },
			],
			4,
		);
		const [x1 = 0, y1 = 0, , , x2 = 0, y2 = 0] = strip.slice(8, 16);
		const across = Math.hypot(x1 - x2, y1 - y2);
		expect(across).toBeGreaterThan(4);
	});
});

describe("shaderLines", () => {
	const map = metroLayout(renovate, undefined, false);
	const strips = stripsOf(map.lines);
	const color = () => "red";

	test("every line moves at the calm pace when nothing is pointed at", () => {
		const lines = shaderLines(map.lines, strips, null, color);
		expect(lines.length).toBeGreaterThan(0);
		expect(lines.every((line) => line.rate === 1 && line.alpha === 1)).toBe(
			true,
		);
	});

	test("the lines after the station you point at move faster, the rest fade", () => {
		const first = map.stations[0]?.node.id ?? "";
		const after = afterStation(map, first);
		const lines = shaderLines(map.lines, strips, after, color);
		const fast = lines.filter((line) => after.lines.has(line.id));
		expect(fast.length).toBeGreaterThan(0);
		expect(fast.every((line) => line.rate > 1)).toBe(true);
		expect(
			lines
				.filter((line) => !after.lines.has(line.id))
				.every((line) => line.rate === 1 && line.alpha < 1),
		).toBe(true);
	});
});
