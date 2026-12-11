import type { BusItem } from "./bus";
import type { TranscriptEntry } from "./step-events";

type Step = { spaceId: string; runId: string; stepId: string };

export type OwnFeedPorts = {
	watch(runId: string, listener: (item: BusItem) => void): () => void;
	stepEnded(step: Step): Promise<boolean>;
	ownEntries(step: Step): Promise<TranscriptEntry[]>;
	archived(step: Step): Promise<TranscriptEntry[] | null>;
};

export async function* followOwnStep(
	ports: OwnFeedPorts,
	step: Step,
	afterSeq: number,
	signal: AbortSignal,
): AsyncGenerator<TranscriptEntry> {
	const queue: TranscriptEntry[] = [];
	let check = false;
	const wakeUp = waker(signal);
	const off = ports.watch(step.runId, (item) => {
		if (item.kind === "transcript") {
			if (item.entry.stepId !== step.stepId) return;
			queue.push(item.entry);
		} else {
			check = true;
		}
		wakeUp.notify();
	});
	try {
		let at = afterSeq;
		let ended = await ports.stepEnded(step);
		let replay: TranscriptEntry[] | null = await newestFirst(
			ports,
			step,
			ended,
		);
		while (!signal.aborted) {
			const entry = replay?.pop() ?? queue.shift();
			if (entry) {
				if (entry.seq <= at) continue;
				at = entry.seq;
				yield entry;
				continue;
			}
			replay = null;
			if (ended) return;
			if (check) {
				check = false;
				ended = await ports.stepEnded(step);
				continue;
			}
			await wakeUp.wait();
		}
	} finally {
		off();
		wakeUp.close();
	}
}

async function newestFirst(
	ports: OwnFeedPorts,
	step: Step,
	ended: boolean,
): Promise<TranscriptEntry[]> {
	const saved = await ports.ownEntries(step);
	if (saved.length > 0 || !ended) return saved.toReversed();
	return ((await ports.archived(step)) ?? []).toReversed();
}

export function waker(signal: AbortSignal) {
	let pending = false;
	let resolve: (() => void) | null = null;
	const notify = () => {
		pending = true;
		const wake = resolve;
		resolve = null;
		wake?.();
	};
	signal.addEventListener("abort", notify, { once: true });
	return {
		notify,
		wait(): Promise<void> {
			if (pending || signal.aborted) {
				pending = false;
				return Promise.resolve();
			}
			return new Promise<void>((r) => {
				resolve = () => {
					pending = false;
					r();
				};
			});
		},
		close() {
			signal.removeEventListener("abort", notify);
		},
	};
}
