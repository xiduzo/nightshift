import {
	mostlyFree,
	orphanFiles,
	retentionDays,
	runsPastRetention,
} from "../domain/retention";
import type {
	CleanupGround,
	CleanupRuns,
	RunHistoryFiles,
	RunHistoryStore,
	UnsentRuns,
} from "./ports";

export type SweepRunHistoryPorts = {
	runHistoryStore: RunHistoryStore;
	runHistoryFiles: RunHistoryFiles;
	unsentRuns: UnsentRuns;
	ground: CleanupGround;
	runs: Pick<CleanupRuns, "anyActive">;
};

export type HistorySweep = {
	forgot: string[];
	files: string[];
	compacted: boolean;
};

export const sweepRunHistory =
	(ports: SweepRunHistoryPorts) => async (): Promise<HistorySweep> => {
		const { runHistoryStore, runHistoryFiles } = ports;
		const now = ports.ground.now();
		const past = runsPastRetention(await runHistoryStore.runs(), {
			now,
			days: retentionDays(ports.ground.viewRanges),
			keepPerFlow: ports.ground.settings().runsToKeepPerFlow,
		});
		const unsent =
			past.length > 0 ? await ports.unsentRuns.unsent(past) : new Set();
		const forgot = past.filter((runId) => !unsent.has(runId));
		if (forgot.length > 0) await runHistoryStore.forget(forgot);

		const kept = await runHistoryFiles.kept();
		const gone = new Set(forgot);
		const known = await runHistoryStore.known(kept.map((file) => file.runId));
		const orphans = new Set(orphanFiles(kept, known, now));
		const files = kept
			.map((file) => file.runId)
			.filter((runId) => gone.has(runId) || orphans.has(runId));
		for (const runId of files) await runHistoryFiles.remove(runId);

		if (forgot.length > 0 || files.length > 0) {
			console.info(
				`[cleanup] removed ${forgot.length} runs past retention and the files of ${files.length} runs.`,
			);
		}
		const compacted =
			!ports.runs.anyActive() && mostlyFree(await runHistoryStore.space());
		if (compacted) {
			await runHistoryStore.compact();
			console.info("[cleanup] compacted the database file.");
		}
		return { forgot, files, compacted };
	};
