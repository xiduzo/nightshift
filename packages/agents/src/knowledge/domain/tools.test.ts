import { describe, expect, test } from "bun:test";
import { type KnowledgeUse, knowledgeTools, useHit } from "./tools";

const HIT = {
	path: "wiki/deploy.md",
	title: "Deploy",
	section: "Rolling updates",
	line: 12,
	snippet: [
		{ text: "We ", match: false },
		{ text: "deploy", match: true },
		{ text: " at night.", match: false },
	],
};

type ReadFile = NonNullable<
	Awaited<ReturnType<Parameters<typeof knowledgeTools>[0]["readKnowledge"]>>
>;

function tools(
	options: {
		scope?: "one" | "any";
		file?: boolean;
		read?: Partial<ReadFile>;
	} = {},
) {
	const sizes: number[] = [];
	const uses: { projectId: string; use: KnowledgeUse }[] = [];
	const [search, read] = knowledgeTools(
		{
			searchKnowledge: async (_id, query) => (query === "none" ? [] : [HIT]),
			readKnowledge: async (_id, path, maxBytes) => {
				sizes.push(maxBytes);
				return options.file === false
					? null
					: {
							path,
							title: "Deploy",
							text: "Body.",
							size: 5,
							truncated: false,
							...options.read,
						};
			},
		},
		options.scope === "any"
			? { projectOf: async () => ({ id: "p2", name: "Shop" }) }
			: { project: { id: "p1" } },
		{ onUse: (projectId, use) => uses.push({ projectId, use }) },
	);
	if (!search || !read) throw new Error("two tools");
	return { search, read, uses, sizes };
}

