import type { WorktreeChangesEvent } from "@/shared/api";
import type { TranscriptItem, WaitReason } from "./transcript-items";

export type TranscriptState = {
	items: TranscriptItem[];
	index: Map<string, number>;
	lastAt?: number;
	openThought?: string;
	changes?: WorktreeChangesEvent;
};

export const emptyTranscript: TranscriptState = {
	items: [],
	index: new Map(),
};

export type CurrentWait = {
	stepId: string;
	reason: WaitReason;
	until: number | null;
	message: string;
	signal?: string;
	at: number;
};

export type RunTranscript = {
	steps: ReadonlyMap<string, TranscriptState>;
	lastSeq: number;
	lastWait: CurrentWait | null;
};

export const emptyRunTranscript: RunTranscript = {
	steps: new Map(),
	lastSeq: -1,
	lastWait: null,
};
