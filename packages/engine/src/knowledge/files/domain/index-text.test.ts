import { describe, expect, test } from "bun:test";
import { INDEX_BYTES, indexHolds, indexText } from "./index-text";
import type { KnowledgeFile } from "./paths";

const file = (path: string): KnowledgeFile => ({ path, size: 1, changedAt: 0 });

function folder(paths: readonly string[]) {
	const files = paths.map(file);
	const documents = new Map(
		paths
			.filter((path) => path.endsWith(".md"))
			.map((path) => [
				path,
				{
					title: `Title of ${path.split("/").at(-1)}`,
					sentence: `${"A sentence about the work of this file ".repeat(4)}`,
				},
			]),
	);
	return { files, documents };
}

const numbered = (dir: string, count: number) =>
	Array.from(
		{ length: count },
		(_, i) => `${dir}/${String(i + 1).padStart(4, "0")}-a-decision.md`,
	);

describe("the index of a folder larger than its size", () => {
	test("stays in its size, and the largest folder gives up its lines first", () => {
		const { files, documents } = folder([
			"README.md",
			...numbered("adr", 80),
			"wiki/Home.md",
			"wiki/Deploy.md",
		]);
		const text = indexText(files, documents, "Intro.");
		expect(Buffer.byteLength(text)).toBeLessThanOrEqual(INDEX_BYTES + 512);
		expect(text).toContain("- `README.md`: Title of README.md. A sentence");
		expect(text).toContain("- `Deploy.md`: Title of Deploy.md");
		expect(text).toContain(
			"## adr/\n80 documents: `0001-a-decision.md`, `0002-a-decision.md`",
		);
		expect(text).toContain("`0080-a-decision.md`");
	});

	test("a folder too large for its names says how many, from the first to the last", () => {
		const { files, documents } = folder([
			...numbered("adr", 400),
			"wiki/Home.md",
		]);
		const text = indexText(files, documents, "Intro.");
		expect(text).toContain(
			"## adr/\n400 documents, from `0001-a-decision.md` to `0400-a-decision.md`.",
		);
		expect(text).toContain("- `Home.md`: Title of Home.md");
	});

	test("many small folders under one folder become one line of that folder", () => {
		const sessions = Array.from({ length: 300 }, (_, i) => `explore/s${i}`);
		const { files, documents } = folder(
			sessions.flatMap((dir) => [`${dir}/notes.md`, `${dir}/shot.png`]),
		);
		const text = indexText(files, documents, "Intro.");
		expect(Buffer.byteLength(text)).toBeLessThanOrEqual(INDEX_BYTES);
		expect(text).toContain(
			"## explore/\n300 documents in 300 folders, from `s0/notes.md` to `s99/notes.md`. Often about: notes, title. Also 300 images.",
		);
	});

	test("folders that do not fit are counted, with the way to find their files", () => {
		const { files, documents } = folder(
			Array.from({ length: 400 }, (_, i) => `top${i}/notes.md`),
		);
		const text = indexText(files, documents, "Intro.", 2048);
		expect(Buffer.byteLength(text)).toBeLessThanOrEqual(2048 + 512);
		expect(text).toMatch(
			/\d+ more folders with \d+ files do not fit on this map\. Search for what they hold\./,
		);
	});

	test("spare room goes back to the lines of the smallest folders", () => {
		const { files, documents } = folder([
			...numbered("adr", 400),
			...numbered("notes", 3),
		]);
		const text = indexText(files, documents, "Intro.");
		expect(text).toContain("## adr/\n400 documents, from ");
		expect(text).toContain(
			"## notes/\n- `0001-a-decision.md`: Title of 0001-a-decision.md. A sentence",
		);
	});

	test("a sentence is cut at 100 characters", () => {
		const { files, documents } = folder(["a.md"]);
		const line = indexText(files, documents, "Intro.")
			.split("\n")
			.find((each) => each.startsWith("- `a.md`"));
		expect(line?.endsWith("…")).toBe(true);
		expect(line?.length).toBeLessThan(140);
	});

	test("one line names each folder and some short titles, and the brief reads it back", () => {
		const files = [
			"ops/errors.md",
			"ops/on-call.md",
			"shots/one.png",
			"a.md",
		].map(file);
		const documents = new Map([
			["ops/errors.md", { title: "Error codes", sentence: "Each code." }],
			["ops/on-call.md", { title: "On `call`", sentence: "One person." }],
			[
				"a.md",
				{ title: "A title that is far too long to name here", sentence: "" },
			],
		]);
		const text = indexText(files, documents, "Intro.");
		expect(text).toContain(
			"\n\nIn short: top of the folder, ops/ (Error codes; On call), shots/.\n",
		);
		expect(indexHolds(text)).toBe(
			"top of the folder, ops/ (Error codes; On call), shots/",
		);
		expect(indexHolds(indexText([], new Map(), "Intro."))).toBe("");
	});

	test("the line stays short: titles in turns, then top folders, then a count", () => {
		const many = folder([
			...numbered("adr", 80),
			...numbered("notes", 80),
			"wiki/Home.md",
		]);
		const line = indexHolds(indexText(many.files, many.documents, "Intro."));
		expect(line.length).toBeLessThanOrEqual(560);
		expect(line).toContain("wiki/ (Title of Home.md)");
		expect(line).toContain("adr/ (Title of 0001-a-decision.md; ");
		const wide = folder(
			Array.from({ length: 400 }, (_, i) => `top${i}/deep/notes.md`),
		);
		const tops = indexHolds(indexText(wide.files, wide.documents, "Intro."));
		expect(tops.length).toBeLessThanOrEqual(560);
		expect(tops.startsWith("top0/, top1/, top10/, ")).toBe(true);
		expect(tops).toMatch(/, and \d+ more folders$/);
	});
});
