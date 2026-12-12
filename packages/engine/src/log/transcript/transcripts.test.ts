import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { StepEvent } from "./step-events";
import { firstWorktreeTree } from "./transcripts";

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "nightshift-transcripts-"));
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const lines = (events: StepEvent[]) =>
	events
		.map((event, seq) =>
			JSON.stringify({
				seq,
				stepId: "step-1",
				sessionId: null,
				at: seq,
				event,
			}),
		)
		.join("\n");

describe("the first tree of a step's copy", () => {
	test("is the tree of its first snapshot, not of a later change", async () => {
		const path = join(dir, "step.ndjson");
		await writeFile(
			path,
			lines([
				{ type: "worktree-snapshot", tree: "aaa" },
				{ type: "command-output", stream: "stdout", text: "x".repeat(200_000) },
				{ type: "worktree-changes", from: "aaa", to: "bbb", files: [] },
			]),
		);

		expect(await firstWorktreeTree(path)).toBe("aaa");
	});

	test("is not known for a step with no snapshot, and for a file that is not there", async () => {
		const path = join(dir, "step.ndjson");
		await writeFile(
			path,
			lines([{ type: "command-output", stream: "stdout", text: "ok" }]),
		);

		expect(await firstWorktreeTree(path)).toBeNull();
		expect(await firstWorktreeTree(join(dir, "none.ndjson"))).toBeNull();
	});
});
