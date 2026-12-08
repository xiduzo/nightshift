import { describe, expect, test } from "bun:test";
import { runRowsSchema } from "./rows";

const KEY = "a".repeat(64);
const NONE = {
	runs: [],
	flows: [],
	steps: [],
	sessions: [],
	events: [],
	spends: [],
};

describe("the rows of runs on the wire", () => {
	test("a run has each field of its row", () => {
		const run = {
			id: "run-1",
			spaceId: "space",
			projectId: "project",
			flowName: "build",
			flowHash: KEY,
			bodyFlowsHash: KEY,
			flowRevision: null,
			bodyFlowRevisions: "{}",
			title: "build",
			worktreePath: "/work/run-1",
			branch: "nightshift/run-1",
			baseRef: "main",
			walkerId: "device",
			startedBy: null,
			deviceId: "device",
			deviceNames: JSON.stringify({ device: "Mac" }),
			fallbacks: null,
			createdAt: 1,
		};
		const accepts = (row: object) =>
			runRowsSchema.safeParse({ ...NONE, runs: [row] }).success;
		expect(accepts(run)).toBe(true);
		for (const field of Object.keys(run)) {
			const { [field as keyof typeof run]: _, ...without } = run;
			expect(accepts(without), field).toBe(false);
		}
	});

	test("a run names its flows by key, and a flow copy goes beside it", () => {
		const accepts = (flows: object[]) =>
			runRowsSchema.safeParse({ ...NONE, flows }).success;
		expect(accepts([{ hash: KEY, json: "{}" }])).toBe(true);
		expect(accepts([{ hash: "not a key", json: "{}" }])).toBe(false);
		expect(accepts([{ hash: KEY }])).toBe(false);
	});

	test("a session row has no prompt", () => {
		const session = {
			id: "x1",
			spaceId: "space",
			runId: "run-1",
			stepId: "s1",
			harnessSessionId: null,
			createdAt: 1,
		};
		const parsed = runRowsSchema.parse({
			...NONE,
			sessions: [{ ...session, prompt: "" }],
		});
		expect(parsed.sessions).toEqual([session]);
	});
});
