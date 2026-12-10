import type { KnowledgeUse } from "@nightshift/agents/knowledge";
import type { AgentEvent, SessionContribution } from "@nightshift/agents/types";
import type { LearningScope } from "@nightshift/flows";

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

export type NoteChangeKind =
	| "trial-started"
	| "kept"
	| "retired"
	| "seen-again"
	| "waits"
	| "refused"
	| "restored";

export type NoteChangeReason =
	| "wrong-reports"
	| "runs-worse"
	| "not-worse"
	| "helped"
	| "not-helped"
	| "few-runs"
	| "replaced"
	| "stranded"
	| "unused"
	| "left-out"
	| "too-short"
	| "only-ids"
	| "not-alone"
	| "one-day"
	| "retired-before"
	| "rule-corrected"
	| "same-note";

export type KnowledgeNoteChanged = {
	kind: "changed";
	note: string;
	change: NoteChangeKind;
	scope: LearningScope;
	file: string;
	reason?: NoteChangeReason;
};

export type KnowledgeTidied = {
	kind: "tidied";
	first: boolean;
	retired: number;
	tried: number;
	waits: number;
	restored?: number;
	folded?: number;
};

export type KnowledgeUseEvent = {
	type: "knowledge";
	projectId: string;
	use:
		| KnowledgeUse
		| KnowledgeNotesGiven
		| KnowledgeNotesJudged
		| KnowledgeNoteChanged
		| KnowledgeTidied;
};
