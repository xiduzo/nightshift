import type { AssistantUsage } from "@nightshift/flows";

export const MAX_RUN_LEARNINGS = 5;

const LEARNING_LIMIT = 300;

/** How far a note of the Learner holds: the project, the flow of the run, or one node of that flow. */
const LEARNING_SCOPES = ["project", "flow", "node"] as const;

export const LEARN_OUTPUT = {
	type: "object",
	properties: {
		learnings: {
			type: "array",
			items: {
				type: "object",
				properties: {
					note: { type: "string" },
					scope: { type: "string", enum: LEARNING_SCOPES },
					node: { type: "string" },
				},
				required: ["note", "scope"],
				additionalProperties: false,
			},
			maxItems: MAX_RUN_LEARNINGS,
		},
	},
	required: ["learnings"],
	additionalProperties: false,
};

export function learnFromRunPrompt(evidence: string): string {
	return [
		"A Night Shift run of this project ended. Look back at it, and propose what the next agents of this project should know.",
		"",
		"# A learning",
		"",
		"- One fact about this project, its tools, its data or its environment that would have saved time or a mistake in this run.",
		'- It holds for later runs too. It is not a summary of this run and not a status, such as "the build failed".',
		'- It tells the next agent what to do or what to expect. Example: "The import needs the VPN. Check the connection before the first step."',
		'- It can be read alone. The agent that reads it does not see this run. Name the thing you mean: the tool, the file, the command. Never write "this step", "the run above", "as before" or other words that need this text.',
		"- One or two short sentences, plain text, no Markdown.",
		"- Never a secret, a password, a token or private data of a person.",
		"",
		"# Its scope",
		"",
		"Each learning goes only to the agents it helps. Give each one the narrowest scope that is true:",
		"",
		'- `node`: it holds for one step of this flow only. Give the id of that node in `node`: the name in brackets in the list of steps, such as `fix` in "Fix the tests (fix)".',
		"- `flow`: it holds for this flow, and not for the other flows of the project.",
		"- `project`: it holds for every flow of the project, such as a fact about its tools or its environment.",
		"",
		"# How to work",
		"",
		"1. Read the run below: what went wrong, what fixed it, and what a person answered and why.",
		"2. An answer of a person with a reason is the strongest evidence. Turn it into a rule the agents can follow.",
		"3. Leave out what the learnings of the project already say, at any scope. A learning there with `[flow ...]` or `[node ...]` in front holds for that flow or node only.",
		"4. Do not guess. When the run shows no lesson, give no learnings. An empty list is a good answer.",
		"",
		"# The answer",
		"",
		`Report the learnings in \`data.learnings\`: a list of at most ${MAX_RUN_LEARNINGS}, each with its \`note\`, its \`scope\` and, for a node, its \`node\`. Write one sentence in the summary: what you looked at.`,
		"",
		evidence,
	].join("\n");
}

/** One note of the Learner: its text, and how far it holds. `node`: the id of the node, for that scope. */
export type RunLearning = {
	text: string;
	scope?: (typeof LEARNING_SCOPES)[number];
	node?: string;
};

export type RunLearnings =
	| { kind: "learned"; notes: RunLearning[]; usage: AssistantUsage | null }
	| { kind: "error"; message: string; usage: AssistantUsage | null };

const text = (value: unknown) =>
	typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";

/**
 * The notes of the Learner's answer, at most `MAX_RUN_LEARNINGS`, each cut
 * at its limit. A note with no scope it knows has none: the caller gives
 * it the flow of the run.
 */
export function reportedLearnings(data: unknown): RunLearning[] {
	const list =
		typeof data === "object" && data !== null
			? (data as { learnings?: unknown }).learnings
			: undefined;
	if (!Array.isArray(list)) return [];
	return list
		.flatMap((item): RunLearning[] => {
			const of =
				typeof item === "object" && item !== null
					? (item as { note?: unknown; scope?: unknown; node?: unknown })
					: {};
			const note = text(of.note);
			if (note === "") return [];
			const scope = LEARNING_SCOPES.find((known) => known === of.scope);
			const node = text(of.node);
			return [
				{
					text:
						note.length > LEARNING_LIMIT
							? `${note.slice(0, LEARNING_LIMIT - 1).trimEnd()}…`
							: note,
					...(scope ? { scope } : {}),
					...(scope === "node" && node !== "" ? { node } : {}),
				},
			];
		})
		.slice(0, MAX_RUN_LEARNINGS);
}
