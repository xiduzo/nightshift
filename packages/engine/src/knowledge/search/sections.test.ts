import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { Document } from "@langchain/core/documents";
import { index } from "@langchain/core/indexing";
import { createSearchTables } from "../../search-index/tables";
import {
	BunSqliteRecordManager,
	BunSqliteVectorStore,
} from "../../search-index/vectors";
import { SynonymEmbeddings } from "../../testing/embeddings";
import { embedText, sectionId } from "./domain/sections";
import { splitSections } from "./test-support";

const open = () => {
	const db = new Database(":memory:");
	createSearchTables(db);
	return db;
};

describe("index() on bun:sqlite", () => {
	test("embeds only new sections, drops changed ones, and removes a file's with full cleanup", async () => {
		const db = open();
		const embeddings = new SynonymEmbeddings();
		const records = new BunSqliteRecordManager(db, "knowledge:p1");
		const store = new BunSqliteVectorStore(embeddings, db, "p1");
		const files: Record<string, string> = {
			"a.md": "# Cars\n\nA car is a vehicle.",
			"b.md": "# Cats\n\nA kitten is a cat.",
			"c.md": "# Money\n\nWhat it costs.",
		};
		const docs = async (fs: Record<string, string>) =>
			(
				await Promise.all(
					Object.entries(fs).map(([path, text]) => splitSections(path, text)),
				)
			)
				.flat()
				.map(
					(doc) =>
						new Document({
							pageContent: doc.pageContent,
							metadata: { path: doc.metadata.path },
						}),
				);
		const run = async (fs: Record<string, string>) => {
			embeddings.embedded = 0;
			const result = await index({
				docsSource: await docs(fs),
				recordManager: records,
				vectorStore: store,
				options: { cleanup: "full", sourceIdKey: "path" },
			});
			return { ...result, embedded: embeddings.embedded, rows: store.count() };
		};

		expect(await run(files)).toEqual({
			numAdded: 3,
			numDeleted: 0,
			numUpdated: 0,
			numSkipped: 0,
			embedded: 3,
			rows: 3,
		});
		expect(await run(files)).toMatchObject({
			numAdded: 0,
			numDeleted: 0,
			numSkipped: 3,
			embedded: 0,
			rows: 3,
		});
		const edited = {
			...files,
			"a.md": "# Cars\n\nAn automobile is a vehicle.",
		};
		expect(await run(edited)).toMatchObject({
			numAdded: 1,
			numDeleted: 1,
			numSkipped: 2,
			embedded: 1,
			rows: 3,
		});
		const rest: Record<string, string> = { ...edited };
		delete rest["b.md"];
		expect(await run(rest)).toMatchObject({
			numAdded: 0,
			numDeleted: 1,
			numSkipped: 2,
			embedded: 0,
			rows: 2,
		});
	});
});

