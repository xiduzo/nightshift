import {
	KNOWLEDGE_TOOLS,
	kilobytes,
	PROJECT_PROPERTY,
	READ_BYTES,
	READ_KNOWLEDGE_TOOL,
	SEARCH_DEFAULT,
	SEARCH_KNOWLEDGE_TOOL,
	SEARCH_MAX,
} from "./brief";

type KnowledgeToolHit = {
	path: string;
	title: string;
	section?: string | null;
	line?: number;
	page?: number | null;
	snippet: { text: string; match: boolean }[];
	found?: ("words" | "meaning")[];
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
	  };

export type KnowledgeReadFrom = {
	section?: string;
	line?: number;
	page?: number;
};

type KnowledgeToolFile = {
	path: string;
	title: string;
	text: string;
	size: number;
	truncated: boolean;
	from?: { line: number; page: number | null };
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

function spotLine(from: { line: number; page: number | null }): string {
	return from.page !== null
		? `page ${from.page}, line ${from.line}`
		: `line ${from.line}`;
}

function field(args: unknown, key: string): unknown {
	return typeof args === "object" && args !== null
		? (args as Record<string, unknown>)[key]
		: undefined;
}

function excerpt(hit: KnowledgeToolHit): string {
	return hit.snippet
		.map((part) => (part.match ? `**${part.text}**` : part.text))
		.join("");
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
				return JSON.stringify(
					hits.map((hit) => ({
						path: hit.path,
						title: hit.title,
						...(hit.section ? { section: hit.section } : {}),
						...(hit.page ? { page: hit.page } : {}),
						...(hit.line !== undefined && hit.line > 1
							? { line: hit.line }
							: {}),
						...(hit.found?.length === 1 && hit.found[0] === "meaning"
							? { foundBy: "meaning" }
							: {}),
						excerpt: excerpt(hit),
					})),
					null,
					2,
				);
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
					READ_BYTES,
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
					? file.truncated
						? ` This is ${kilobytes(READ_BYTES)} from ${spotLine(file.from)}.`
						: ` This is the text from ${spotLine(file.from)} on.`
					: file.truncated
						? ` This is its first ${kilobytes(READ_BYTES)}.`
						: "";
				const missed =
					from && !file.from
						? ` It has no ${from.section ? `section "${from.section}"` : "such page or line"}: this is its start.`
						: "";
				const head =
					file.truncated || file.from || missed
						? `${file.path}: ${file.title}. The file is ${kilobytes(file.size)}.${where}${missed}`
						: `${file.path}: ${file.title}`;
				return `${head}\n\n${file.text}`;
			},
		},
	];
}
