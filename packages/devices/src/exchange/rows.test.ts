import { describe, expect, test } from "bun:test";
import type { RunRows } from "../contract";
import { markSent, NO_ROWS, SENT_RUNS, sentRows } from "./rows";

const FLOW = "a".repeat(64);

function rowsOf(runId: string, type: string): RunRows {
	return {
		...NO_ROWS,
		runs: [
			{
				id: runId,
				flowHash: FLOW,
				bodyFlowsHash: FLOW,
			} as RunRows["runs"][number],
		],
		flows: [{ hash: FLOW, json: "{}" }],
		steps: [{ id: `${runId}-step`, runId } as RunRows["steps"][number]],
		sessions: [
			{ id: `${runId}-session`, runId } as RunRows["sessions"][number],
		],
		events: [{ runId, type } as RunRows["events"][number]],
	};
}

describe("the rows a stream sent", () => {
	test("keep the steps and sessions of a run only until the run ends", () => {
		const sent = sentRows();
		markSent(sent, rowsOf("open", "StepStarted"));
		markSent(sent, rowsOf("done", "RunEnded"));
		expect([...sent.ids].sort()).toEqual(
			["done", FLOW, "open", "open-session", "open-step"].sort(),
		);
	});

	test("hold at most the newest runs, so a stream that lives long stays small", () => {
		const sent = sentRows();
		for (let i = 0; i <= SENT_RUNS; i++) {
			markSent(sent, rowsOf(`run-${i}`, "StepStarted"));
		}
		markSent(sent, { ...NO_ROWS, events: rowsOf("run-1", "StepEnded").events });
		markSent(sent, rowsOf("last", "StepStarted"));
		expect(sent.runs.size).toBe(SENT_RUNS);
		expect(sent.ids.has("run-0")).toBe(false);
		expect(sent.ids.has("run-2")).toBe(false);
		expect(sent.ids.has("run-1-step")).toBe(true);
		expect(sent.ids.has("last")).toBe(true);
	});
});
