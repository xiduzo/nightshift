import {
	type AssistantUsage,
	isKeptNoteId,
	type NoteChange,
} from "@nightshift/flows";

export const MAX_RUN_LEARNINGS = 5;

/** What the evidence writes after the id of a kept note that the agents of the run got (`learningEvidence` of the engine). */
const GIVEN_MARK = "given to this run";

const LEARNING_LIMIT = 300;

/** How far a note of the Learner holds: the project, the flow of the run, or one node of that flow. */
const LEARNING_SCOPES = ["project", "flow", "node"] as const;

/**
 * What an item of the Learner's answer does (ADR 48): `add` a new note,
 * `replace` a kept note with a better one, or `retire` a kept note that
 * the run contradicts.
 */
const LEARNING_ACTIONS = ["add", "replace", "retire"] as const;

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
					action: { type: "string", enum: LEARNING_ACTIONS },
					kept: { type: "string" },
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
		"# The notes people kept",
		"",
		`The run below lists the notes people kept, each with its id in front. "${GIVEN_MARK}" marks a note that the agents of this run got before they started. A person decides on each change you propose: you change nothing yourself.`,
		"",
		"- `replace`: a kept note is almost right, and this run shows a better one. Give the id of the kept note in `kept` and the full new note in `note`. Prefer this to a new note that says nearly the same.",
		"- `retire`: this run contradicts a kept note. An agent had the note and the step still failed because the note is wrong, or a person answered against it. Give the id in `kept`, and write in `note` one sentence that says why. Use `project` as its scope.",
		"- Retire a note only when the evidence of this run contradicts it. A note that this run did not need is not wrong.",
		"- A kept note that the agents of this run got can also say how many runs of this flow finished since the first run that got it, and how many before. Use these counts as more evidence for a `replace` or a `retire`, never as the only reason. They prove nothing when the line says there are too few runs, or that the flow changed too.",
		"- `add`: a new note. This is what an item is when it has no `action`.",
		"",
		"# The runs before",
		"",
		"The run below can list the runs of this flow before it, one line each. Two of the reasons Night Shift looks at a run come from them:",
		"",
		'- A person gave the same answer at one Gate again and again. Propose one note for the node of that Gate that states the rule the person seems to apply, in words that can be checked. Example: "When the report has no new source, the answer was skip in 5 of 5 runs." Give the counts you see. Never write a note that tells an agent to skip a Gate, to answer a Gate or to decide for a person: the person still answers.',
		"- A step failed in several of the last runs. Propose a note only when the errors or the transcript show the cause. When they do not, say nothing about it.",
		"",
		"# How to work",
		"",
		"1. Read the run below: what went wrong, what fixed it, what a person answered and why, and how the runs before it went.",
		"2. An answer of a person with a reason is the strongest evidence. Turn it into a rule the agents can follow.",
		"3. Leave out what the notes of the project already say, at any scope: the notes people kept, and the notes that wait. A note there with `[flow ...]` or `[node ...]` in front holds for that flow or node only.",
		"4. Do not guess. When the run shows no lesson, give no learnings. An empty list is a good answer.",
		"",
		"# The answer",
		"",
		`Report the learnings in \`data.learnings\`: a list of at most ${MAX_RUN_LEARNINGS} items in total, each with its \`note\`, its \`scope\` and, for a node, its \`node\`. An item that replaces or retires a kept note also has its \`action\` and the id in \`kept\`. Write one sentence in the summary: what you looked at.`,
		"",
		evidence,
	].join("\n");
}

/**
 * One note of the Learner: its text, and how far it holds. `node`: the id
 * of the node, for that scope. `change`: the kept note it replaces or
 * retires. The text of a note that retires one says why.
 */
export type RunLearning = {
	text: string;
	scope?: (typeof LEARNING_SCOPES)[number];
	node?: string;
	change?: NoteChange;
};

export type RunLearnings =
	| { kind: "learned"; notes: RunLearning[]; usage: AssistantUsage | null }
	| { kind: "error"; message: string; usage: AssistantUsage | null };

const text = (value: unknown) =>
	typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";

/**
 * The notes of the Learner's answer, at most `MAX_RUN_LEARNINGS`, each cut
 * at its limit. A note with no scope it knows has none: the caller gives
 * it the flow of the run. An item that replaces a kept note without the
 * id of one is a new note. An item that retires one without an id is left
 * out: its text is a reason, not a learning.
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
					? (item as {
							note?: unknown;
							scope?: unknown;
							node?: unknown;
							action?: unknown;
							kept?: unknown;
						})
					: {};
			const note = text(of.note);
			if (note === "") return [];
			const scope = LEARNING_SCOPES.find((known) => known === of.scope);
			const node = text(of.node);
			const kept = text(of.kept);
			const kind =
				of.action === "replace"
					? "replaces"
					: of.action === "retire"
						? "retires"
						: null;
			const change: NoteChange | null =
				kind && isKeptNoteId(kept) ? { kind, id: kept } : null;
			if (kind === "retires" && !change) return [];
			return [
				{
					text:
						note.length > LEARNING_LIMIT
							? `${note.slice(0, LEARNING_LIMIT - 1).trimEnd()}…`
							: note,
					...(scope ? { scope } : {}),
					...(scope === "node" && node !== "" ? { node } : {}),
					...(change ? { change } : {}),
				},
			];
		})
		.slice(0, MAX_RUN_LEARNINGS);
}
