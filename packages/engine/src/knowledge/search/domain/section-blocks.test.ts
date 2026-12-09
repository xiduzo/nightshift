import { describe, expect, test } from "bun:test";
import { isHeadingOnly, packBlocks } from "./section-blocks";

const limits = { size: 60, whole: 120, hard: 150, overlap: 20 };

describe("packBlocks", () => {
	test("packs blocks up to the size, and starts a new piece at a heading first", () => {
		const lines = [
			"# Title",
			"",
			"One short line here.",
			"",
			"## Next",
			"",
			"A second line.",
			"",
			"A third line.",
		];
		const pieces = packBlocks(
			lines,
			[
				{ kind: "heading", level: 1, from: 1, to: 1 },
				{ kind: "text", from: 3, to: 3 },
				{ kind: "heading", level: 2, from: 5, to: 5 },
				{ kind: "text", from: 7, to: 7 },
				{ kind: "text", from: 9, to: 9 },
			],
			limits,
		);
		expect(pieces).toEqual([
			{ line: 1, text: "# Title\n\nOne short line here." },
			{
				line: 5,
				text: "## Next\n\nA second line.\n\nA third line.",
			},
		]);
	});

	test("repeats a short paragraph at the start of the next piece", () => {
		const lines = ["x".repeat(40), "", "Short tail.", "", "y".repeat(55)];
		const pieces = packBlocks(
			lines,
			[
				{ kind: "text", from: 1, to: 1 },
				{ kind: "text", from: 3, to: 3 },
				{ kind: "text", from: 5, to: 5 },
			],
			limits,
		);
		expect(pieces).toEqual([
			{ line: 1, text: `${"x".repeat(40)}\n\nShort tail.` },
			{ line: 3, text: `Short tail.\n\n${"y".repeat(55)}` },
		]);
	});

	test("moves a heading at the end of a piece to the piece that follows", () => {
		const lines = ["x".repeat(40), "", "## Next", "", "y".repeat(100)];
		const pieces = packBlocks(
			lines,
			[
				{ kind: "text", from: 1, to: 1 },
				{ kind: "heading", level: 2, from: 3, to: 3 },
				{ kind: "text", from: 5, to: 5 },
			],
			limits,
		);
		expect(pieces).toEqual([
			{ line: 1, text: "x".repeat(40) },
			{ line: 3, text: `## Next\n\n${"y".repeat(100)}` },
		]);
	});

	test("cuts a table over the whole limit between rows, with its two header rows", () => {
		const rows = Array.from({ length: 8 }, (_, n) => `| row ${n} | value |`);
		const lines = ["| Name | Value |", "| --- | --- |", ...rows];
		const pieces = packBlocks(
			lines,
			[{ kind: "table", from: 1, to: lines.length }],
			limits,
		);
		expect(pieces.length).toBeGreaterThan(2);
		expect(pieces.map((piece) => piece.line)[0]).toBe(1);
		for (const piece of pieces) {
			expect(piece.text.startsWith("| Name | Value |\n| --- | --- |\n")).toBe(
				true,
			);
			expect(piece.text.length).toBeLessThanOrEqual(limits.size);
		}
		expect(pieces.flatMap((piece) => piece.text.split("\n").slice(2))).toEqual(
			rows,
		);
	});

	test("knows a text of headings alone", () => {
		expect(isHeadingOnly("# One\n\n## Two")).toBe(true);
		expect(isHeadingOnly("# One\n\nText.")).toBe(false);
		expect(isHeadingOnly("")).toBe(false);
	});
});
