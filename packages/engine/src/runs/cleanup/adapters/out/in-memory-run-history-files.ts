import type { RunHistoryFiles } from "../../application/ports";

export function inMemoryRunHistoryFiles() {
	const files = new Map<string, number>();
	const twin = {
		removed: [] as string[],
		add(runId: string, changedAt: number) {
			files.set(runId, changedAt);
		},
		async kept() {
			return [...files].map(([runId, changedAt]) => ({ runId, changedAt }));
		},
		async remove(runId: string) {
			if (files.delete(runId)) twin.removed.push(runId);
		},
	};
	return twin satisfies RunHistoryFiles;
}
