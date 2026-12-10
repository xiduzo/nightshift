import { describe, expect, test } from "bun:test";
import { documentResult, textFrom, textResult } from "./text";

const filler = (name: string, lines: number) =>
	Array.from(
		{ length: lines },
		(_, i) => `${name} line ${i + 1} ${"x".repeat(60)}`,
	);

const guide = [
	"# Guide",
	"",
	...filler("intro", 20),
	"",
	"## Rolling updates",
	"",
	"Stop the old one first.",
	...filler("rolling", 30),
	"",
	"### Rollback",
	"",
	"Start the old one again.",
	"",
	"## Backups",
	"",
	"Every night.",
	...filler("backup", 30),
	"",
	"## Rolling updates",
	"",
	"The second section of that name.",
	...filler("again", 30),
].join("\n");

const lineOf = (text: string, occurrence = 1) => {
	const lines = guide.split("\n");
	let seen = 0;
	return lines.findIndex((line) => line === text && ++seen === occurrence) + 1;
};

const read = (from: Parameters<typeof textResult>[4], maxBytes = 4096) =>
	textResult("wiki/guide.md", guide, Buffer.byteLength(guide), maxBytes, from);

describe("a read from a spot of a markdown file", () => {
	test("a hit's section and line start at the heading above the line, and stop where the section ends", () => {
		const heading = lineOf("## Rolling updates");
		const got = read({ section: "Rolling updates", line: heading + 12 });
		expect(got.from).toEqual({ line: heading, page: null });
		expect(got.text.startsWith("## Rolling updates\n\nStop the old one")).toBe(
			true,
		);
		expect(got.text).toContain("### Rollback\n\nStart the old one again.");
		expect(got.text).not.toContain("## Backups");
		expect(got).toMatchObject({
			truncated: false,
			next: { line: lineOf("## Backups"), page: null },
			section: { text: "Rolling updates", line: heading, level: 2 },
			before: [{ text: "Guide", line: 1, level: 1 }],
			after: [
				{ text: "Backups", line: lineOf("## Backups"), level: 2 },
				{
					text: "Rolling updates",
					line: lineOf("## Rolling updates", 2),
					level: 2,
				},
			],
		});
	});

	test("the line picks between two sections of one name", () => {
		const second = lineOf("## Rolling updates", 2);
		const got = read({ section: "rolling updates", line: second + 5 });
		expect(got.from).toEqual({ line: second, page: null });
		expect(got.next).toBeUndefined();
		expect(got.text).toContain("The second section of that name.");
	});

	test("a line below a section larger than the read starts at the line, and names the section", () => {
		const heading = lineOf("## Rolling updates");
		const got = read({ section: "Rolling updates", line: heading + 25 }, 1024);
		expect(got.from).toEqual({ line: heading + 25, page: null });
		expect(got.section).toMatchObject({ line: heading });
		expect(got.truncated).toBe(true);
		expect(got.next?.line).toBeGreaterThan(heading + 25);
	});

	test("a read cut by its size says where to read on, and the next read starts there", () => {
		const heading = lineOf("## Backups");
		const first = read({ section: "Backups" }, 2048);
		expect(first.truncated).toBe(true);
		expect(Buffer.byteLength(first.text)).toBeLessThanOrEqual(2048);
		const on = read({ line: first.next?.line ?? 0 }, 2048);
		expect(on.from).toEqual(first.next);
		expect(on.section).toMatchObject({ text: "Backups", line: heading });
		const lines = guide.split("\n");
		expect(`${first.text}\n${on.text}`).toBe(
			lines
				.slice(heading - 1, (on.next?.line ?? lines.length + 1) - 1)
				.join("\n"),
		);
	});

	test("a section whose heading moved is found by its name, and one that is gone leaves the line", () => {
		const second = lineOf("## Rolling updates", 2);
		expect(read({ section: "Backups", line: 2 }).from?.line).toBe(
			lineOf("## Backups"),
		);
		expect(read({ section: "Releases", line: second + 3 }).from?.line).toBe(
			second + 3,
		);
	});

	test("a section alone is its first heading, else the first line with its words, else the start with the outline", () => {
		expect(read({ section: "Rolling updates" }).from?.line).toBe(
			lineOf("## Rolling updates"),
		);
		expect(read({ section: "Start the old one" }).from?.line).toBe(
			lineOf("Start the old one again."),
		);
		const missing = read({ section: "Releases" }, 1024);
		expect(missing.from).toBeUndefined();
		expect(missing.text.startsWith("# Guide")).toBe(true);
		expect(missing.outline?.map((heading) => heading.text)).toEqual([
			"Guide",
			"Rolling updates",
			"Rollback",
			"Backups",
			"Rolling updates",
		]);
	});

	test("a heading in a code block is not a section", () => {
		const text = `# A\n\n${filler("a", 80).join("\n")}\n\n\`\`\`sh\n# B\n\`\`\`\n\n## B\n\nThe real one.\n`;
		const got = textResult("a.md", text, Buffer.byteLength(text), 2048, {
			section: "B",
		});
		expect(got.text.startsWith("## B\n\nThe real one.")).toBe(true);
	});

	test("a file that fits in the read comes whole", () => {
		const text = "# Small\n\nIntro.\n\n## One\n\nFirst.\n\n## Two\n\nSecond.";
		const got = textResult("s.md", text, Buffer.byteLength(text), 1024, {
			section: "Two",
			line: 9,
		});
		expect(got).toMatchObject({
			text,
			truncated: false,
			from: { line: 1, page: null },
		});
		expect(got.next).toBeUndefined();
		expect(got.section).toBeUndefined();
	});

	test("a line longer than the read is not cut when the hit is in it", () => {
		const long = `| ${"cell ".repeat(1000)}|`;
		const text = `# T\n\n${filler("t", 40).join("\n")}\n\n${long}\n\nAfter.\n`;
		const line = text.split("\n").indexOf(long) + 1;
		const got = textResult("t.md", text, Buffer.byteLength(text), 1024, {
			line,
		});
		expect(got.text.startsWith(long)).toBe(true);
		expect(got.from).toEqual({ line, page: null });
	});
});

