import { expect, test } from "bun:test";
import type { Flow } from "@nightshift/flows";
import { NIGHT_SHIFT } from "../../contract";
import type { RunDetail } from "../../read";
import {
	inMemoryDashboardPorts,
	runSummaryOf,
} from "../adapters/out/in-memory-neighbours";
import { readFlowRoutes } from "./read-flow-routes";

const flow = {
	nodes: [
		{ id: "review", type: "agent" },
		{ id: "report", type: "end" },
	],
	edges: [
		{ id: "review-safe-report", from: "review", outcome: "safe", to: "report" },
	],
} as unknown as Flow;

const HOUR = 3_600_000;

function ranThrough(
	id: string,
	createdAt: number,
	fields: Partial<RunDetail> = {},
): RunDetail {
	return {
		...runSummaryOf({ id, createdAt, endedAt: createdAt + 10 * 60_000 }),
		flowName: "night",
		status: "finished",
		costUsd: 0.25,
		flow,
		flowRevision: "r1",
		traversals: { "review-safe-report": 1 },
		steps: [
			{
				id: "review-step",
				nodeId: "review",
				startedAt: createdAt,
				endedAt: createdAt + 60_000,
				outcome: "safe",
				costUsd: 0.25,
				gate: null,
				scope: null,
			},
			{
				id: "report-step",
				nodeId: "report",
				startedAt: createdAt + 60_000,
				endedAt: createdAt + 60_000,
				outcome: "done",
				costUsd: 0,
				gate: null,
				scope: null,
			},
		],
		...fields,
	} as unknown as RunDetail;
}

function routesOf(runs: RunDetail[]) {
	const ports = inMemoryDashboardPorts();
	ports.setRuns("s1", runs);
	return readFlowRoutes(ports)(NIGHT_SHIFT, {
		spaceId: "s1",
		projectId: "p1",
		name: "night",
		timeZone: "UTC",
	});
}

test("the routes of a flow count each line, each station and how runs end", async () => {
	const routes = await routesOf([
		ranThrough("a", 2 * HOUR),
		ranThrough("b", 3 * HOUR),
		ranThrough("c", 3 * HOUR + 5, {
			status: "failed",
			steps: [],
			traversals: {},
		}),
	]);

	expect(routes.runs).toBe(3);
	expect(routes.edges).toEqual({ "review-safe-report": 2 });
	expect(routes.stations.review).toMatchObject({
		visits: 2,
		runs: 2,
		costUsd: 0.5,
		ms: [60_000, 60_000],
		outcomes: { safe: 2 },
	});
	expect(routes.ends).toEqual([
		{ nodeId: "report", status: "finished", count: 2 },
		{ nodeId: null, status: "failed", count: 1 },
	]);
	expect(routes.startsByHour[2]).toBe(1);
	expect(routes.startsByHour[3]).toBe(2);
	expect(routes.averageMs).toBe(10 * 60_000);
});

test("the steps of a called flow are not stations of this flow, but their cost is the call's", async () => {
	const call = ranThrough("a", HOUR);
	const routes = await routesOf([
		{
			...call,
			steps: [
				...call.steps,
				{
					id: "inner",
					nodeId: "start",
					startedAt: HOUR,
					endedAt: HOUR + 1,
					outcome: "pass",
					costUsd: 0.5,
					gate: null,
					scope: { parentStepId: "review-step", itemId: null },
				},
			],
		} as unknown as RunDetail,
	]);

	expect(Object.keys(routes.stations)).toEqual(["review", "report"]);
	expect(routes.stations.review?.costUsd).toBe(0.75);
});

test("the routes leave out runs of other flows, runs that still go and test runs", async () => {
	const routes = await routesOf([
		ranThrough("a", HOUR),
		ranThrough("other", HOUR, { flowName: "day" }),
		ranThrough("going", HOUR, { endedAt: null, status: "running" }),
		ranThrough("test", HOUR, { test: { steps: [] } } as never),
	]);

	expect(routes.runs).toBe(1);
});

test("failed runs count where they stopped, what they cost and which one failed last", async () => {
	const stoppedAtReview = (id: string, createdAt: number) =>
		ranThrough(id, createdAt, {
			status: "failed",
			costUsd: 1,
			traversals: {},
			steps: ranThrough(id, createdAt).steps.slice(0, 1),
		});
	const routes = await routesOf([
		ranThrough("a", HOUR),
		stoppedAtReview("b", 2 * HOUR),
		stoppedAtReview("c", 4 * HOUR),
		ranThrough("d", 5 * HOUR, { status: "failed", costUsd: 0.5, steps: [] }),
	]);

	expect(routes.stops).toEqual([
		{ nodeId: "review", count: 2, lastRunId: "c", lastAt: 4 * HOUR },
	]);
	expect(routes.failedUsd).toBe(2.5);
});

test("runs that started in a cleaner hour are counted, by hour and in all", async () => {
	const routes = await routesOf([
		ranThrough("a", 2 * HOUR, { hour: { cleaner: true } } as never),
		ranThrough("b", 2 * HOUR + 5, { hour: { cleaner: false } } as never),
		ranThrough("c", 3 * HOUR),
	]);

	expect(routes.cleaner).toEqual({ in: 1, of: 2 });
	expect(routes.cleanerByHour[2]).toBe(1);
	expect(routes.cleanerByHour[3]).toBe(0);
});
