import {
	KNOWLEDGE_TOOLS,
	kilobytes,
	PROJECT_PROPERTY,
	READ_BYTES,
	READ_KNOWLEDGE_TOOL,
	SEARCH_DEFAULT,
	SEARCH_KNOWLEDGE_TOOL,
	SEARCH_MAX,
	SEARCH_TEXT_CHARS,
	SPOT_BYTES,
} from "./brief";

type KnowledgeToolSpot = {
	section?: string | null;
	line?: number;
	page?: number | null;
	snippet: { text: string; match: boolean }[];
	text?: string;
};

type KnowledgeToolAge = {
	age?: {
		day: string;
		of: "updated" | "published" | "named" | "read" | "changed";
	};
	source?: string;
};

const SOURCE_CHARS = 120;

const AGE_KEY = {
	updated: "updated",
	published: "published",
	named: "dated",
	read: "read",
	changed: "changed",
} as const;

const AGE_HEAD = {
	updated: "Its text was updated on",
	published: "Its text was published on",
	named: "Its path dates it",
	read: "Night Shift read it from the web on",
	changed: "It last changed here on",
} as const;

function ageFields(
	file: KnowledgeToolAge,
	withText: boolean,
): Record<string, string> {
	return {
		...(file.age && (withText || file.age.of !== "changed")
			? { [AGE_KEY[file.age.of]]: file.age.day }
			: {}),
		...(file.source ? { source: file.source.slice(0, SOURCE_CHARS) } : {}),
	};
}

function ageHead(file: KnowledgeToolAge): string {
	return file.age ? ` ${AGE_HEAD[file.age.of]} ${file.age.day}.` : "";
}

type KnowledgeToolHit = KnowledgeToolSpot &
	KnowledgeToolAge & {
		path: string;
		title: string;
		found?: ("words" | "meaning")[];
		match?: "all" | "some" | "meaning";
		words?: string[];
		also?: (KnowledgeToolSpot & {
			copy?: { path: string; why: "older" | "shorter" | "same" };
		})[];
	};

export type KnowledgeUseHit = {
	path: string;
	section: string | null;
	line: number;
	page: number | null;
	found: ("words" | "meaning")[];
};

export type KnowledgeUse =
	| { kind: "search"; query: string; hits: KnowledgeUseHit[] }
	| {
			kind: "read";
			path: string;
			found: boolean;
			from?: KnowledgeReadFrom;
			way?: "file";
	  };

export type KnowledgeReadFrom = {
	section?: string;
	line?: number;
	page?: number;
};

type KnowledgeToolStart = { line: number; page: number | null };

type KnowledgeToolHeading = { text: string; line: number; level: number };

type KnowledgeToolFile = KnowledgeToolAge & {
	path: string;
	title: string;
	text: string;
	size: number;
	truncated: boolean;
	from?: KnowledgeToolStart;
	next?: KnowledgeToolStart;
	section?: KnowledgeToolHeading;
	before?: KnowledgeToolHeading[];
	after?: KnowledgeToolHeading[];
	outline?: KnowledgeToolHeading[];
	tableHead?: number;
};

export type KnowledgePort = {
	searchKnowledge(
		projectId: string,
		query: string,
		limit: number,
	): Promise<KnowledgeToolHit[]>;
	readKnowledge(
		projectId: string,
		path: string,
		maxBytes: number,
		from?: KnowledgeReadFrom,
	): Promise<KnowledgeToolFile | null>;
};

type KnowledgeProject = { id: string; name?: string };

type KnowledgeScope =
	| { project: KnowledgeProject }
	| { projectOf: (args: unknown) => Promise<KnowledgeProject> };

type ToolFields = Record<string, { type: string; description: string }>;

export type KnowledgeToolSpec = {
	name: string;
	description: string;
	inputSchema: { type: "object"; properties: ToolFields; required: string[] };
	readOnly: true;
	server(args: unknown): Promise<string>;
};

function spotOf(args: unknown): KnowledgeReadFrom | undefined {
	const section = field(args, "section");
	const line = field(args, "line");
	const page = field(args, "page");
	const whole = (value: unknown) =>
		typeof value === "number" && Number.isInteger(value) && value > 0
			? value
			: undefined;
	const from: KnowledgeReadFrom = {
		...(typeof section === "string" && section.trim() !== ""
			? { section: section.trim().slice(0, 500) }
			: {}),
		...(whole(line) !== undefined ? { line: whole(line) } : {}),
		...(whole(page) !== undefined ? { page: whole(page) } : {}),
	};
	return Object.keys(from).length > 0 ? from : undefined;
}

