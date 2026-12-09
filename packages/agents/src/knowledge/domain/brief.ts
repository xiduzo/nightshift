import { KNOWLEDGE_INDEX_FILE } from "@nightshift/flows";

export const KNOWLEDGE_TOOLS = {
	searchKnowledge: "search_knowledge",
	readKnowledge: "read_knowledge",
} as const;

export const SEARCH_DEFAULT = 10;
export const SEARCH_MAX = 50;
export const READ_BYTES = 100 * 1024;
export const SPOT_BYTES = 8 * 1024;

export function kilobytes(bytes: number): string {
	return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const KNOWLEDGE_TOOLS_INSTRUCTION = `To find something in the project knowledge, call \`${KNOWLEDGE_TOOLS.searchKnowledge}\` with a few keywords or a question. It finds sections of files by their words, and by their meaning when this computer can. PDF and Word files too. Then read a file it gives with \`${KNOWLEDGE_TOOLS.readKnowledge}\`: give the hit's section, page or line to read from there.`;

type JsonSchemaProperty = { type: string; description: string };

export const PROJECT_PROPERTY: JsonSchemaProperty = {
	type: "string",
	description:
		"The project: its id or name from list_projects. Leave it out for the project of the folder you work in.",
};

export const SEARCH_KNOWLEDGE_TOOL = {
	name: KNOWLEDGE_TOOLS.searchKnowledge,
	description:
		"Search the project's knowledge: the files besides the code that agents read, such as a wiki, web pages, work items, PDF and Word files. It finds by keyword, and also by meaning when this computer can, so a question in other words finds an answer too. Returns the best files first, each with its path, title, the section (its heading and line, and page for a PDF) and an excerpt with the words found in bold. Every word must match, else some of them. Keep a phrase together in quotes. End a word with * to match its start. Read a file with read_knowledge: give it the hit's section, page or line to read from there.",
	properties: {
		query: {
			type: "string",
			description:
				'The words to look for. Example: deploy "release notes" config*',
		},
		limit: {
			type: "number",
			description: `At most this many files. Default ${SEARCH_DEFAULT}, at most ${SEARCH_MAX}.`,
		},
	} satisfies Record<string, JsonSchemaProperty>,
	required: ["query"],
};

export const READ_KNOWLEDGE_TOOL = {
	name: KNOWLEDGE_TOOLS.readKnowledge,
	description: `Read a file of the project's knowledge by its path, as search_knowledge gives it. Give the section and line of a hit (and the page, for a PDF): you get that section, at most ${kilobytes(SPOT_BYTES)}, with the headings before and after it and the line to read on from. A file that fits in ${kilobytes(SPOT_BYTES)} comes whole. With only a path you get the file from its start, at most ${kilobytes(READ_BYTES)}, and the headings of a larger file with their lines. For a PDF or Word file, the text in it.`,
	properties: {
		path: {
			type: "string",
			description:
				"The file's path in the knowledge, from search_knowledge. Example: wiki/Home.md",
		},
		section: {
			type: "string",
			description:
				"Read this section: its heading, as search_knowledge gives it. Give the hit's line too. Example: Rolling updates",
		},
		page: {
			type: "number",
			description: "Read from this page of a PDF, from search_knowledge.",
		},
		line: {
			type: "number",
			description:
				"The line of a search hit, or a line that an earlier read gave to read on from: of the file, or of the page you give.",
		},
	} satisfies Record<string, JsonSchemaProperty>,
	required: ["path"],
};

export const KNOWLEDGE_INDEX_INTRO =
	"Night Shift writes this file. It is a map of this folder, not a list of every file. Each folder shows its documents (text, PDF and Word files) with their title and first sentence, and a count of its other files. A large folder shows only names or a count. To find what is not here, search the knowledge, or use grep and ls in the folder.";

export const KNOWLEDGE_TERMINAL_INSTRUCTION =
	"search_knowledge finds files in the project's knowledge by keyword, and by meaning when this computer can: the wiki, pages and notes besides the code. read_knowledge reads one of them, and each file is a resource too. The tools work in the project of the folder you work in, or the one you name in `project` (list_projects).";

export function knowledgeEnv(folder: string): Record<string, string> {
	return { NS_KNOWLEDGE: folder };
}

const KEPT_NOTES_INTRO =
	"People kept these notes about this project. Follow them:";

const TRIAL_NOTES_INTRO =
	"Night Shift learned these from earlier runs. Check each one before you use it. If one is wrong, name it in your report.";

export type BriefNote = { id: string; text: string; trial?: boolean };

function notesBlock(intro: string, notes: readonly BriefNote[]): string[] {
	if (notes.length === 0) return [];
	return [
		`${intro}\n${notes.map((note) => `- [${note.id}] ${note.text}`).join("\n")}`,
	];
}

export function knowledgeBrief<Tool>(input: {
	folder: string;
	tools: readonly Tool[];
	learnings: boolean;
	notes?: readonly BriefNote[];
}): KnowledgeBrief<Tool> {
	const { folder, tools, learnings, notes = [] } = input;
	const where = `Project knowledge is in ${folder}. Read ${KNOWLEDGE_INDEX_FILE} there first, then grep the folder for what you need. Do not change the folder.`;
	return {
		env: knowledgeEnv(folder),
		addDirs: [folder],
		instructions: [
			where,
			...notesBlock(
				KEPT_NOTES_INTRO,
				notes.filter((note) => !note.trial),
			),
			...notesBlock(
				TRIAL_NOTES_INTRO,
				notes.filter((note) => note.trial),
			),
		].join("\n\n"),
		tools,
		toolsInstruction: KNOWLEDGE_TOOLS_INSTRUCTION,
		...(learnings || notes.length > 0
			? {
					report: {
						...(learnings ? { learnings: true as const } : {}),
						...(notes.length > 0
							? { notes: notes.map((note) => note.id) }
							: {}),
					},
				}
			: {}),
	};
}

export type KnowledgeBrief<Tool> = {
	env: Record<string, string>;
	addDirs: string[];
	instructions: string;
	tools: readonly Tool[];
	toolsInstruction: string;
	report?: { learnings?: true; notes?: string[] };
};
