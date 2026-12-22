import { type KindPrompt, quoted } from "./kind";

const SELECTION_START = "⟦SELECTION⟧";
const SELECTION_END = "⟦/SELECTION⟧";

export const promptKind: KindPrompt = {
	what: "a prompt",
	task: ({ request, node }) => {
		const current = (node as { prompt?: string }).prompt ?? "";
		const what =
			node.type === "decision"
				? node.by === "person"
					? "the question a person answers to pick one of the node's options"
					: "the question a model reads to pick one of the node's options"
				: node.type === "value"
					? node.by === "person"
						? "the question a person answers in the node's form"
						: "the brief a model reads to make the node's value"
					: "the message to the agent that runs this step";
		const by =
			node.type === "decision" || node.type === "value" ? node.by : null;
		const lines = [
			`Write the node's prompt: ${what}.`,
			"",
			"Rules:",
			"- Keep every `{{reference}}` the current prompt has, unless the instruction says to drop it.",
			"- Use only the references listed above. Weave in the ones the instruction or the task implies, where the reader needs that value.",
			...(node.type === "agent"
				? [
						"- The agent starts new. It sees this prompt and the project, and nothing of the flow, the other steps or the person's instruction. Put in the prompt what it must know.",
						"- Say what to make, what it is for, and what done looks like. Give the reason of a limit: an agent that knows why also gets right the cases the prompt does not name.",
						node.ask === "person"
							? "- This agent can ask a person. Say when a question is worth a person's time, and what it decides alone."
							: "- Nobody watches the run. Say what to do when the agent is not sure: decide and say so in the summary, or end with the outcome that fits.",
						"- Night Shift adds how to report. Do not explain the report itself.",
					]
				: by === "person"
					? [
							"- A person reads it in their inbox, often on a phone. Lead with the question. Then give what they need to answer: what was done, and what each choice starts.",
						]
					: by === "model"
						? [
								"- A small model reads it, with no tools and no project. Ask for one thing, and give it every value it needs as a reference.",
							]
						: []),
			"- Write plain, direct sentences. No capitals for emphasis.",
			"- Do not invent file names, commands or tools: read the project when you need them.",
			"- Keep the language of the current prompt. A new prompt takes the language of the instruction.",
		];
		if (node.type === "agent" && node.output) {
			lines.push(
				"- The node has an output schema: say what goes in each field of the data.",
			);
		}
		if (node.type === "agent" && node.outcomes) {
			lines.push(
				`- Say when to end with each outcome: ${quoted(node.outcomes.map((o) => o.name))}.`,
			);
		}
		const { selection } = request;
		if (selection && selection.end > selection.start) {
			const start = Math.min(selection.start, current.length);
			const end = Math.min(selection.end, current.length);
			lines.push(
				"",
				`Rewrite only the part between ${SELECTION_START} and ${SELECTION_END}. \`text\` replaces that part, so it must fit the text around it. Leave out the markers.`,
				"",
				"The current prompt:",
				"```",
				current.slice(0, start) +
					SELECTION_START +
					current.slice(start, end) +
					SELECTION_END +
					current.slice(end),
				"```",
			);
		} else {
			lines.push(
				"",
				"`text` is the whole new prompt.",
				"",
				current.trim() === ""
					? "The node has no prompt yet."
					: ["The current prompt:", "```", current, "```"].join("\n"),
			);
		}
		return lines;
	},
};
