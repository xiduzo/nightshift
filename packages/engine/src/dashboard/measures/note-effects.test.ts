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

/*
 * Before and after one kept note in one flow (ADR 49): the runs from the
 * first run that got the note on, against the 10 runs before it.
 */

const HOUR = 60 * 60 * 1000;

/** A run of `night` that started at hour `hour`: it finished, or it failed. */
const ran = (hour: number, finished = true, flowName = "night"): RunSummary =>
	runSummaryOf({
		flowName,
		createdAt: hour * HOUR,
		endedAt: hour * HOUR + 60_000,
		status: finished ? "finished" : "failed",
	});

/** A save at hour `hour` that changed one step. */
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

/** The effect of a note whose first run started at hour `hour`. */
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
			// 12 runs before: only the last 10 count, and 5 of those finished.
			...Array.from({ length: 12 }, (_, index) => ran(index, index >= 7)),
			// The first run that got the note, and 3 more: 3 of 4 finished.
			ran(20),
			ran(21, false),
			ran(22),
			ran(23),
			// A run of another flow, a test run and a run that still goes do not count.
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
		// 3 on each side is enough.
		expect(effect([...before, ran(10), ran(11), ran(12)], 10).verdict).not.toBe(
			"few",
		);
	});

	test("says when a person changed the flow in the time of the runs it compares", () => {
		const runs = [ran(5), ran(6), ran(7), ran(10), ran(11), ran(12)];
		// Before the first run it compares: not in the window.
		expect(effect(runs, 10, [save(4)]).flowChanged).toBe(false);
		// Between the runs before, and since the note.
		expect(effect(runs, 10, [save(6.5)]).flowChanged).toBe(true);
		expect(effect(runs, 10, [save(11.5)]).flowChanged).toBe(true);
		// A save that only moves steps on the canvas is no change.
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
