import type {
	RunStatus,
	RunStreamConnection,
	StepSummary,
	TranscriptEntry,
} from "../runs";
import type { RunStreamBatch } from "./run-buffer";

export type EntryFold<T> = {
	empty(): T;
	add(kept: T, entries: TranscriptEntry[]): T;
};

export type LiveRunState<T> = {
	steps: ReadonlyMap<string, StepSummary>;
	status: RunStatus | null;
	entries: T;
};

export type LiveRun<T> = LiveRunState<T> & { connection: RunStreamConnection };

export function emptyLiveRun<T>(fold: EntryFold<T>): LiveRunState<T> {
	return { steps: new Map(), status: null, entries: fold.empty() };
}

export function applyRunBatch<T>(
	state: LiveRunState<T>,
	batch: RunStreamBatch,
	fold: EntryFold<T>,
): LiveRunState<T> {
	let steps = state.steps;
	if (batch.steps.length > 0) {
		const next = new Map(state.steps);
		for (const step of batch.steps) next.set(step.id, step);
		steps = next;
	}
	return {
		steps,
		status: batch.status ?? state.status,
		entries:
			batch.entries.length > 0
				? fold.add(state.entries, batch.entries)
				: state.entries,
	};
}
