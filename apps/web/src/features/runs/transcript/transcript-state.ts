import type { WorktreeChangesEvent } from "@/shared/api";
import type { StepCalls } from "./step-calls";
import type { TranscriptItem, WaitReason } from "./transcript-items";
import type { TranscriptRow } from "./transcript-rows";

export type TranscriptState = {
	items: TranscriptItem[];
	index: Map<string, number>;
	rows: readonly TranscriptRow[];
	calls: StepCalls;
	lastAt?: number;
	openThought?: string;
	changes?: WorktreeChangesEvent;
};

export const emptyTranscript: TranscriptState = {
	items: [],
	index: new Map(),
	rows: [],
	calls: { calls: [], edits: [] },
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
