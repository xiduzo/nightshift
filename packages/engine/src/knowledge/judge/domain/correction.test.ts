import { describe, expect, test } from "bun:test";
import { type CorrectionNote, planCorrection } from "./correction";

const FLOW = { kind: "flow", flow: "nightly" } as const;
const OTHER = { kind: "flow", flow: "weekly" } as const;

const note = (
	id: string,
	state: CorrectionNote["state"],
	more: Partial<CorrectionNote> = {},
): CorrectionNote => ({
	id,
	file: `learnings/${state}/flows/nightly/${id}.md`,
	scope: FLOW,
	text: id,
	state,
	told: false,
	helped: 0,
	at: 0,
	trialSince: null,
	...more,
});

const sameStart = (a: string, b: string) => a[0] === b[0];
const never = () => false;
const ids = (notes: readonly CorrectionNote[]) => notes.map((each) => each.id);

describe("planCorrection", () => {
	test("restores a retired note that no other note repeats, and folds nothing", () => {
		const plan = planCorrection(
			[note("a", "accepted")],
			[note("b", "retired"), note("c", "retired")],
			never,
		);
		expect(ids(plan.restore)).toEqual(["b", "c"]);
		expect(plan.fold).toEqual([]);
	});

	test("of notes that say the same, the one with the most helped marks stays", () => {
		const plan = planCorrection(
			[note("a1", "accepted", { helped: 1 })],
			[note("a2", "retired", { helped: 3 }), note("a3", "retired")],
			sameStart,
		);
		expect(ids(plan.restore)).toEqual(["a2"]);
		expect(ids(plan.fold)).toEqual(["a1", "a3"]);
	});

	test("with the same marks a live note stays, a kept one before one on trial", () => {
		const plan = planCorrection(
			[note("a1", "trial", { at: 9 }), note("a2", "accepted")],
			[note("a3", "retired", { at: 9 })],
			sameStart,
		);
		expect(plan.restore).toEqual([]);
		expect(ids(plan.fold)).toEqual(["a1", "a3"]);
	});

	test("with the same marks and the same state the newest stays", () => {
		const plan = planCorrection(
			[],
			[note("a1", "retired", { at: 1 }), note("a2", "retired", { at: 2 })],
			sameStart,
		);
		expect(ids(plan.restore)).toEqual(["a2"]);
		expect(ids(plan.fold)).toEqual(["a1"]);
	});

	test("a note that a person told always stays, and is never folded", () => {
		const plan = planCorrection(
			[
				note("a1", "accepted", { told: true }),
				note("a2", "accepted", { told: true }),
				note("a3", "accepted", { helped: 5 }),
			],
			[note("a4", "retired", { helped: 9 })],
			sameStart,
		);
		expect(plan.restore).toEqual([]);
		expect(ids(plan.fold)).toEqual(["a4", "a3"]);
	});

	test("notes of two flows are not compared, a note of the project is compared with each", () => {
		const apart = planCorrection(
			[note("a1", "accepted")],
			[note("a2", "retired", { scope: OTHER })],
			sameStart,
		);
		expect(ids(apart.restore)).toEqual(["a2"]);
		expect(apart.fold).toEqual([]);
		const project = planCorrection(
			[note("a1", "accepted", { scope: { kind: "project" } })],
			[note("a2", "retired", { scope: OTHER })],
			sameStart,
		);
		expect(project.restore).toEqual([]);
		expect(ids(project.fold)).toEqual(["a2"]);
	});

	test("the same id is the same note, also when the words are not compared", () => {
		const plan = planCorrection(
			[note("a", "accepted")],
			[note("a", "retired")],
			never,
		);
		expect(plan.restore).toEqual([]);
		expect(plan.fold.map((each) => each.state)).toEqual(["retired"]);
	});

	test("extra copies among the live notes are folded too", () => {
		const plan = planCorrection(
			[
				note("a1", "accepted", { helped: 2 }),
				note("a2", "accepted"),
				note("a3", "trial"),
			],
			[],
			sameStart,
		);
		expect(plan.restore).toEqual([]);
		expect(ids(plan.fold)).toEqual(["a2", "a3"]);
	});
});
