import { describe, expect, test } from "bun:test";
import type { FlowRevisionItem } from "../../flows";
import type { RunSummary } from "../../read";
import { runSummaryOf } from "../adapters/out/in-memory-neighbours";
import { changesOf, ownEndedRuns } from "./domain/changes";
import {
	momentsToCompare,
	noteEffect,
	noteEffects,
	runsByFlow,
} from "./domain/note-effects";

const HOUR = 60 * 60 * 1000;

const ran = (hour: number, finished = true, flowName = "night"): RunSummary =>
	runSummaryOf({
		flowName,
		createdAt: hour * HOUR,
		endedAt: hour * HOUR + 60_000,
		status: finished ? "finished" : "failed",
	});

const save = (hour: number): FlowRevisionItem => ({
	id: `rev-${hour}`,
	at: hour * HOUR,
	kind: "save",
	person: null,
	device: { id: "device-1", name: "this computer" },
	current: false,
	changes: {
		added: 0,
		removed: 0,
		changed: 1,
		moved: 0,
		edges: 0,
		other: 0,
		empty: false,
	},
});

const effect = (
	runs: RunSummary[],
	hour: number,
	revisions: FlowRevisionItem[] = [],
) =>
	noteEffect(ownEndedRuns("night", runs), changesOf(revisions), {
		flow: "night",
		at: hour * HOUR,
	});

describe("before and after one kept note", () => {
	test("counts the runs from the first run that got the note on, against the 10 runs before it", () => {
		const runs = [
			...Array.from({ length: 12 }, (_, index) => ran(index, index >= 7)),
			ran(20),
			ran(21, false),
			ran(22),
			ran(23),
			ran(24, false, "week"),
			{ ...ran(25, false), test: { pinned: [], skipped: [] } },
			{ ...ran(26), status: "running" as const, endedAt: null },
		];
		expect(effect(runs, 20)).toMatchObject({
			flow: "night",
			since: 20 * HOUR,
			before: { runs: 10, finished: 5 },
			after: { runs: 4, finished: 3 },
			verdict: "better",
			flowChanged: false,
		});
	});

	test("under 3 runs on a side there is no verdict, and the counts stay", () => {
		const before = [ran(1), ran(2), ran(3, false)];
		expect(effect([...before, ran(10), ran(11)], 10)).toMatchObject({
			before: { runs: 3, finished: 2 },
			after: { runs: 2, finished: 2 },
			verdict: "few",
		});
		expect(effect([ran(1), ran(10), ran(11), ran(12)], 10)).toMatchObject({
			before: { runs: 1 },
			after: { runs: 3 },
			verdict: "few",
		});
		expect(effect([...before, ran(10), ran(11), ran(12)], 10).verdict).not.toBe(
			"few",
		);
	});

	test("says when a person changed the flow in the time of the runs it compares", () => {
		const runs = [ran(5), ran(6), ran(7), ran(10), ran(11), ran(12)];
		expect(effect(runs, 10, [save(4)]).flowChanged).toBe(false);
		expect(effect(runs, 10, [save(6.5)]).flowChanged).toBe(true);
		expect(effect(runs, 10, [save(11.5)]).flowChanged).toBe(true);
		const moved = {
			...save(11.5),
			changes: { ...save(1).changes, empty: true },
		};
		expect(effect(runs, 10, [moved as FlowRevisionItem]).flowChanged).toBe(
			false,
		);
	});

	test("a note has at most 3 flows, the flow with the most runs first", () => {
		const runs = [
			...["a", "b", "b", "c", "c", "c", "d", "d", "d", "d"].map((flow, hour) =>
				ran(hour, true, flow),
			),
		];
		const runsOf = runsByFlow(runs);
		const moments = ["a", "b", "c", "d"].map((flow) => ({
			id: "n1",
			text: "Use bun.",
			flow,
			at: 0,
		}));
		const shown = momentsToCompare(
			[...moments, { id: "n2", text: "Ask first.", flow: "a", at: 0 }],
			runsOf,
		);
		const effects = noteEffects(shown, runsOf, new Map());
		expect(effects.n1?.map((each) => each.flow)).toEqual(["d", "c", "b"]);
		expect(effects.n2?.map((each) => [each.flow, each.after.runs])).toEqual([
			["a", 1],
		]);
	});
});