const named = (headings: readonly KnowledgeToolHeading[]) =>
	headings.map((h) => `"${h.text}" (line ${h.line})`).join(", ");

function spotHead(file: KnowledgeToolFile, from: KnowledgeToolStart): string {
	const { next, section } = file;
	if (from.line === 1 && from.page === null && !next && !file.truncated) {
		return "This is the whole file.";
	}
	const paged = from.page !== null;
	const lines = paged
		? `from page ${from.page}, line ${from.line}`
		: next
			? `lines ${from.line} to ${next.line - 1}`
			: `from line ${from.line} to the end`;
	const where = !section
		? `This is ${lines}.`
		: section.line === from.line && !file.truncated
			? `This is the section "${section.text}", ${lines}.`
			: `This is ${lines} of the section "${section.text}"${section.line === from.line ? "" : `, which starts at line ${section.line}`}.`;
	const around = [
		file.before?.length ? `Before it: ${named(file.before)}.` : "",
		file.after?.length ? `After it: ${named(file.after)}.` : "",
	].filter((part) => part !== "");
	const table =
		file.tableHead === undefined
			? []
			: [
					`It starts inside a table: its first 2 lines repeat the header of the table, from line ${file.tableHead}.`,
				];
	const on = !next
		? "The file ends here."
		: `To read on, call ${KNOWLEDGE_TOOLS.readKnowledge} with ${next.page !== null ? `page ${next.page} and ` : ""}line ${next.line}.`;
	return [where, ...table, ...around, on].join(" ");
}

function startHead(file: KnowledgeToolFile): string {
	const { next } = file;
	const first = `This is its first ${kilobytes(READ_BYTES)}`;
	if (!next) return `${first}.`;
	const { page, line } = next;
	const to =
		page === null
			? `line ${line - 1}`
			: line > 1
				? `page ${page}, line ${line - 1}`
				: `page ${page - 1}`;
	const on =
		page === null
			? `line ${line}`
			: `page ${page}${line > 1 ? ` and line ${line}` : ""}`;
	return `${first}, to ${to}. To read the rest, call ${KNOWLEDGE_TOOLS.readKnowledge} with ${on}: you get the text from there, a part at a time.`;
}

function outlineText(outline: readonly KnowledgeToolHeading[]): string {
	const top = Math.min(...outline.map((h) => h.level));
	return [
		`Its headings, each with its line. Call ${KNOWLEDGE_TOOLS.readKnowledge} with a line to read from there:`,
		...outline.map((h) => `${"  ".repeat(h.level - top)}${h.text} (${h.line})`),
	].join("\n");
}

function field(args: unknown, key: string): unknown {
	return typeof args === "object" && args !== null
		? (args as Record<string, unknown>)[key]
		: undefined;
}

function excerpt(spot: KnowledgeToolSpot): string {
	return spot.snippet
		.map((part) => (part.match ? `**${part.text}**` : part.text))
		.join("");
}

function matchText(
	match: "all" | "some" | "meaning",
	words: readonly string[],
): string {
	if (match === "all") return "all words";
	if (match === "meaning") return "by meaning only";
	return `some words: ${words.join(", ")}`;
}

function hitsText(hits: readonly KnowledgeToolHit[]): string {
	let left = SEARCH_TEXT_CHARS;
	const where = (spot: KnowledgeToolSpot) => ({
		...(spot.section ? { section: spot.section } : {}),
		...(spot.page ? { page: spot.page } : {}),
		...(spot.line !== undefined && spot.line > 1 ? { line: spot.line } : {}),
	});
	const body = (spot: KnowledgeToolSpot) => {
		const text = spot.text ?? "";
		if (text === "" || text.length > left) {
			left = 0;
			return { excerpt: excerpt(spot) };
		}
		left -= text.length;
		return { text };
	};
	return JSON.stringify(
		hits.map((hit) => {
			const shown = body(hit);
			const also = (hit.also ?? []).map((spot) =>
				spot.copy
					? { path: spot.copy.path, ...where(spot), copy: spot.copy.why }
					: { ...where(spot), ...body(spot) },
			);
			return {
				path: hit.path,
				title: hit.title,
				...ageFields(hit, "text" in shown),
				...where(hit),
				...(hit.match ? { match: matchText(hit.match, hit.words ?? []) } : {}),
				...shown,
				...(also.length > 0 ? { also } : {}),
			};
		}),
		null,
		2,
	);
}

