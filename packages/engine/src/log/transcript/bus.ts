import type { TranscriptEntry } from "./step-events";

export type BusItem =
	| { kind: "transcript"; entry: TranscriptEntry }
	| { kind: "status-changed" }
	| { kind: "step-changed"; stepId: string };

type Listener = (item: BusItem) => void;

type RunBusOptions = {
	warn?: (line: string, error: unknown) => void;
};

export function createRunBus(options: RunBusOptions = {}) {
	const warn =
		options.warn ??
		((line: string, error: unknown) => console.error(line, error));
	const listeners = new Map<string, Set<Listener>>();

	return {
		subscribe(runId: string, listener: Listener): () => void {
			let set = listeners.get(runId);
			if (!set) {
				set = new Set();
				listeners.set(runId, set);
			}
			set.add(listener);
			return () => {
				const current = listeners.get(runId);
				if (!current) return;
				current.delete(listener);
				if (current.size === 0) listeners.delete(runId);
			};
		},
		publish(runId: string, item: BusItem): void {
			const set = listeners.get(runId);
			if (!set) return;
			for (const listener of [...set]) {
				try {
					listener(item);
				} catch (error) {
					warn(`[engine] a listener of run ${runId} failed`, error);
				}
			}
		},
	};
}

export type RunBus = ReturnType<typeof createRunBus>;
