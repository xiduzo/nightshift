import type { ProposedNote } from "@nightshift/flows";
import type { LearningRun, LearningSignal } from "./signals";

export type EndedRun = LearningRun & {
	projectId: string;
	createdAt: number;
	endedAt: number | null;
};

export type RecentRun = {
	id: string;
	flowName: string | null;
	createdAt: number;
	endedAt: number | null;
	test?: unknown;
};

export type RunLookBack = {
	signals: LearningSignal[];
	notes: ProposedNote[];
};

export const RECENT_RUNS = 50;
export const HISTORY_RUNS = 5;
export const TRANSCRIPT_LINES = 60;
export const LOOK_TIMEOUT_MS = 5 * 60_000;

export const NOTHING: RunLookBack = { signals: [], notes: [] };

export function runsBefore(
	run: Pick<EndedRun, "id" | "flowName" | "createdAt">,
	recent: readonly RecentRun[],
	max: number,
): RecentRun[] {
	if (run.flowName === null) return [];
	return recent
		.filter(
			(each) =>
				each.id !== run.id &&
				each.flowName === run.flowName &&
				each.endedAt !== null &&
				each.test === undefined &&
				each.createdAt < run.createdAt,
		)
		.sort((a, b) => b.createdAt - a.createdAt)
		.slice(0, max);
}

export type LookQueue = {
	add<T>(look: () => Promise<T>): Promise<T>;
	idle(): Promise<void>;
};

export function createLookQueue(): LookQueue {
	let queue: Promise<unknown> = Promise.resolve();
	return {
		add(look) {
			const next = queue.then(look);
			queue = next.catch(() => {});
			return next;
		},
		async idle() {
			let last: Promise<unknown>;
			do {
				last = queue;
				await last;
			} while (last !== queue);
		},
	};
}