describe("sections", () => {
	test("changes id with the file's path, its title and the heading path", () => {
		const id = sectionId("a.md", "Title", "", "A car.");
		expect(sectionId("b.md", "Title", "", "A car.")).not.toBe(id);
		expect(sectionId("a.md", "Other", "", "A car.")).not.toBe(id);
		expect(sectionId("a.md", "Title", "Garage", "A car.")).not.toBe(id);
	});

	test("cut markdown by heading, each with its heading and the line it starts on", async () => {
		const long = "word ".repeat(300).trim();
		const text = `# Guide\n\nIntro.\n\n## Install\n\n${long}\n\n## Deploy\n\n\`\`\`sh\n# not a heading\n\`\`\`\n\nShip it.\n`;
		const sections = await splitSections("wiki/guide.md", text);
		expect(sections.length).toBeGreaterThan(2);
		const deploy = sections.find((s) => s.pageContent.includes("Ship it."));
		expect(deploy?.metadata.heading).toBe("Deploy");
		expect(deploy?.pageContent.startsWith("## Deploy")).toBe(true);
		const lines = text.split("\n");
		expect(lines[(deploy?.metadata.line ?? 0) - 1]).toBe("## Deploy");
		expect(sections[0]?.metadata).toEqual({
			path: "wiki/guide.md",
			heading: "Guide",
			headingPath: "Guide",
			line: 1,
			page: null,
		});
	});

	test("carry the headings open where they start, one per level", async () => {
		const text = [
			"---",
			"# not a heading",
			"---",
			"# Vectors",
			"",
			"Intro.",
			"",
			`## 4 The plan\n\n${"word ".repeat(300).trim()}`,
			"",
			`### 4.3 The threshold\n\n${"word ".repeat(300).trim()}\n\nTen points.`,
			"",
			`## 5 Risks\n\n${"word ".repeat(300).trim()}\n\nNone.`,
		].join("\n");
		const sections = await splitSections("v.md", text);
		const under = (words: string) =>
			sections.find((s) => s.pageContent.includes(words))?.metadata;
		expect(under("Intro.")?.headingPath).toBe("");
		expect(under("Ten points.")?.headingPath).toBe(
			"Vectors › 4 The plan › 4.3 The threshold",
		);
		expect(under("Ten points.")?.heading).toBe("4.3 The threshold");
		expect(under("None.")?.headingPath).toBe("Vectors › 5 Risks");
	});

	test("give the model the title and the headings above, each once", () => {
		expect(embedText("Vectors", "", "Text.")).toBe("Vectors\n\nText.");
		expect(embedText("Vectors", "Plan › Limit", "Text.")).toBe(
			"Vectors › Plan › Limit\n\nText.",
		);
		expect(embedText("Vectors", "Vectors › Plan", "Text.")).toBe(
			"Vectors › Plan\n\nText.",
		);
		expect(embedText("Vectors", "Vectors", "Text.")).toBe("Vectors\n\nText.");
		expect(
			embedText("Vectors", "Vectors › Plan › Limit", "### Limit\nTen."),
		).toBe("Vectors › Plan\n\n### Limit\nTen.");
		expect(embedText("Vec", "Vectors › Plan", "Text.")).toBe(
			"Vec › Vectors › Plan\n\nText.",
		);
	});

	test("keep a document's pages, and give an empty file one empty section", async () => {
		const pages = [
			new Document({
				pageContent: "Page one.",
				metadata: { loc: { pageNumber: 1 } },
			}),
			new Document({ pageContent: "", metadata: { loc: { pageNumber: 2 } } }),
			new Document({
				pageContent: "Page three.",
				metadata: { loc: { pageNumber: 3 } },
			}),
		];
		const sections = await splitSections("a.pdf", pages);
		expect(sections.map((s) => [s.pageContent, s.metadata.page])).toEqual([
			["Page one.", 1],
			["Page three.", 3],
		]);
		expect(await splitSections("empty.txt", "  \n")).toEqual([
			expect.objectContaining({
				pageContent: "",
				metadata: {
					path: "empty.txt",
					heading: null,
					headingPath: "",
					line: 1,
					page: null,
				},
			}),
		]);
	});
});

