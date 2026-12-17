import { expect, test } from "bun:test";
import type { Flow } from "@nightshift/flows";
import { NIGHT_SHIFT } from "../../contract";
import type { RunDetail } from "../../read";

type StepSummary = RunDetail["steps"][number];

import {
	inMemoryDashboardPorts,
	runSummaryOf,
} from "../adapters/out/in-memory-neighbours";
import { readRunForecast } from "./read-run-forecast";

const flow = {
	nodes: [{ id: "build", type: "agent" }],
	edges: [],
} as unknown as Flow;

const build = (startedAt: number, endedAt: number | null) =>
	({
		nodeId: "build",
		startedAt,
		endedAt,
		outcome: endedAt === null ? null : "done",
		scope: null,
		gate: null,
	}) as unknown as StepSummary;

function detailOf(
	fields: Partial<RunDetail> & { id: string; createdAt: number },
): RunDetail {
	return {
		...runSummaryOf(fields),
		flow,
		flowRevision: "r2",
		steps: [build(fields.createdAt, fields.endedAt ?? null)],
		...fields,
	} as RunDetail;
}

function spaceWith(runs: RunDetail[]) {
	const ports = inMemoryDashboardPorts();
	ports.setRuns("s1", runs);
	ports.setRevisions("p1", "night", [
		{
			id: "r2",
			at: 500,
			kind: "save",
			person: null,
			device: { id: "d", name: null },
			current: true,
			changes: null,
		},
	] as never);
	return (runId: string) =>
		readRunForecast(ports)(NIGHT_SHIFT, { spaceId: "s1", runId });
}

const now = detailOf({ id: "now", createdAt: 1_000, status: "running" });

test("a running run gets the times of the earlier finished runs of its flow", async () => {
	const read = spaceWith([
		now,
		detailOf({ id: "a", createdAt: 100, endedAt: 160 }),
		detailOf({ id: "b", createdAt: 200, endedAt: 290 }),
		detailOf({ id: "failed", createdAt: 300, endedAt: 310, status: "failed" }),
		detailOf({ id: "later", createdAt: 2_000, endedAt: 2_010 }),
		detailOf({ id: "other", createdAt: 400, endedAt: 410, flowName: "day" }),
		detailOf({
			id: "test",
			createdAt: 450,
			endedAt: 460,
			test: { pinned: [], skipped: [] },
		}),
		detailOf({
			id: "started-again",
			createdAt: 470,
			endedAt: 475,
			keptFrom: { runId: "failed", endedAt: 310, steps: ["build"] },
		}),
	]);
	expect(await read("now")).toMatchObject({
		basis: "last",
		runs: 2,
		lastMs: 90,
		nodeId: "build",
	});
});

test("an older revision counts, with the time the flow changed", async () => {
	const read = spaceWith([
		now,
		detailOf({ id: "a", createdAt: 100, endedAt: 160, flowRevision: "r1" }),
	]);
	expect(await read("now")).toMatchObject({
		runs: 1,
		changed: { at: 500, runsBefore: 1 },
	});
});

test("an ended run has no forecast", async () => {
	const read = spaceWith([detailOf({ id: "a", createdAt: 100, endedAt: 160 })]);
	expect(await read("a")).toBeNull();
});