function knowledgeOf(project: KnowledgeProject): string {
	return project.name
		? `the knowledge of "${project.name}"`
		: "the project's knowledge";
}

export function useHit(hit: KnowledgeToolHit): KnowledgeUseHit {
	return {
		path: hit.path,
		section: hit.section ?? null,
		line: hit.line ?? 1,
		page: hit.page ?? null,
		found: hit.found ?? ["words"],
	};
}

export function knowledgeTools(
	port: KnowledgePort,
	scope: KnowledgeScope,
	options: { onUse?: (projectId: string, use: KnowledgeUse) => void } = {},
): KnowledgeToolSpec[] {
	const used = (projectId: string, use: KnowledgeUse) => {
		try {
			options.onUse?.(projectId, use);
		} catch (error) {
			console.warn("A use of the knowledge was not kept:", error);
		}
	};
	const chooses = "projectOf" in scope;
	const projectOf = async (args: unknown) =>
		"projectOf" in scope ? scope.projectOf(args) : scope.project;
	const withProject = (properties: ToolFields) =>
		chooses ? { project: PROJECT_PROPERTY, ...properties } : properties;
	return [
		{
			name: SEARCH_KNOWLEDGE_TOOL.name,
			description: SEARCH_KNOWLEDGE_TOOL.description,
			inputSchema: {
				type: "object",
				properties: withProject(SEARCH_KNOWLEDGE_TOOL.properties),
				required: SEARCH_KNOWLEDGE_TOOL.required,
			},
			readOnly: true,
			server: async (args: unknown) => {
				const query = field(args, "query");
				if (typeof query !== "string" || query.trim() === "") {
					throw new Error("Give the words to look for in `query`.");
				}
				const limit = field(args, "limit");
				const count =
					typeof limit === "number" && Number.isInteger(limit) && limit > 0
						? Math.min(limit, SEARCH_MAX)
						: SEARCH_DEFAULT;
				const project = await projectOf(args);
				const words = query.trim().slice(0, 1000);
				const hits = await port.searchKnowledge(project.id, words, count);
				used(project.id, {
					kind: "search",
					query: words,
					hits: hits.map(useHit),
				});
				if (hits.length === 0) {
					return `No file in ${knowledgeOf(project)} matches ${JSON.stringify(query.trim())}. Try other words, or fewer.`;
				}
				return hitsText(hits);
			},
		},
		{
			name: READ_KNOWLEDGE_TOOL.name,
			description: READ_KNOWLEDGE_TOOL.description,
			inputSchema: {
				type: "object",
				properties: withProject(READ_KNOWLEDGE_TOOL.properties),
				required: READ_KNOWLEDGE_TOOL.required,
			},
			readOnly: true,
			server: async (args: unknown) => {
				const path = field(args, "path");
				if (typeof path !== "string" || path.trim() === "") {
					throw new Error(
						"Give the file's path in `path`, as search_knowledge gives it.",
					);
				}
				const project = await projectOf(args);
				const from = spotOf(args);
				const file = await port.readKnowledge(
					project.id,
					path.trim(),
					from ? SPOT_BYTES : READ_BYTES,
					from,
				);
				used(project.id, {
					kind: "read",
					path: file?.path ?? path.trim(),
					found: file !== null,
					...(from ? { from } : {}),
				});
				if (!file) {
					const where = knowledgeOf(project);
					return `${where.charAt(0).toUpperCase()}${where.slice(1)} has no file "${path.trim()}". Call ${KNOWLEDGE_TOOLS.searchKnowledge} for the paths.`;
				}
				const where = file.from
					? ` ${spotHead(file, file.from)}`
					: from
						? ` It has no ${from.section ? `section "${from.section}"` : "such page or line"}: this is its start.`
						: file.truncated
							? ` ${startHead(file)}`
							: "";
				const outline = file.outline?.length
					? `\n${outlineText(file.outline)}`
					: "";
				const age = ageHead(file);
				const source =
					file.source && (file.from?.line ?? 1) > 1
						? ` Source: ${file.source.slice(0, SOURCE_CHARS)}`
						: "";
				const head = where
					? `${file.path}: ${file.title}. The file is ${kilobytes(file.size)}.${age}${where}${source}${outline}`
					: `${file.path}: ${file.title}${age === "" ? "" : `.${age}`}`;
				return `${head}\n\n${file.text}`;
			},
		},
	];
}