describe("sections keep a block whole", () => {
	const filler = (words: number) => "word ".repeat(words).trim();
	const row = (n: number) =>
		`| shelf-${n} | ${"box ".repeat(12).trim()} | team-${n} |`;
	const table = (rows: number) =>
		[
			"| Shelf | Holds | Team |",
			"| --- | --- | --- |",
			...Array.from({ length: rows }, (_, n) => row(n)),
		].join("\n");
	const texts = async (text: string) =>
		(await splitSections("guide.md", text)).map((s) => s.pageContent);

	test("a table over the section size stays in one section, under its heading", async () => {
		const whole = table(30);
		expect(whole.length).toBeGreaterThan(1200);
		const text = `# Shelves\n\n${filler(200)}\n\n## List\n\n${whole}\n\n${filler(200)}\n`;
		const sections = await splitSections("guide.md", text);
		const holder = sections.filter((s) => s.pageContent.includes("shelf-"));
		expect(holder).toHaveLength(1);
		expect(holder[0]?.pageContent).toBe(`## List\n\n${whole}`);
		expect(holder[0]?.metadata.heading).toBe("List");
	});

	test("a table that is too long is cut between rows, and each part starts with the header row", async () => {
		const long = table(120);
		const sections = await splitSections(
			"guide.md",
			`# Shelves\n\n${long}\n\nEnd.\n`,
		);
		const parts = sections.filter((s) => s.pageContent.includes("shelf-"));
		expect(parts.length).toBeGreaterThan(3);
		for (const part of parts) {
			expect(part.pageContent).toContain(
				"| Shelf | Holds | Team |\n| --- | --- | --- |\n| shelf-",
			);
			expect(part.pageContent.length).toBeLessThanOrEqual(1300);
		}
		const rows = parts.flatMap((part) =>
			part.pageContent.split("\n").filter((line) => line.includes("shelf-")),
		);
		expect(rows).toEqual(Array.from({ length: 120 }, (_, n) => row(n)));
		const lines = `# Shelves\n\n${long}`.split("\n");
		const second = parts[1];
		expect(lines[(second?.metadata.line ?? 0) - 1]).toBe(
			second?.pageContent.split("\n")[2],
		);
	});

	test("a code block stays whole, and one that is too long keeps its opening line in each part", async () => {
		const short = `\`\`\`sh\n# not a heading\n${"run step\n".repeat(150)}\`\`\``;
		expect(short.length).toBeGreaterThan(1200);
		const one = await texts(`# Run\n\n${filler(150)}\n\n${short}\n\nDone.\n`);
		expect(one.filter((text) => text.includes("run step"))).toHaveLength(1);
		expect(one.find((text) => text.includes("run step"))).toContain(short);

		const long = `\`\`\`python\n${Array.from({ length: 400 }, (_, n) => `step_${n}()`).join("\n")}\n\`\`\``;
		const parts = (await texts(`# Run\n\n${long}\n`)).filter((text) =>
			text.includes("step_"),
		);
		expect(parts.length).toBeGreaterThan(2);
		for (const part of parts) {
			expect(part).toMatch(/(^|\n)```python\nstep_/);
			expect(part.endsWith("\n```")).toBe(true);
		}
		expect(
			parts.flatMap((part) => part.match(/step_\d+\(\)/g) ?? []),
		).toHaveLength(400);
	});

	test("a heading never stands alone: it joins the section that follows it", async () => {
		const text = [
			"# Guide",
			"",
			"## Install",
			"",
			"### On a laptop",
			"",
			filler(230),
			"",
			"### On a server",
			"",
			table(30),
			"",
			"## Last words",
		].join("\n");
		const sections = await splitSections("guide.md", text);
		for (const section of sections) {
			const body = section.pageContent
				.split("\n")
				.filter((line) => !line.startsWith("#"))
				.join("")
				.trim();
			expect(body).not.toBe("");
		}
		expect(sections[0]?.pageContent.startsWith("# Guide\n\n## Install")).toBe(
			true,
		);
		expect(
			sections.find((s) => s.pageContent.includes("shelf-0"))?.pageContent,
		).toStartWith("### On a server");
	});

	test("a list item stays whole, and a long item is cut at its own items", async () => {
		const item = (n: number) => `- **Rule ${n}.** ${filler(60)} end-${n}.`;
		const text = `# Rules\n\n${Array.from({ length: 12 }, (_, n) => item(n)).join("\n")}\n`;
		const sections = await texts(text);
		expect(sections.length).toBeGreaterThan(2);
		for (let n = 0; n < 12; n++) {
			expect(sections.some((section) => section.includes(item(n)))).toBe(true);
		}

		const nested = `- Outline\n${Array.from({ length: 40 }, (_, n) => `  - Point ${n}: ${filler(25)} end-${n}.`).join("\n")}\n`;
		expect(nested.length).toBeGreaterThan(3600);
		const parts = await texts(nested);
		for (let n = 0; n < 40; n++) {
			expect(parts.filter((part) => part.includes(`Point ${n}:`))).toHaveLength(
				1,
			);
			expect(parts.some((part) => part.includes(`end-${n}.`))).toBe(true);
		}
	});

	test("no section is over the hard limit, also for a paragraph with no break", async () => {
		const sections = await texts(
			`# Long\n\n${filler(2000)}\n\n${table(120)}\n`,
		);
		expect(
			Math.max(...sections.map((text) => text.length)),
		).toBeLessThanOrEqual(3600);
		expect(sections[0]?.startsWith("# Long\n\nword")).toBe(true);
	});
});
