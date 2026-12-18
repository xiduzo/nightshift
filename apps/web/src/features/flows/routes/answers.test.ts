import { describe, expect, test } from "bun:test";
import type { FlowRoutes } from "@nightshift/client";
import type { Flow } from "@nightshift/flows";
import { costAnswer, workAnswer, youAnswer } from "./answers";

const MIN = 60_000;

function routesWith(fields: Partial<FlowRoutes> = {}): FlowRoutes {
	return {
		runs: 27,
		from: 0,
		to: 0,
		edges: {},
		stations: {},
		averageMs: null,
		longestMs: null,
		costUsd: 0,
		ends: [],
		startsByHour: [],
		cleanerByHour: [],
		cleaner: null,
		energyWh: null,
		stops: [],
		failedUsd: 0,
		...fields,
	};
}

const flow = {
	nodes: [
		{ id: "build", type: "agent", label: "Build" },
		{ id: "ready", type: "end", status: "done", label: "Ready for review" },
		{ id: "ask", type: "decision", by: "person", label: "Needs you" },
	],
	edges: [],
} as unknown as Flow;

const noGate = {
	...flow,
	nodes: flow.nodes.filter((node) => node.id !== "ask"),
} as Flow;

const day = () => "12 Dec";

describe("does it work?", () => {
	test("most runs fail, and most of them stop at one station", () => {
		const routes = routesWith({
			ends: [
				{ nodeId: null, status: "failed", count: 18 },
				{ nodeId: "ready", status: "finished", count: 9 },
			],
			stops: [{ nodeId: "build", count: 14, lastRunId: "r", lastAt: 0 }],
		});
		expect(workAnswer(flow, routes, null, day)).toBe(
			"Not yet. 18 of 27 runs fail, 14 of them in Build.",
		);
	});

	test("most runs end as planned", () => {
		const routes = routesWith({
			runs: 230,
			ends: [
				{ nodeId: "ready", status: "finished", count: 217 },
				{ nodeId: null, status: "failed", count: 13 },
			],
		});
		expect(workAnswer(flow, routes, null, day)).toBe(
			"Yes. 217 of 230 runs end as planned.",
		);
	});

	test("too few runs say how many more to run", () => {
		const routes = routesWith({
			runs: 2,
			ends: [{ nodeId: "ready", status: "finished", count: 2 }],
		});
		expect(workAnswer(flow, routes, null, day)).toBe(
			"Both runs ended as planned. Run it 3 more times to see what is usual.",
		);
	});

	test("a change that made it worse comes first", () => {
		const routes = routesWith({
			ends: [{ nodeId: "ready", status: "finished", count: 27 }],
		});
		expect(workAnswer(flow, routes, { at: 0, runs: 8, finished: 2 }, day)).toBe(
			"Worse since your change of 12 Dec: 6 of the last 8 runs did not finish.",
		);
	});
});

describe("what does it cost?", () => {
	test("per run, with energy and cleaner hours as a count", () => {
		const routes = routesWith({
			costUsd: 120.15,
			energyWh: 540,
			cleaner: { in: 17, of: 27 },
		});
		expect(costAnswer(routes)).toBe(
			"$4.45 and ≈ 540 Wh a run. 17 of 27 runs started in a cleaner hour.",
		);
	});

	test("says when failed runs take a large part of the spend", () => {
		const routes = routesWith({ runs: 10, costUsd: 120, failedUsd: 80 });
		expect(costAnswer(routes)).toBe(
			"$12.00 a run. $80.00 of $120.00 went to runs that failed.",
		);
	});
});

describe("when does it need you?", () => {
	test("never, without a Gate", () => {
		expect(youAnswer(noGate, routesWith())).toBe(
			"Never. This flow has no Gate, so it does not wait for you.",
		);
	});

	test("how often and how long, at one Gate", () => {
		const routes = routesWith({
			stations: {
				ask: {
					visits: 5,
					runs: 4,
					costUsd: 0,
					ms: [339 * MIN],
					outcomes: {},
				},
			},
		});
		expect(youAnswer(flow, routes)).toBe(
			"At one Gate, in 4 of 27 runs. A run that reaches it waits 5h 39m for you.",
		);
	});

	test("rarely, when under one in ten runs ask", () => {
		const routes = routesWith({
			runs: 230,
			stations: {
				ask: {
					visits: 24,
					runs: 20,
					costUsd: 0,
					ms: [196 * MIN],
					outcomes: {},
				},
			},
		});
		expect(youAnswer(flow, routes)).toBe(
			"Rarely. 20 of 230 runs ask you. You answer in 3h 16m.",
		);
	});
});
