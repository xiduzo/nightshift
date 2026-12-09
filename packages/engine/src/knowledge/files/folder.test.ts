import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
	mkdir,
	mkdtemp,
	readFile,
	rm,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Document } from "@langchain/core/documents";
import { asDate, now } from "@nightshift/time";
import type { DocumentMetadata } from "../../file-loaders/file-loaders";
import { tinyDocx, tinyPdf } from "../../testing/documents";
import { fsKnowledgeFolders as createKnowledgeFolders } from "./adapters/out/fs-knowledge-folders";
import { describeFile } from "./domain/describe";
import { indexFolder } from "./test-support";

let dataDir: string;
beforeEach(async () => {
	dataDir = await mkdtemp(join(tmpdir(), "nightshift-knowledge-"));
});
afterEach(async () => {
	await rm(dataDir, { recursive: true, force: true });
});

const put = async (dir: string, path: string, text: string) => {
	await mkdir(join(dir, path, ".."), { recursive: true });
	await writeFile(join(dir, path), text);
};

const writeIndex = async () =>
	indexFolder(await createKnowledgeFolders(dataDir).scan("p1"));

describe("the knowledge folder", () => {
	test("is per project, under the data folder, and refuses an id that leaves it", () => {
		const folders = createKnowledgeFolders(dataDir);
		expect(folders.folder("p1")).toBe(join(dataDir, "knowledge", "p1"));
		expect(() => folders.folder("../p1")).toThrow();
		expect(() => folders.folder("a/b")).toThrow();
	});

	test("lists its files, but not the index, hidden files or the proposals", async () => {
		const folders = createKnowledgeFolders(dataDir);
		const dir = await folders.ensure("p1");
		await put(dir, "wiki/Home.md", "# Home\n");
		await put(dir, ".git/HEAD", "x");
		await put(dir, "repo/.git/objects/pack/a.pack", "x");
		await put(dir, "INDEX.md", "old");
		await put(dir, "learnings/proposed/r1.md", "- a note");
		await put(dir, "learnings/accepted/r0.md", "- kept");
		const { readable: files } = await folders.scan("p1");
		expect(files.map((f) => f.path)).toEqual([
			"learnings/accepted/r0.md",
			"wiki/Home.md",
		]);
		expect(files[1]?.size).toBe(7);
		expect((await folders.scan("none")).readable).toEqual([]);
	});

	test("writes the index as a map of its folders, and again only when it is stale", async () => {
		const folders = createKnowledgeFolders(dataDir);
		const dir = await folders.ensure("p1");
		await put(
			dir,
			"wiki/Home.md",
			"---\ntitle: Home page\n---\n# Welcome\n\nThe wiki of the project. It has more.\n",
		);
		await put(dir, "notes.txt", "Plain words here.\n");
		await put(dir, "diagram.png", "png");
		await writeIndex();
		const index = join(dir, "INDEX.md");
		const first = await readFile(index, "utf8");
		expect(first).toContain("3 files: 2 documents, 1 image.");
		expect(first).toContain(
			"## Top of the folder\n- `notes.txt`: notes. Plain words here\nAlso 1 image.",
		);
		expect(first).toContain(
			"## wiki/\n- `Home.md`: Home page. The wiki of the project",
		);
		expect(first).not.toContain("diagram.png");

		await writeFile(index, `${first}kept by hand\n`);
		const past = asDate(now() - 60_000);
		await utimes(join(dir, "wiki/Home.md"), past, past);
		await utimes(join(dir, "wiki"), past, past);
		await utimes(join(dir, "notes.txt"), past, past);
		await utimes(join(dir, "diagram.png"), past, past);
		await writeIndex();
		expect(await readFile(index, "utf8")).toContain("kept by hand");

		await rm(join(dir, "diagram.png"));
		await writeIndex();
		const second = await readFile(index, "utf8");
		expect(second).not.toContain("kept by hand");
		expect(second).toContain("2 files: 2 documents.");

		await writeFile(index, `${second}kept by hand\n`);
		const old = asDate(now() - 30_000);
		await utimes(index, old, old);
		await put(dir, "notes.txt", "New words.\n");
		await writeIndex();
		expect(await readFile(index, "utf8")).toContain("New words");
	});

	test("an empty folder says so", async () => {
		const folders = createKnowledgeFolders(dataDir);
		await writeIndex();
		expect(
			await readFile(join(folders.folder("p1"), "INDEX.md"), "utf8"),
		).toContain("No files yet.");
	});
});

