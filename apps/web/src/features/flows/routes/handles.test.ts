import { describe, expect, test } from "bun:test";
import type { FlowMove, FlowRoutes } from "@nightshift/client";
import type { Flow } from "@nightshift/flows";
import { handleMarks, handlesOf, limitCovering } from "./handles";

const MIN = 60_000;

function routesWith(fields: Partial<FlowRoutes> = {}): FlowRoutes {
	return {
		runs: 10,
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
		{ id: "review", type: "agent", label: "Review critically" },
		{ id: "ask", type: "decision", by: "person", label: "Needs you" },
	],
	edges: [],
} as unknown as Flow;

const sameAnswer: FlowMove = {
	kind: "sameAnswer",
	runId: "r1",
	nodeId: "ask",
	choice: "leave",
	times: 21,
	of: 24,
	deadline: false,
};

const endsRuns: FlowMove = {
	kind: "endsRuns",
	runId: "r2",
	nodeId: "review",
	runs: 14,
	of: 27,
	agent: true,
};

describe("handles", () => {
	test("each suggested move sits with the question it answers", () => {
		const handles = handlesOf(flow, routesWith(), [sameAnswer, endsRuns], null);
		expect(handles.you.map((handle) => handle.key)).toEqual(["sameAnswer:ask"]);
		expect(handles.work.map((handle) => handle.key)).toEqual([
			"endsRuns:review",
		]);
		expect(handles.cost).toEqual([]);
	});

	test("a step without a time limit and one very long visit gets a limit offered", () => {
		const ms = [...Array.from({ length: 60 }, () => MIN), 191 * MIN];
		const { work } = handlesOf(
			flow,
			routesWith({
				stations: {
					review: { visits: 61, runs: 40, costUsd: 1, ms, outcomes: {} },
				},
			}),
			[],
			null,
		);
		expect(work[0]).toMatchObject({ kind: "no-limit", minutes: 5 });
	});

	test("a step that always takes long gets no limit offered", () => {
		const ms = Array.from({ length: 20 }, () => 40 * MIN);
		const { work } = handlesOf(
			flow,
			routesWith({
				stations: {
					review: { visits: 20, runs: 20, costUsd: 1, ms, outcomes: {} },
				},
			}),
			[],
			null,
		);
		expect(work).toEqual([]);
	});

	test("scheduled starts that mostly miss cleaner hours get a wait offered first", () => {
		const routes = routesWith({ cleaner: { in: 64, of: 230 } });
		const { cost } = handlesOf(flow, routes, [], {
			starts: { starting: 1, waiting: 0 },
			minutes: 360,
		});
		expect(cost[0]).toMatchObject({
			kind: "cleaner-wait",
			text: "166 of 230 runs started outside a cleaner hour. A scheduled start can wait up to 6h for one.",
		});
	});

	test("no wait is offered when every schedule waits already, or when most runs are cleaner", () => {
		const waiting = { starts: { starting: 1, waiting: 1 }, minutes: 360 };
		const mostlyCleaner = { starts: { starting: 1, waiting: 0 }, minutes: 360 };
		expect(
			handlesOf(flow, routesWith({ cleaner: { in: 1, of: 10 } }), [], waiting)
				.cost,
		).toEqual([]);
		expect(
			handlesOf(
				flow,
				routesWith({ cleaner: { in: 8, of: 10 } }),
				[],
				mostlyCleaner,
			).cost,
		).toEqual([]);
	});

	test("the station sentence marks the parts a handle is about", () => {
		const ms = [...Array.from({ length: 60 }, () => MIN), 191 * MIN];
		const handles = handlesOf(
			flow,
			routesWith({
				stations: {
					review: { visits: 61, runs: 40, costUsd: 1, ms, outcomes: {} },
				},
			}),
			[sameAnswer],
			null,
		);
		expect([...handleMarks(handles)].sort()).toEqual([
			"no-limit:review",
			"same-answer:ask",
		]);
	});

	test("the limit covers almost every visit and stays under the longest", () => {
		expect(limitCovering([MIN, 2 * MIN, 12 * MIN, 400 * MIN])).toBeNull();
		expect(
			limitCovering([...Array.from({ length: 99 }, () => 12 * MIN), 400 * MIN]),
		).toBe(15);
	});
});
