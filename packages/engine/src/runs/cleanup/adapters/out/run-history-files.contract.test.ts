import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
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
		put: async (runId, changedAt, artifactBytes) =>
			twin.add(runId, changedAt, artifactBytes ?? null),
		close: async () => {},
	};
});

runHistoryFilesContract("over node", async () => {
	const dataDir = await mkdtemp(join(tmpdir(), "nightshift-run-history-"));
	const archive = createSpaceArchive(dataDir);
	await mkdir(join(dataDir, "archive", "space-1", "knowledge"), {
		recursive: true,
	});
	async function put(path: string, at: Date, content = "{}") {
		await mkdir(join(path, ".."), { recursive: true });
		await writeFile(path, content);
		await utimes(path, at, at);
		await utimes(join(path, ".."), at, at);
	}
	return {
		runHistoryFiles: nodeRunHistoryFiles({ dataDir, archive: archive.here }),
		async put(runId, changedAt, artifactBytes) {
			const at = asDate(changedAt);
			if (artifactBytes !== undefined) {
				await put(
					join(dataDir, "artifacts", runId, "shot.png"),
					at,
					"x".repeat(artifactBytes),
				);
			}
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

describe("RunHistoryFiles over node", () => {
	test("the artifacts folder of a removed run goes, the folder of another run stays", async () => {
		const dataDir = await mkdtemp(join(tmpdir(), "nightshift-run-history-"));
		const archive = createSpaceArchive(dataDir);
		for (const runId of ["gone", "stays"]) {
			await mkdir(join(dataDir, "artifacts", runId), { recursive: true });
			await writeFile(join(dataDir, "artifacts", runId, "a.png"), "png");
		}
		const files = nodeRunHistoryFiles({ dataDir, archive: archive.here });

		expect((await files.kept()).map((file) => file.runId).sort()).toEqual([
			"gone",
			"stays",
		]);
		expect(await files.remove("gone")).toEqual({ artifactBytes: 3 });
		expect(existsSync(join(dataDir, "artifacts", "gone"))).toBe(false);
		expect(existsSync(join(dataDir, "artifacts", "stays", "a.png"))).toBe(true);
		await rm(dataDir, { recursive: true, force: true });
	});
});
