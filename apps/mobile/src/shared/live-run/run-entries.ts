import {
	type AgentMessages,
	applyAgentMessages,
	applyStepChanges,
	type EntryFold,
	type StepChanges,
	type TranscriptEntry,
} from "@nightshift/client";

const NEWEST_ENTRIES = 5000;

export const RUN_FLUSH_MS = 100;

export type RunEntries = {
	messages: AgentMessages;
	changes: StepChanges;
	newest: TranscriptEntry[];
};

export const RUN_ENTRIES: EntryFold<RunEntries> = {
	empty: () => ({ messages: new Map(), changes: new Map(), newest: [] }),
	add: (kept, entries) => ({
		messages: applyAgentMessages(kept.messages, entries),
		changes: applyStepChanges(kept.changes, entries),
		newest: [...kept.newest, ...entries].slice(-NEWEST_ENTRIES),
	}),
};
