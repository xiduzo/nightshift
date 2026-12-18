import { describe, expect, test } from "bun:test";
import type { FlowRoutes } from "@nightshift/client";
import type { Flow } from "@nightshift/flows";
import { limitCovering, worthALook } from "./worth-a-look";

const MIN = 60_000;

function routesWith(stations: FlowRoutes["stations"]): FlowRoutes {
	return {
		runs: 10,
		from: 0,
		to: 0,
		edges: {},
		stations,
		averageMs: null,
		longestMs: null,
		costUsd: 0,
		ends: [],
		startsByHour: [],
	};
}

const flow = {
	nodes: [
		{ id: "review", type: "agent", label: "Review critically" },
		{ id: "ask", type: "decision", by: "person", label: "Needs you" },
	],
	edges: [],
} as unknown as Flow;

describe("worth a look", () => {
	test("a person who picks the same answer almost every time gets a rule offered", () => {
		const looks = worthALook(
			flow,
			routesWith({
				ask: {
					visits: 24,
					runs: 20,
					costUsd: 0,
					ms: [60 * MIN],
					outcomes: { leave: 21, merge: 3 },
				},
			}),
		);
		expect(looks.map((look) => look.title)).toEqual([
			"You chose leave 21 of 24 times",
		]);
	});

	test("a step without a time limit and one very long visit gets a limit offered", () => {
		const ms = [...Array.from({ length: 60 }, () => MIN), 191 * MIN];
		const [look] = worthALook(
			flow,
			routesWith({
				review: { visits: 61, runs: 40, costUsd: 1, ms, outcomes: {} },
			}),
		);
		expect(look).toMatchObject({ kind: "no-limit", minutes: 5 });
	});

	test("a step that always takes long is not worth a look", () => {
		const ms = Array.from({ length: 20 }, () => 40 * MIN);
		expect(
			worthALook(
				flow,
				routesWith({
					review: { visits: 20, runs: 20, costUsd: 1, ms, outcomes: {} },
				}),
			),
		).toEqual([]);
	});

	test("the limit covers almost every visit and stays under the longest", () => {
		expect(limitCovering([MIN, 2 * MIN, 12 * MIN, 400 * MIN])).toBeNull();
		expect(
			limitCovering([...Array.from({ length: 99 }, () => 12 * MIN), 400 * MIN]),
		).toBe(15);
	});
});
