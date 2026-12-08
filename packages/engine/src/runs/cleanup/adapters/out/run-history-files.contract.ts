import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { RunHistoryFiles } from "../../application/ports";

export type RunHistoryFilesUnderTest = {
	runHistoryFiles: RunHistoryFiles;
	put(runId: string, changedAt: number, artifactBytes?: number): Promise<void>;
	close(): Promise<void>;
};

const byRun = (a: { runId: string }, b: { runId: string }) =>
	a.runId.localeCompare(b.runId);

export function runHistoryFilesContract(
	name: string,
	make: () => Promise<RunHistoryFilesUnderTest>,
): void {
	describe(`RunHistoryFiles contract: ${name}`, () => {
		let under: RunHistoryFilesUnderTest;
		beforeEach(async () => {
			under = await make();
		});
		afterEach(async () => {
			await under.close();
		});

		test("lists each run that has files, with when they last changed", async () => {
			await under.put("run-1", 1_000_000);
			await under.put("run-2", 2_000_000);
			expect((await under.runHistoryFiles.kept()).sort(byRun)).toEqual([
				{ runId: "run-1", changedAt: 1_000_000 },
				{ runId: "run-2", changedAt: 2_000_000 },
			]);
		});

		test("removes every file of one run, and only of that run", async () => {
			await under.put("run-1", 1_000_000);
			await under.put("run-2", 2_000_000);
			await under.runHistoryFiles.remove("run-1");
			await under.runHistoryFiles.remove("never-there");
			expect(await under.runHistoryFiles.kept()).toEqual([
				{ runId: "run-2", changedAt: 2_000_000 },
			]);
		});

		test("removes the artifacts of a run with its files, and says how large they were", async () => {
			await under.put("run-1", 1_000_000, 300);
			await under.put("run-2", 2_000_000, 500);
			await under.put("run-3", 3_000_000);
			expect(await under.runHistoryFiles.remove("run-1")).toEqual({
				artifactBytes: 300,
			});
			expect(await under.runHistoryFiles.remove("run-3")).toEqual({
				artifactBytes: null,
			});
			expect(await under.runHistoryFiles.kept()).toEqual([
				{ runId: "run-2", changedAt: 2_000_000 },
			]);
			expect(await under.runHistoryFiles.remove("run-2")).toEqual({
				artifactBytes: 500,
			});
		});
	});
}
