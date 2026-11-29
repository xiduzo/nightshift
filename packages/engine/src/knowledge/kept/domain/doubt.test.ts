import { describe, expect, test } from "bun:test";
import type { LearningScope } from "@nightshift/flows";
import {
	inScope,
	NOTE_USE_MS,
	type NoteUse,
	noteDoubt,
	noteGets,
} from "./doubt";

/** Doubt about a kept note: derived from the flows and the log, never stored. */

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;
const ID = "0123456789abcdef";
const OTHER = "fedcba9876543210";

const PROJECT: LearningScope = { kind: "project" };
const FLOW: LearningScope = { kind: "flow", flow: "nightly" };
const NODE: LearningScope = {
	kind: "node",
	flow: "nightly",
	node: "review/fix",
};

const use = (daysAgo: number, notes: string[], at: Partial<NoteUse> = {}) => ({
	at: NOW - daysAgo * DAY,
	step: `run-${daysAgo}:s1`,
	notes,
	...at,
});

const doubt = (
	note: { scope?: LearningScope; keptDaysAgo?: number },
	uses: NoteUse[],
	exists = true,
) =>
	noteDoubt(
		{
			id: ID,
			scope: note.scope ?? PROJECT,
			keptAt: NOW - (note.keptDaysAgo ?? 10) * DAY,
		},
		{ exists, uses, now: NOW },
	);

describe("the doubt about a kept note", () => {
	test("none: a step in its scope got it since it was kept", () => {
		expect(doubt({}, [use(2, [ID]), use(1, [OTHER])])).toBeNull();
	});

	test("none: it is new, and no step ran in its scope yet", () => {
		expect(doubt({ keptDaysAgo: 3 }, [])).toBeNull();
		// A session from before it was kept, or on that day, says nothing.
		expect(doubt({ keptDaysAgo: 3 }, [use(5, [OTHER])])).toBeNull();
		expect(doubt({ keptDaysAgo: 3 }, [use(2.5, [OTHER])])).toBeNull();
	});

	test("stranded: the project no longer has its flow or node", () => {
		expect(
			doubt({ scope: FLOW }, [use(1, [ID], { flow: "nightly" })], false),
		).toBe("stranded");
	});

	test("left-out: steps in its scope got notes, and never this one", () => {
		expect(doubt({}, [use(2, [OTHER]), use(1, [])])).toBe("left-out");
		// Only the sessions in its scope count.
		const elsewhere = use(1, [OTHER], { flow: "weekly", node: "check" });
		expect(doubt({ scope: FLOW }, [elsewhere])).toBeNull();
		const here = use(1, [OTHER], { flow: "nightly", node: "check" });
		expect(doubt({ scope: FLOW }, [here])).toBe("left-out");
		expect(doubt({ scope: NODE }, [here])).toBeNull();
	});

	test("unused: kept more than 30 days ago, and no step in its scope since", () => {
		expect(doubt({ keptDaysAgo: 40 }, [])).toBe("unused");
		expect(doubt({ keptDaysAgo: 30 }, [])).toBeNull();
		// A session older than the 30 days is not read.
		const old: NoteUse = { ...use(0, [ID]), at: NOW - NOTE_USE_MS - 1 };
		expect(doubt({ keptDaysAgo: 40 }, [old])).toBe("unused");
		const elsewhere = use(1, [OTHER], { flow: "weekly", node: "check" });
		expect(doubt({ keptDaysAgo: 40, scope: FLOW }, [elsewhere])).toBe("unused");
	});
});

describe("the sessions in a scope", () => {
	test("a session outside a flow's run is in the project only", () => {
		const outside = use(1, []);
		expect(inScope(PROJECT, outside)).toBe(true);
		expect(inScope(FLOW, outside)).toBe(false);
		const at = use(1, [], { flow: "nightly", node: "review/fix" });
		expect([PROJECT, FLOW, NODE].map((scope) => inScope(scope, at))).toEqual([
			true,
			true,
			true,
		]);
	});
});

describe("how often a note was given", () => {
	test("counts each step once, and says when the last one got it", () => {
		const uses = [
			use(3, [ID]),
			{ ...use(3, [ID, OTHER]), at: NOW - 2 * DAY },
			use(1, [ID]),
			use(0.5, [OTHER]),
			{ ...use(4, [ID]), step: null },
		];
		expect(noteGets(ID, uses)).toEqual({ given: 3, lastGivenAt: NOW - DAY });
		expect(noteGets("none", uses)).toEqual({ given: 0, lastGivenAt: null });
	});
});