describe("PDF and Word files in the index", () => {
	test("show the title and first sentence of their text", async () => {
		const folders = createKnowledgeFolders(dataDir);
		const dir = await folders.ensure("p1");
		await writeFile(
			join(dir, "release.pdf"),
			tinyPdf(["Release checklist", "We ship on Fridays. Then we rest."]),
		);
		await writeFile(
			join(dir, "guide.docx"),
			tinyDocx("Onboarding guide", ["Every new teammate meets the wombat."]),
		);
		await writeIndex();
		const index = await readFile(join(dir, "INDEX.md"), "utf8");
		expect(index).toContain(
			"- `guide.docx`: Onboarding guide. Every new teammate meets the wombat",
		);
		expect(index).toContain(
			"- `release.pdf`: Release checklist. We ship on Fridays\n",
		);
	});

	test("an index of an older Night Shift is written again", async () => {
		const folders = createKnowledgeFolders(dataDir);
		const dir = await folders.ensure("p1");
		await put(dir, "a.md", "# A\n");
		await writeIndex();
		await writeFile(
			join(dir, "INDEX.md"),
			"# Knowledge index\n\n- `a.md`: A\n",
		);
		await writeIndex();
		expect(await readFile(join(dir, "INDEX.md"), "utf8")).toContain(
			"It is a map of this folder",
		);
	});

	test("a PDF's own title comes first, unless a program made it up", async () => {
		const folders = createKnowledgeFolders(dataDir);
		const dir = await folders.ensure("p1");
		await writeFile(
			join(dir, "plan.pdf"),
			tinyPdf(["We go on Monday. Then we rest."], { title: "Team plan" }),
		);
		await writeFile(
			join(dir, "export.pdf"),
			tinyPdf(["Exported notes", "We keep it short."], {
				title: "Microsoft Word - notes.docx",
			}),
		);
		await writeIndex();
		const index = await readFile(join(dir, "INDEX.md"), "utf8");
		expect(index).toContain("- `plan.pdf`: Team plan. We go on Monday\n");
		expect(index).toContain(
			"- `export.pdf`: Exported notes. We keep it short\n",
		);
	});

	test("the first short line without a stop is the title, else the file name", () => {
		const ofText = (text: string) =>
			describeFile("dir/f.pdf", {
				docs: [
					new Document<DocumentMetadata>({
						pageContent: text,
						metadata: { source: "f" },
					}),
				],
			});
		expect(ofText("Plan\nWe go. Later more.")).toEqual({
			title: "Plan",
			sentence: "We go",
		});
		expect(ofText("This is a sentence.\nMore.")).toEqual({
			title: "f",
			sentence: "This is a sentence",
		});
		expect(ofText("")).toEqual({ title: "f", sentence: "" });
	});

	test("one that does not open shows its name", () => {
		expect(describeFile("dir/f.pdf", { docs: null })).toEqual({
			title: "f.pdf",
			sentence: "",
		});
	});
});

describe("the title of a file", () => {
	const ofText = (text: string) => describeFile("dir/file.md", { text });

	test("is the first heading, with the first sentence, past code and quotes", () => {
		expect(
			ofText("Intro line first. More.\n\n```\ncode\n```\n> quote\n## Title\n"),
		).toEqual({ title: "Title", sentence: "Intro line first" });
		expect(ofText("")).toEqual({ title: "file", sentence: "" });
		expect(ofText("- a list item. Then.").sentence).toBe("a list item");
	});

	test("of a file that is not text is its name, whatever its bytes say", () => {
		expect(describeFile("dir/a.png", { text: "# Not a title" })).toEqual({
			title: "a.png",
			sentence: "",
		});
	});
});
