import type { RunHistoryFiles } from "../../application/ports";

export function inMemoryRunHistoryFiles() {
	const files = new Map<
		string,
		{ changedAt: number; artifactBytes: number | null }
	>();
	const twin = {
		removed: [] as string[],
		add(runId: string, changedAt: number, artifactBytes: number | null = null) {
			files.set(runId, { changedAt, artifactBytes });
		},
		async kept() {
			return [...files].map(([runId, { changedAt }]) => ({ runId, changedAt }));
		},
		async remove(runId: string) {
			const file = files.get(runId);
			if (!file) return { artifactBytes: null };
			files.delete(runId);
			twin.removed.push(runId);
			return { artifactBytes: file.artifactBytes };
		},
	};
	return twin satisfies RunHistoryFiles;
}