describe("the knowledge tools", () => {
	test("search_knowledge and read_knowledge, with a project field only where they can work in more than one", () => {
		const one = tools();
		expect(one.search.name).toBe("search_knowledge");
		expect(one.read.name).toBe("read_knowledge");
		expect(Object.keys(one.search.inputSchema.properties)).toEqual([
			"query",
			"limit",
		]);
		expect(one.read.inputSchema.required).toEqual(["path"]);
		expect(
			Object.keys(tools({ scope: "any" }).search.inputSchema.properties),
		).toEqual(["project", "query", "limit"]);
	});

	test("a search answers its hits with the words found in bold, and the log keeps where", async () => {
		const { search, uses } = tools();
		expect(JSON.parse(await search.server({ query: " deploy " }))).toEqual([
			{
				path: "wiki/deploy.md",
				title: "Deploy",
				section: "Rolling updates",
				line: 12,
				excerpt: "We **deploy** at night.",
			},
		]);
		expect(uses).toEqual([
			{
				projectId: "p1",
				use: { kind: "search", query: "deploy", hits: [useHit(HIT)] },
			},
		]);
		expect(useHit(HIT)).toEqual({
			path: "wiki/deploy.md",
			section: "Rolling updates",
			line: 12,
			page: null,
			found: ["words"],
		});
	});

	test("the first hits come with the text of their section, the others with an excerpt", async () => {
		const spot = (line: number, size: number) => ({
			section: `Part ${line}`,
			line,
			snippet: [{ text: `excerpt ${line}`, match: false }],
			text: "x".repeat(size),
		});
		const [search] = knowledgeTools(
			{
				searchKnowledge: async () => [
					{ path: "a.md", title: "A", ...spot(2, 1500), also: [spot(9, 700)] },
					{ path: "b.md", title: "B", ...spot(3, 700) },
					{ path: "c.md", title: "C", ...spot(4, 100) },
				],
				readKnowledge: async () => null,
			},
			{ project: { id: "p1" } },
		);
		const hits = JSON.parse((await search?.server({ query: "x" })) ?? "[]");
		expect(hits).toEqual([
			{
				path: "a.md",
				title: "A",
				section: "Part 2",
				line: 2,
				text: "x".repeat(1500),
				also: [{ section: "Part 9", line: 9, text: "x".repeat(700) }],
			},
			{
				path: "b.md",
				title: "B",
				section: "Part 3",
				line: 3,
				excerpt: "excerpt 3",
			},
			{
				path: "c.md",
				title: "C",
				section: "Part 4",
				line: 4,
				excerpt: "excerpt 4",
			},
		]);
	});

	test("a hit names a file with nearly the same text, without its text", async () => {
		const [search] = knowledgeTools(
			{
				searchKnowledge: async () => [
					{
						path: "plan-v2.md",
						title: "Plan",
						section: "Part 2",
						line: 2,
						snippet: [],
						text: "The plan.",
						also: [
							{
								section: "Part 2",
								line: 4,
								snippet: [],
								text: "",
								copy: { path: "plan-v1.md", why: "older" as const },
							},
						],
					},
				],
				readKnowledge: async () => null,
			},
			{ project: { id: "p1" } },
		);
		const hits = JSON.parse((await search?.server({ query: "x" })) ?? "[]");
		expect(hits[0].also).toEqual([
			{ path: "plan-v1.md", section: "Part 2", line: 4, copy: "older" },
		]);
	});

	test("a hit says how old its text is, and where a web page came from", async () => {
		const hit = { title: "T", snippet: [], text: "x" };
		const [search] = knowledgeTools(
			{
				searchKnowledge: async () => [
					{
						...hit,
						path: "web/refunds.md",
						age: { day: "2026-11-02", of: "updated" as const },
						source: "https://example.com/docs/refunds",
					},
					{
						...hit,
						path: "meetings/2026-01-12.md",
						age: { day: "2026-01-12", of: "named" as const },
					},
					{
						...hit,
						path: "wiki/Home.md",
						age: { day: "2026-03-01", of: "changed" as const },
					},
					{ ...hit, path: "wiki/Old.md" },
					{
						title: "T",
						snippet: [{ text: "An excerpt.", match: false }],
						path: "wiki/Far.md",
						age: { day: "2026-03-01", of: "changed" as const },
					},
				],
				readKnowledge: async () => null,
			},
			{ project: { id: "p1" } },
		);
		const hits = JSON.parse((await search?.server({ query: "x" })) ?? "[]");
		expect(hits).toEqual([
			{
				path: "web/refunds.md",
				title: "T",
				updated: "2026-11-02",
				source: "https://example.com/docs/refunds",
				text: "x",
			},
			{
				path: "meetings/2026-01-12.md",
				title: "T",
				dated: "2026-01-12",
				text: "x",
			},
			{ path: "wiki/Home.md", title: "T", changed: "2026-03-01", text: "x" },
			{ path: "wiki/Old.md", title: "T", text: "x" },
			{ path: "wiki/Far.md", title: "T", excerpt: "An excerpt." },
		]);
	});

	test("a read starts with the day of the text, and the address when the read starts below it", async () => {
		const file = {
			path: "web/refunds.md",
			title: "Refunds",
			text: "Body.",
			size: 20_000,
			truncated: false,
			age: { day: "2026-11-20", of: "read" as const },
			source: "https://example.com/docs/refunds",
		};
		const read = (from?: { line: number; page: null }) =>
			knowledgeTools(
				{
					searchKnowledge: async () => [],
					readKnowledge: async () => ({ ...file, ...(from ? { from } : {}) }),
				},
				{ project: { id: "p1" } },
			)[1]?.server({ path: file.path, ...(from ? { line: from.line } : {}) });
		expect(await read()).toBe(
			"web/refunds.md: Refunds. Night Shift read it from the web on 2026-11-20.\n\nBody.",
		);
		expect(await read({ line: 40, page: null })).toBe(
			"web/refunds.md: Refunds. The file is 20 KB. Night Shift read it from the web on 2026-11-20. This is from line 40 to the end. The file ends here. Source: https://example.com/docs/refunds\n\nBody.",
		);
	});

	test("a read that starts inside a table says that its first lines repeat the header", async () => {
		const [, read] = knowledgeTools(
			{
				searchKnowledge: async () => [],
				readKnowledge: async () => ({
					path: "stock.md",
					title: "Stock",
					text: "| Thing | Count |\n| --- | --- |\n| item 200 | 200 |",
					size: 20_000,
					truncated: true,
					from: { line: 205, page: null },
					next: { line: 206, page: null },
					tableHead: 3,
				}),
			},
			{ project: { id: "p1" } },
		);
		expect(await read?.server({ path: "stock.md", line: 205 })).toBe(
			"stock.md: Stock. The file is 20 KB. This is lines 205 to 205. It starts inside a table: its first 2 lines repeat the header of the table, from line 3. To read on, call read_knowledge with line 206.\n\n| Thing | Count |\n| --- | --- |\n| item 200 | 200 |",
		);
	});

	test("a hit says how strong its match is", async () => {
		const hit = { path: "a.md", title: "A", snippet: [] };
		const [search] = knowledgeTools(
			{
				searchKnowledge: async () => [
					{ ...hit, match: "all" as const, words: ["deploy", "night"] },
					{ ...hit, match: "some" as const, words: ["deploy"] },
					{ ...hit, match: "meaning" as const, words: [] },
				],
				readKnowledge: async () => null,
			},
			{ project: { id: "p1" } },
		);
		const hits = JSON.parse((await search?.server({ query: "x" })) ?? "[]");
		expect(hits.map((h: { match: string }) => h.match)).toEqual([
			"all words",
			"some words: deploy",
			"by meaning only",
		]);
	});

	test("says what to do when a call finds nothing or gives no field", async () => {
		const { search } = tools({ scope: "any" });
		expect(await search.server({ query: "none" })).toBe(
			'No file in the knowledge of "Shop" matches "none". Try other words, or fewer.',
		);
		await expect(search.server({})).rejects.toThrow(
			"Give the words to look for in `query`.",
		);
		const { read } = tools({ file: false });
		expect(await read.server({ path: "wiki/gone.md" })).toBe(
			'The project\'s knowledge has no file "wiki/gone.md". Call search_knowledge for the paths.',
		);
		await expect(read.server({ path: " " })).rejects.toThrow(
			"Give the file's path in `path`, as search_knowledge gives it.",
		);
	});

	test("a read answers the file's path, title and text", async () => {
		const { read, uses } = tools();
		expect(await read.server({ path: "wiki/deploy.md" })).toBe(
			"wiki/deploy.md: Deploy\n\nBody.",
		);
		expect(uses[0]?.use).toEqual({
			kind: "read",
			path: "wiki/deploy.md",
			found: true,
		});
	});

	test("a read of a hit answers its section, what is before and after it, and the line to read on from", async () => {
		const { read, uses, sizes } = tools({
			read: {
				size: 110 * 1024,
				from: { line: 310, page: null },
				next: { line: 353, page: null },
				section: { text: "Rolling updates", line: 310, level: 2 },
				before: [{ text: "Install", line: 250, level: 2 }],
				after: [
					{ text: "Backups", line: 353, level: 2 },
					{ text: "Restore", line: 400, level: 2 },
				],
			},
		});
		const spot = { section: "Rolling updates", line: 322 };
		expect(await read.server({ path: "wiki/deploy.md", ...spot })).toBe(
			'wiki/deploy.md: Deploy. The file is 110 KB. This is the section "Rolling updates", lines 310 to 352. Before it: "Install" (line 250). After it: "Backups" (line 353), "Restore" (line 400). To read on, call read_knowledge with line 353.\n\nBody.',
		);
		expect(sizes).toEqual([8 * 1024]);
		expect(uses[0]?.use).toMatchObject({ kind: "read", from: spot });
	});

	test("a read that stops before the end of its section, or starts below its heading, says so", async () => {
		const cut = tools({
			read: {
				size: 110 * 1024,
				truncated: true,
				from: { line: 620, page: null },
				next: { line: 700, page: null },
				section: { text: "Rolling updates", line: 310, level: 2 },
			},
		});
		expect(await cut.read.server({ path: "wiki/deploy.md", line: 620 })).toBe(
			'wiki/deploy.md: Deploy. The file is 110 KB. This is lines 620 to 699 of the section "Rolling updates", which starts at line 310. To read on, call read_knowledge with line 700.\n\nBody.',
		);
		const last = tools({
			read: { size: 9000, from: { line: 80, page: null } },
		});
		expect(await last.read.server({ path: "wiki/deploy.md", line: 80 })).toBe(
			"wiki/deploy.md: Deploy. The file is 9 KB. This is from line 80 to the end. The file ends here.\n\nBody.",
		);
		const pdf = tools({
			read: {
				size: 90000,
				truncated: true,
				from: { line: 4, page: 2 },
				next: { line: 1, page: 5 },
			},
		});
		expect(
			await pdf.read.server({ path: "wiki/deploy.pdf", page: 2, line: 4 }),
		).toBe(
			"wiki/deploy.pdf: Deploy. The file is 88 KB. This is from page 2, line 4. To read on, call read_knowledge with page 5 and line 1.\n\nBody.",
		);
	});

	test("a hit in a small file answers the whole file", async () => {
		const { read } = tools({ read: { from: { line: 1, page: null } } });
		expect(
			await read.server({ path: "wiki/deploy.md", section: "Later", line: 9 }),
		).toBe(
			"wiki/deploy.md: Deploy. The file is 1 KB. This is the whole file.\n\nBody.",
		);
	});

	test("a section that is not there, and a file larger than a read, answer the start with the headings and their lines", async () => {
		const outline = [
			{ text: "Deploy", line: 1, level: 1 },
			{ text: "Rolling updates", line: 310, level: 2 },
		];
		const missed = tools({ read: { size: 9000, outline } });
		expect(
			await missed.read.server({ path: "wiki/deploy.md", section: "Gone" }),
		).toBe(
			'wiki/deploy.md: Deploy. The file is 9 KB. It has no section "Gone": this is its start.\nIts headings, each with its line. Call read_knowledge with a line to read from there:\nDeploy (1)\n  Rolling updates (310)\n\nBody.',
		);
		const large = tools({
			read: {
				size: 300 * 1024,
				truncated: true,
				outline,
				next: { line: 1201, page: null },
			},
		});
		expect(await large.read.server({ path: "wiki/deploy.md" })).toBe(
			"wiki/deploy.md: Deploy. The file is 300 KB. This is its first 64 KB, to line 1200. To read the rest, call read_knowledge with line 1201: you get the text from there, a part at a time.\nIts headings, each with its line. Call read_knowledge with a line to read from there:\nDeploy (1)\n  Rolling updates (310)\n\nBody.",
		);
		expect(large.sizes).toEqual([64 * 1024]);
		const pages = tools({
			read: {
				size: 300 * 1024,
				truncated: true,
				next: { line: 1, page: 12 },
			},
		});
		expect(await pages.read.server({ path: "wiki/deploy.md" })).toContain(
			"This is its first 64 KB, to page 11. To read the rest, call read_knowledge with page 12: you get",
		);
	});
});
