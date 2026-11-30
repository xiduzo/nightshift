import type { RunStatus, StepSummary, TranscriptEntry } from "../runs";

export type Schedule = (run: () => void, ms: number) => () => void;

export const timerSchedule: Schedule = (run, ms) => {
	const timer = setTimeout(run, ms);
	return () => clearTimeout(timer);
};

export type RunStreamBatch = {
	entries: TranscriptEntry[];
	steps: StepSummary[];
	status: RunStatus | null;
	lastSeq: number | null;
};

export type RunStreamBufferOptions = {
	flushMs: number;
	schedule: Schedule;
	lastSeq?: number | null;
	onFlush(batch: RunStreamBatch): void;
};

export type RunStreamBuffer = {
	entry(entry: TranscriptEntry): void;
	step(step: StepSummary): void;
	status(status: RunStatus): void;
	stop(options?: { flush?: boolean }): void;
};

export function createRunStreamBuffer(
	options: RunStreamBufferOptions,
): RunStreamBuffer {
	let entries: TranscriptEntry[] = [];
	let steps: StepSummary[] = [];
	let status: RunStatus | null = null;
	let lastSeq = options.lastSeq ?? null;
	let cancelFlush: (() => void) | null = null;
	let stopped = false;

	function flush() {
		cancelFlush = null;
		const batch = { entries, steps, status, lastSeq };
		entries = [];
		steps = [];
		status = null;
		options.onFlush(batch);
	}
	function scheduleFlush() {
		cancelFlush ??= options.schedule(flush, options.flushMs);
	}

	return {
		entry(entry) {
			if (stopped) return;
			entries.push(entry);
			lastSeq = entry.seq;
			scheduleFlush();
		},
		step(step) {
			if (stopped) return;
			steps.push(step);
			scheduleFlush();
		},
		status(next) {
			if (stopped) return;
			status = next;
			scheduleFlush();
		},
		stop({ flush: handOn = false } = {}) {
			if (stopped) return;
			stopped = true;
			if (!cancelFlush) return;
			cancelFlush();
			if (handOn) flush();
			else cancelFlush = null;
		},
	};
}