describe("a read with no spot", () => {
	test("a markdown file larger than the read starts with its outline", () => {
		const got = textResult(
			"wiki/guide.md",
			guide,
			Buffer.byteLength(guide),
			512,
		);
		expect(got.truncated).toBe(true);
		expect(Buffer.byteLength(got.text)).toBeLessThanOrEqual(512);
		expect(Buffer.byteLength(got.text)).toBeGreaterThan(400);
		expect(got.next?.line).toBe(got.text.split("\n").length + 1);
		expect(got.outline?.[1]).toEqual({
			text: "Rolling updates",
			line: lineOf("## Rolling updates"),
			level: 2,
		});
	});

	test("a long file of one level of chapters lists them all", () => {
		const text = [
			"# Handbook",
			...Array.from(
				{ length: 95 },
				(_, i) => `\n## ${i + 1}. Chapter\n\nText.`,
			),
		].join("\n");
		const got = textResult("h.md", text, Buffer.byteLength(text), 512);
		expect(got.outline).toHaveLength(96);
		expect(got.outline?.at(-1)).toMatchObject({ text: "95. Chapter" });
	});

	test("a file that fits, and a file that is not markdown, have none", () => {
		expect(
			textResult("wiki/guide.md", guide, Buffer.byteLength(guide), 1024 * 1024)
				.outline,
		).toBeUndefined();
		expect(
			textResult("notes.txt", guide, Buffer.byteLength(guide), 512).outline,
		).toBeUndefined();
	});
});

describe("a read from a spot of pages", () => {
	const pages = [
		{ text: "Cover\nRollout", page: 1 },
		{ text: "Intro\nThe rollout\nSteps", page: 2 },
		{ text: filler("three", 40).join("\n"), page: 3 },
	];

	test("a line counts in its page, and the read goes on over the pages to its size", () => {
		const got = textFrom(pages, { page: 2, line: 2 }, 1024);
		expect(got?.from).toEqual({ line: 2, page: 2 });
		expect(got?.text.startsWith("The rollout\nSteps\n\nthree line 1 ")).toBe(
			true,
		);
		expect(got?.truncated).toBe(true);
		expect(got?.next?.page).toBe(3);
	});

	test("a section is the first line with its words from the page given, and a page that is not there is no spot", () => {
		expect(textFrom(pages, { section: "Rollout" }, 1024)?.from).toEqual({
			line: 2,
			page: 1,
		});
		expect(
			textFrom(pages, { section: "rollout", page: 2 }, 1024)?.from,
		).toEqual({ line: 2, page: 2 });
		expect(textFrom(pages, { page: 4 }, 1024)).toBeNull();
		expect(textFrom(pages, {}, 1024)).toBeNull();
	});
	test("a read that starts inside a table repeats the header row and the line below it", () => {
		const rows = Array.from({ length: 400 }, (_, i) => `| item ${i} | ${i} |`);
		const text = [
			"# Stock",
			"",
			"| Thing | Count |",
			"| --- | --- |",
			...rows,
		].join("\n");
		const read = textFrom([{ text, page: null }], { line: 205 }, 1024, true);
		expect(read?.text.split("\n").slice(0, 3)).toEqual([
			"| Thing | Count |",
			"| --- | --- |",
			"| item 200 | 200 |",
		]);
		expect(read?.from).toEqual({ line: 205, page: null });
		expect(read?.tableHead).toBe(3);
		const top = textFrom([{ text, page: null }], { line: 3 }, 1024, true);
		expect(
			top?.text.startsWith("| Thing | Count |\n| --- | --- |\n| item 0 "),
		).toBe(true);
		expect(top?.tableHead).toBeUndefined();
	});
});

describe("a read of a file larger than the read", () => {
	test("a text file stops at the end of a line and names the next line", () => {
		const lines = Array.from({ length: 300 }, (_, i) => `Line ${i + 1}.`);
		const whole = lines.join("\n");
		const read = textResult("notes.md", whole, whole.length, 1024);
		expect(read.truncated).toBe(true);
		expect(Buffer.byteLength(read.text)).toBeLessThanOrEqual(1024);
		const shown = read.text.split("\n");
		expect(shown.at(-1)).toBe(`Line ${shown.length}.`);
		expect(read.next).toEqual({ line: shown.length + 1, page: null });
		const on = textFrom(
			[{ text: whole, page: null }],
			{ line: read.next?.line },
			1024,
		);
		expect(on?.text.startsWith(`Line ${shown.length + 1}.`)).toBe(true);
	});

	test("a document stops at the end of a page and names the next page", () => {
		const page = (n: number) => ({
			pageContent: Array.from(
				{ length: 40 },
				(_, i) => `Page ${n} line ${i}`,
			).join("\n"),
			metadata: { loc: { pageNumber: n } },
		});
		const read = documentResult("a.pdf", [page(1), page(2), page(3)], 1500);
		expect(read.truncated).toBe(true);
		expect(read.text).toContain("Page 2 line 39");
		expect(read.text).not.toContain("Page 3");
		expect(read.next).toEqual({ line: 1, page: 3 });
	});
});
