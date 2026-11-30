import {
	AGENT_ENTRIES,
	type AgentEntryId,
	type BuiltinAgentId,
} from "@nightshift/flows";

export const HELP_AGENTS = [
	"builder",
	"improver",
	"explainer",
	"field-writer",
	"learner",
] as const satisfies readonly BuiltinAgentId[];
export type HelpAgent = (typeof HELP_AGENTS)[number];

export type AnswerCost = {
	at: number;
	agent: HelpAgent;
	entry: AgentEntryId | null;
	projectId: string | null;
	spaceId: string;
	personId: string;
	inputTokens: number;
	outputTokens: number;
	costUsd: number | null;
};

export type KeptAnswerCost = Omit<AnswerCost, "agent" | "entry"> & {
	key: string;
	agent: string;
	entry: string | null;
};

export type SentAnswerCost = {
	key: string;
	spaceId: string;
	projectId: string | null;
	agent: string;
	entry: string | null;
	inputTokens: number;
	outputTokens: number;
	costUsd: number | null;
	at: number;
};

export type ServedAnswerCost = SentAnswerCost & {
	seq: number;
	deviceId: string;
	personId: string;
};

const isHelpAgent = (value: string): value is HelpAgent =>
	(HELP_AGENTS as readonly string[]).includes(value);

const isEntry = (value: string): value is AgentEntryId =>
	Object.hasOwn(AGENT_ENTRIES, value);

export function knownAnswerCosts(
	kept: readonly KeptAnswerCost[],
): AnswerCost[] {
	return kept.flatMap((cost) =>
		isHelpAgent(cost.agent)
			? [
					{
						at: cost.at,
						agent: cost.agent,
						entry:
							cost.entry !== null && isEntry(cost.entry) ? cost.entry : null,
						projectId: cost.projectId,
						spaceId: cost.spaceId,
						personId: cost.personId,
						inputTokens: cost.inputTokens,
						outputTokens: cost.outputTokens,
						costUsd: cost.costUsd,
					},
				]
			: [],
	);
}
