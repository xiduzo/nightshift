import type { Flow } from "@nightshift/flows";

const MAX_STEPS = 100;

export type DraftHistory = {
	past: Flow[];
	present: Flow;
	future: Flow[];
	last?: { key: string; at: number };
};

export type Merge = { key: string; at: number; within: number };

export function startHistory(flow: Flow): DraftHistory {
	return { past: [], present: flow, future: [] };
}

export function record(
	history: DraftHistory,
	next: Flow,
	merge?: Merge,
): DraftHistory {
	if (next === history.present) return history;
	const { last } = history;
	if (
		merge &&
		last?.key === merge.key &&
		merge.at - last.at < merge.within &&
		history.past.length > 0
	) {
		return {
			...history,
			present: next,
			future: [],
			last: { key: merge.key, at: merge.at },
		};
	}
	if (JSON.stringify(next) === JSON.stringify(history.present)) {
		return { ...history, present: next };
	}
	return {
		past: [...history.past, history.present].slice(-MAX_STEPS),
		present: next,
		future: [],
		last: merge && { key: merge.key, at: merge.at },
	};
}

export function undo(history: DraftHistory): DraftHistory {
	const previous = history.past.at(-1);
	if (previous === undefined) return history;
	return {
		past: history.past.slice(0, -1),
		present: previous,
		future: [history.present, ...history.future],
	};
}

export function redo(history: DraftHistory): DraftHistory {
	const [next, ...future] = history.future;
	if (next === undefined) return history;
	return {
		past: [...history.past, history.present],
		present: next,
		future,
	};
}
