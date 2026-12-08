const DAY_MS = 24 * 60 * 60_000;

export type HistoryRun = {
	id: string;
	flow: string;
	createdAt: number;
	endedAt: number | null;
	holdsWalkerTail: boolean;
};

export type KeptRunFiles = { runId: string; changedAt: number };

export type RemovedRunFiles = { artifactBytes: number | null };

export type FileSpace = { size: number; free: number };

export const RETENTION_FLOOR_DAYS = 180;
export const COMPACT_FLOOR_BYTES = 32 * 1024 * 1024;
export const ORPHAN_FILES_DAYS = 1;

export function retentionDays(ranges: readonly number[]): number {
	return Math.max(RETENTION_FLOOR_DAYS, 2 * Math.max(0, ...ranges));
}

export function runsPastRetention(
	runs: readonly HistoryRun[],
	rule: { now: number; days: number; keepPerFlow: number },
): string[] {
	const since = rule.now - rule.days * DAY_MS;
	const byFlow = new Map<string, HistoryRun[]>();
	for (const run of runs) {
		byFlow.set(run.flow, [...(byFlow.get(run.flow) ?? []), run]);
	}
	const past = [...byFlow.values()].flatMap((flow) =>
		flow
			.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id))
			.slice(rule.keepPerFlow)
			.filter(
				(run) =>
					run.endedAt !== null && run.endedAt < since && !run.holdsWalkerTail,
			),
	);
	return past
		.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
		.map((run) => run.id);
}

export function orphanFiles(
	files: readonly KeptRunFiles[],
	known: ReadonlySet<string>,
	now: number,
): string[] {
	const since = now - ORPHAN_FILES_DAYS * DAY_MS;
	return files
		.filter((file) => !known.has(file.runId) && file.changedAt < since)
		.map((file) => file.runId);
}

export function mostlyFree(space: FileSpace): boolean {
	return space.free >= COMPACT_FLOOR_BYTES && space.free * 2 > space.size;
}
