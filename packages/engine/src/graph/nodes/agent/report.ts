import type {
	AgentSessionInput,
	StepReportSpec,
} from "@nightshift/agents/types";
import type { AgentNode } from "@nightshift/flows";
import { ASK_CHOICES } from "./agent-ask";

const BUILT_IN_AGENT_OUTCOMES = ["pass", "fail", "needs-input"];

export function agentOutcomes(node: AgentNode): string[] {
	const own = node.outcomes?.map((o) => o.name) ?? BUILT_IN_AGENT_OUTCOMES;
	return node.ask === "person" && !own.includes("needs-input")
		? [...own, "needs-input"]
		: own;
}

export const ASK_OUTCOME = {
	name: "needs-input",
	description:
		"You need a person to answer before you can go on. Put your questions in your final message.",
};

export function stepReportOf(node: AgentNode): AgentSessionInput["stepReport"] {
	if (!node.outcomes && !node.output && node.ask === undefined) return true;
	const spec: StepReportSpec = {};
	if (node.outcomes || node.ask === "person") {
		const own = (node.outcomes ?? BUILT_IN_OUTCOMES).map((o) =>
			o.description === undefined
				? { name: o.name }
				: { name: o.name, description: o.description },
		);
		spec.outcomes =
			node.ask === "person"
				? [...own.filter((o) => o.name !== ASK_OUTCOME.name), ASK_OUTCOME]
				: own;
	}
	if (node.ask === "person") {
		spec.ask = {
			outcome: ASK_OUTCOME.name,
			choices: ASK_CHOICES.map((choice) => choice.name),
		};
	}
	if (node.output) spec.output = node.output;
	return spec;
}

const BUILT_IN_OUTCOMES = [
	{ name: "pass", description: "The task is done." },
	{ name: "fail", description: "The task is not done." },
];
