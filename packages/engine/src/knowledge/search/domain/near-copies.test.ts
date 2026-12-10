import { describe, expect, test } from "bun:test";
import { copyLead, nearCopy, passage, shingles } from "./ranking";

const RULES =
	"Each week the team walks the six sites on the north quay and reads the water level by eye. A gap of more than 3 centimetres goes in the fault list.";

const facts = (path: string, over: object = {}) => ({
	path,
	day: null,
	size: 1000,
	changedAt: 0,
	...over,
});

describe("nearCopy", () => {
	test("two texts that share most of their words in order are near-copies", () => {
		const newer = RULES.replace("3 centimetres", "5 centimetres");
		expect(nearCopy(shingles(RULES), shingles(newer))).toBe(true);
	});

	test("a short text inside a longer one is a near-copy of it", () => {
		const longer = `${RULES} We wipe the solar panel, check the cable ties and take one photo from the fixed spot. Then we walk back along the old lock.`;
		expect(nearCopy(shingles(longer), shingles(RULES))).toBe(true);
	});

	test("two texts of one template with other words are not", () => {
		const other =
			"Each week the crew sails to the four buoys in the outer bay and reads the salt level by hand. A gap of more than 2 percent goes in the lab book.";
		expect(nearCopy(shingles(RULES), shingles(other))).toBe(false);
	});

	test("a text of a few words is never a near-copy", () => {
		expect(nearCopy(shingles("To do."), shingles("To do."))).toBe(false);
	});
});

describe("copyLead", () => {
	test("the file with the later day leads", () => {
		expect(
			copyLead(
				facts("web/a.md", { day: "2025-11-02", changedAt: 9e11 }),
				facts("web/b.md", { day: "2026-04-11" }),
			),
		).toEqual({ first: "web/b.md", why: "newer" });
	});

	test("with the same name but for a number, the higher number leads", () => {
		expect(
			copyLead(facts("lab/steps-v3.md"), facts("lab/steps-v4.md")),
		).toEqual({ first: "lab/steps-v4.md", why: "newer" });
		expect(
			copyLead(
				facts("reports/week-2026-20.md", { day: "2026" }),
				facts("reports/week-2026-19.md", { day: "2026" }),
			),
		).toEqual({ first: "reports/week-2026-20.md", why: "newer" });
	});

	test("with no day, the file that is a quarter longer leads", () => {
		expect(
			copyLead(
				facts("a/plan.md", { size: 900 }),
				facts("b/plan.md", { size: 1300 }),
			),
		).toEqual({ first: "b/plan.md", why: "longer" });
	});

	test("with the same size, the file that changed a day later leads", () => {
		expect(
			copyLead(
				facts("a/plan.md", { changedAt: 3 * 86_400_000 }),
				facts("b/plan.md", { changedAt: 86_400_000 }),
			),
		).toEqual({ first: "a/plan.md", why: "newer" });
	});

	test("nothing tells two files apart: no lead", () => {
		expect(copyLead(facts("a/plan.md"), facts("b/plan.md"))).toBeNull();
	});
});

describe("passage", () => {
	test("a window that starts inside a table starts with the header row and the line below it", () => {
		const rows = Array.from(
			{ length: 120 },
			(_, i) => `| item ${i} | ${i} pieces |`,
		);
		const table = ["| Thing | Count |", "| --- | --- |", ...rows].join("\n");
		const shown = passage(table, [{ text: "item 100", match: true }]);
		expect(shown.startsWith("| Thing | Count |\n| --- | --- |\n…| item ")).toBe(
			true,
		);
		expect(shown).toContain("| item 100 | 100 pieces |");
	});
});
