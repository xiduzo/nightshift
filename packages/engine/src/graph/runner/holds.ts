import type { RunEnding, RunRow, RunState, Scope } from "../../log";

export type RunHolds = {
	ended(runId: string, status: RunEnding): Promise<void>;
	notContinuing(runId: string): Promise<void>;
	resuming(
		row: RunRow,
		run: RunState,
		at: { nodeId: string; scope: Scope | null },
	): Promise<void>;
};

export const NO_HOLDS: RunHolds = {
	ended: async () => {},
	notContinuing: async () => {},
	resuming: async () => {},
};

export function combineHolds(parts: readonly RunHolds[]): RunHolds {
	const each = async (call: (part: RunHolds) => Promise<void>) => {
		const results = await Promise.allSettled(parts.map(call));
		const failed = results.find((result) => result.status === "rejected");
		if (failed) throw (failed as PromiseRejectedResult).reason;
	};
	return {
		ended: (runId, status) => each((part) => part.ended(runId, status)),
		notContinuing: (runId) => each((part) => part.notContinuing(runId)),
		async resuming(row, run, at) {
			for (const [i, part] of parts.entries()) {
				try {
					await part.resuming(row, run, at);
				} catch (error) {
					const status = run.end?.status ?? "failed";
					await Promise.allSettled(
						parts.slice(0, i).map((done) => done.ended(row.id, status)),
					);
					throw error;
				}
			}
		},
	};
}

export async function letGo(
	holds: RunHolds,
	runId: string,
	status: RunEnding,
): Promise<void> {
	try {
		await holds.ended(runId, status);
	} catch (error) {
		console.warn(`[engine] could not let go of what run ${runId} holds`, error);
	}
}
