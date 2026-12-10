import { describe, expect, test } from "bun:test";
import {
	areVersions,
	fileSketch,
	sectionInside,
	sketchBytes,
	sketchOf,
} from "./file-sketch";

const words = (count: number, seed: number) =>
	Array.from(
		{ length: count },
		(_, at) => `w${(at * 7919 + seed * 104729) % 100003}`,
	);

const text = (list: readonly string[]) => list.join(" ");

const CHECKS =
	"Each week the team walks the six sites on the north quay and the two sites at the old lock. At each site we read the water level by eye and compare it with the sensor.";
const POWER =
	"The gateway on the north quay ran on 71 percent at the end of the week. We change the pack when it falls under 35 percent.";
const USE =
	"Read the card before you walk to the site. Check each point on the spot and tick it on the weekly sheet. Tell the field lead when a point is no longer true.";

describe("areVersions", () => {
	test("two files that share most of their text are versions, whatever their sections", () => {
		const older = fileSketch([CHECKS, "Site N4 showed a gap of 5.", POWER]);
		const newer = fileSketch([
			`${CHECKS}\n\nAll eight sites were walked this week.`,
			POWER,
		]);
		expect(areVersions(older, newer)).toBe(true);
	});

	test("two files that share one block of text are not", () => {
		const one = fileSketch([
			`Site N1 is at the foot of the crane, and the pipe hangs left of ladder 1. The photo spot is the brass nail in the third stone. ${USE}`,
		]);
		const other = fileSketch([
			`Site L2 is outside the old lock, on the dolphin. Take the long ladder and a second person, and check both bolts. ${USE}`,
		]);
		expect(areVersions(one, other)).toBe(false);
	});

	test("a file of a few words is a version of nothing", () => {
		const small = fileSketch(["To do: write this page."]);
		expect(areVersions(small, small)).toBe(false);
	});

	test("holds for files much larger than the sketch", () => {
		const base = words(6000, 1);
		const edited = [...base.slice(0, 5200), ...words(800, 2)];
		const other = [...base.slice(0, 2400), ...words(3600, 3)];
		expect(
			areVersions(fileSketch([text(base)]), fileSketch([text(edited)])),
		).toBe(true);
		expect(
			areVersions(fileSketch([text(base)]), fileSketch([text(other)])),
		).toBe(false);
	});
});

describe("sectionInside", () => {
	test("a section whose text is in the file is inside it, with other text around it", () => {
		const long = fileSketch([
			"Report of the field team for week 18.",
			CHECKS,
			POWER,
			"Bring a new float for the spare box and ask when the old lock opens again.",
		]);
		expect(sectionInside(CHECKS, long)).toBe(true);
		expect(sectionInside(`${CHECKS} ${USE}`, long)).toBe(false);
		expect(sectionInside(USE, long)).toBe(false);
	});

	test("a section of a few words is inside nothing", () => {
		expect(sectionInside("To do.", fileSketch(["To do."]))).toBe(false);
	});

	test("holds when the file is much larger than the sketch", () => {
		const long = words(9000, 4);
		const sketch = fileSketch([text(long)]);
		expect(sectionInside(text(long.slice(3000, 6000)), sketch)).toBe(true);
		expect(sectionInside(text(words(3000, 5)), sketch)).toBe(false);
	});
});

describe("a stored sketch", () => {
	test("comes back as it was written", () => {
		const sketch = fileSketch([CHECKS, POWER]);
		expect([...sketchOf(sketchBytes(sketch))]).toEqual([...sketch]);
		expect(sketchOf(null).length).toBe(0);
	});

	test("does not depend on case, marks or line ends", () => {
		expect([...fileSketch([CHECKS.toUpperCase().replace(/ /g, "\n")])]).toEqual(
			[...fileSketch([CHECKS])],
		);
	});
});
