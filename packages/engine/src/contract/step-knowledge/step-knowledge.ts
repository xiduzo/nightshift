import type { KnowledgeUse } from "@nightshift/agents/knowledge";
import type { AgentEvent, SessionContribution } from "@nightshift/agents/types";

export type KnowledgeRequest = {
	knowledge?: { projectId: string; always?: boolean };
	knowledgeOnly?: { projectId: string; folders: string[] };
	knowledgeAt?: { flow: string; node: string };
};

export type CommandKnowledge = {
	env: Record<string, string>;
	done(): Promise<void>;
};

export type SessionKnowledge = Pick<CommandKnowledge, "done"> & {
	contribution: SessionContribution;
	events(
		events: AsyncIterable<AgentEvent>,
	): AsyncIterable<AgentEvent | KnowledgeUseEvent>;
};

export type SessionStep = {
	runId?: string;
	stepId?: string;
};

type KnowledgeNotesGiven = {
	kind: "notes";
	notes: string[];
	leftOut: number;
	flow?: string;
	node?: string;
};

type KnowledgeNotesJudged = {
	kind: "judged";
	helped: string[];
	wrong: string[];
	flow?: string;
	node?: string;
};

export type KnowledgeUseEvent = {
	type: "knowledge";
	projectId: string;
	use: KnowledgeUse | KnowledgeNotesGiven | KnowledgeNotesJudged;
};
