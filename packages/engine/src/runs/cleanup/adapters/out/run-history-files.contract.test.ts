import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asDate } from "@nightshift/time";
import { createSpaceArchive } from "../../../../archive";
import { inMemoryRunHistoryFiles } from "./in-memory-run-history-files";
import { nodeRunHistoryFiles } from "./node-run-history-files";
import { runHistoryFilesContract } from "./run-history-files.contract";

runHistoryFilesContract("in memory", async () => {
	const twin = inMemoryRunHistoryFiles();
	return {
		runHistoryFiles: twin,
		put: async (runId, changedAt) => twin.add(runId, changedAt),
		close: async () => {},
	};
});

runHistoryFilesContract("over node", async () => {
	const dataDir = await mkdtemp(join(tmpdir(), "nightshift-run-history-"));
	const archive = createSpaceArchive(dataDir);
	await mkdir(join(dataDir, "archive", "space-1", "knowledge"), {
		recursive: true,
	});
	async function put(path: string, at: Date) {
		await mkdir(join(path, ".."), { recursive: true });
		await writeFile(path, "{}");
		await utimes(path, at, at);
		await utimes(join(path, ".."), at, at);
	}
	return {
		runHistoryFiles: nodeRunHistoryFiles({ dataDir, archive: archive.here }),
		async put(runId, changedAt) {
			const at = asDate(changedAt);
			await put(join(dataDir, "transcripts", runId, "step.ndjson"), at);
			await put(join(dataDir, "logs", runId, "step.log"), at);
			await put(
				join(dataDir, "archive", "space-1", runId, "checkpoint.json"),
				at,
			);
		},
		close: () => rm(dataDir, { recursive: true, force: true }),
	};
});
