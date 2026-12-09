import { describe, expect, test } from "bun:test";
import {
	createScheduleHistories,
	type ScheduleFact,
	scheduleKey,
} from "./schedule-history";

const P = "project-1";
const S = "nightly";

describe("the histories of the schedules", () => {
	test("know nothing of a schedule without a fact", () => {
		expect(createScheduleHistories().of(P, S)).toBeUndefined();
	});

	test("a fired fact is the last result, and its run is one the schedule started", () => {
		const book = createScheduleHistories();
		book.apply({
			kind: "fired",
			projectId: P,
			scheduleId: S,
			at: 100,
			runId: "run-1",
			error: null,
		});
		expect(book.of(P, S)).toEqual({
			lastAt: 100,
			last: { kind: "fired", at: 100, runId: "run-1" },
			runIds: ["run-1"],
			held: null,
		});
	});

	test("a start that failed reads as failed, with its words", () => {
		const book = createScheduleHistories();
		book.apply({
			kind: "fired",
			projectId: P,
			scheduleId: S,
			at: 100,
			runId: null,
			error: 'The flow "gone" does not exist.',
		});
		expect(book.of(P, S)).toEqual({
			lastAt: 100,
			last: {
				kind: "failed",
				at: 100,
				error: 'The flow "gone" does not exist.',
			},
			runIds: [],
			held: null,
		});

		book.apply({
			kind: "fired",
			projectId: P,
			scheduleId: S,
			at: 200,
			runId: null,
			error: null,
		});
		expect(book.of(P, S)?.last).toEqual({
			kind: "failed",
			at: 200,
			error: "The run did not start.",
		});
	});

	test("a skipped fact keeps its reason and the run that still ran", () => {
		const book = createScheduleHistories();
		book.apply({
			kind: "skipped",
			projectId: P,
			scheduleId: S,
			at: 100,
			reason: "An earlier run of this schedule is still waiting.",
			runId: "run-1",
		});
		expect(book.of(P, S)).toEqual({
			lastAt: 100,
			last: {
				kind: "skipped",
				at: 100,
				reason: "An earlier run of this schedule is still waiting.",
				runId: "run-1",
			},
			runIds: [],
			held: null,
		});
	});

	test("the start of a run with the schedule as its trigger counts as fired", () => {
		const book = createScheduleHistories();
		book.apply({
			kind: "run-started",
			projectId: P,
			scheduleId: S,
			at: 100,
			runId: "cut-short",
		});
		expect(book.of(P, S)?.last).toEqual({
			kind: "fired",
			at: 100,
			runId: "cut-short",
		});
		book.apply({
			kind: "fired",
			projectId: P,
			scheduleId: S,
			at: 100,
			runId: "cut-short",
			error: null,
		});
		expect(book.of(P, S)?.runIds).toEqual(["cut-short"]);
	});

	test("an older fact does not replace a newer last result, and a fact of the same time does", () => {
		const book = createScheduleHistories();
		const fired = (at: number, runId: string) =>
			book.apply({
				kind: "fired",
				projectId: P,
				scheduleId: S,
				at,
				runId,
				error: null,
			});
		fired(200, "run-2");
		fired(100, "run-1");
		expect(book.of(P, S)).toEqual({
			lastAt: 200,
			last: { kind: "fired", at: 200, runId: "run-2" },
			runIds: ["run-2", "run-1"],
			held: null,
		});
		book.apply({
			kind: "skipped",
			projectId: P,
			scheduleId: S,
			at: 200,
			reason: "why",
			runId: null,
		});
		expect(book.of(P, S)?.last?.kind).toBe("skipped");
	});

	test("a schedule id is its own in each project", () => {
		const book = createScheduleHistories();
		book.apply({
			kind: "fired",
			projectId: P,
			scheduleId: S,
			at: 100,
			runId: "run-1",
			error: null,
		});
		expect(book.of("project-2", S)).toBeUndefined();
		expect(scheduleKey(P, S)).not.toBe(scheduleKey("project-2", S));
	});

	test("keep the last five runs of a schedule, the newest last", () => {
		const book = createScheduleHistories();
		for (const [at, runId] of ["old", "a", "b", "c", "d", "e"].entries()) {
			book.apply({
				kind: "run-started",
				projectId: P,
				scheduleId: S,
				at,
				runId,
			});
			book.apply({
				kind: "fired",
				projectId: P,
				scheduleId: S,
				at,
				runId,
				error: null,
			});
		}
		expect(book.of(P, S)?.runIds).toEqual(["a", "b", "c", "d", "e"]);
	});
});

describe("a book made from the state of another", () => {
	const facts = (holdId: string, at: number) => [
		{ kind: "held" as const, projectId: P, scheduleId: S, at, holdId },
		{ kind: "hold-ended" as const, holdId, runId: null, error: null },
		{ kind: "held" as const, projectId: P, scheduleId: S, at, holdId },
	];

	test("reads the same histories, and goes on the same with the next facts", () => {
		const book = createScheduleHistories();
		const restored = () =>
			createScheduleHistories(JSON.parse(JSON.stringify(book.state())));
		book.apply({
			kind: "fired",
			projectId: P,
			scheduleId: S,
			at: 50,
			runId: "run-1",
			error: null,
		});
		book.apply({
			kind: "held",
			projectId: "project-2",
			scheduleId: S,
			at: 60,
			holdId: "hold-open",
		});
		const [held, ended, late] = facts("hold-1", 100);
		book.apply(held as ScheduleFact);
		book.apply(ended as ScheduleFact);
		const again = restored();
		expect(again.of(P, S)).toEqual(book.of(P, S));
		expect(again.of("project-2", S)).toEqual(book.of("project-2", S));
		for (const next of [
			late,
			...facts("hold-2", 200).slice(0, 1),
		] as ScheduleFact[]) {
			book.apply(next);
			again.apply(next);
			expect(again.of(P, S)).toEqual(book.of(P, S));
		}
		const end: ScheduleFact = {
			kind: "hold-ended",
			holdId: "hold-open",
			runId: "run-2",
			error: null,
		};
		book.apply(end);
		again.apply(end);
		expect(again.of(P, S)).toEqual(book.of(P, S));
		expect(again.of("project-2", S)).toEqual(book.of("project-2", S));
		expect(again.of(P, S)?.held).toEqual({ at: 200, holdId: "hold-2" });
		expect(again.of("project-2", S)?.last).toEqual({
			kind: "fired",
			at: 60,
			runId: "run-2",
		});
	});

	test("keeps the open holds and the last ended hold of each schedule", () => {
		const book = createScheduleHistories();
		for (const fact of [...facts("hold-1", 100), ...facts("hold-2", 200)]) {
			book.apply(fact as ScheduleFact);
		}
		book.apply({
			kind: "held",
			projectId: P,
			scheduleId: "other",
			at: 300,
			holdId: "hold-3",
		});
		expect(book.state().holds.map(([holdId]) => holdId)).toEqual([
			"hold-3",
			"hold-2",
		]);
	});
});

describe("a held start", () => {
	const held = {
		kind: "held" as const,
		projectId: P,
		scheduleId: S,
		at: 100,
		holdId: "hold-1",
	};

	test("takes its cron time, and a later start ends it", () => {
		const book = createScheduleHistories();
		book.apply(held);
		expect(book.of(P, S)).toMatchObject({ lastAt: 100, last: null });
		expect(book.of(P, S)?.held).toEqual({ at: 100, holdId: "hold-1" });
		book.apply({
			kind: "fired",
			projectId: P,
			scheduleId: S,
			at: 300,
			runId: "now",
			error: null,
		});
		expect(book.of(P, S)?.held).toBeNull();
	});

	test("a skip of a newer cron time leaves it", () => {
		const book = createScheduleHistories();
		book.apply(held);
		book.apply({
			kind: "skipped",
			projectId: P,
			scheduleId: S,
			at: 200,
			reason: "waits",
			runId: null,
		});
		expect(book.of(P, S)?.held?.holdId).toBe("hold-1");
	});

	test("a removed start ends it, at its cron time, and says why", () => {
		const book = createScheduleHistories();
		book.apply(held);
		book.apply({
			kind: "hold-ended",
			holdId: "hold-1",
			runId: null,
			error: null,
		});
		expect(book.of(P, S)).toMatchObject({
			lastAt: 100,
			last: {
				kind: "skipped",
				at: 100,
				reason: "The start that waited for a cleaner hour was removed.",
				runId: null,
			},
			held: null,
		});
	});

	test("a start that could not start ends it as failed, with its words", () => {
		const book = createScheduleHistories();
		book.apply(held);
		book.apply({
			kind: "hold-ended",
			holdId: "hold-1",
			runId: null,
			error: "The run cap is reached.",
		});
		expect(book.of(P, S)).toMatchObject({
			last: { kind: "failed", at: 100, error: "The run cap is reached." },
			held: null,
		});
	});

	test("a start that ended with a run ends it as fired", () => {
		const book = createScheduleHistories();
		book.apply(held);
		book.apply({
			kind: "hold-ended",
			holdId: "hold-1",
			runId: "run-1",
			error: null,
		});
		expect(book.of(P, S)).toMatchObject({
			last: { kind: "fired", at: 100, runId: "run-1" },
			runIds: ["run-1"],
			held: null,
		});
	});

	test("the end of another start leaves it", () => {
		const book = createScheduleHistories();
		book.apply(held);
		book.apply({
			kind: "hold-ended",
			holdId: "hold-2",
			runId: null,
			error: null,
		});
		expect(book.of(P, S)?.held?.holdId).toBe("hold-1");
	});

	test("a hold that ended before its schedule wrote it down stays ended", () => {
		const book = createScheduleHistories();
		book.apply(held);
		book.apply({
			kind: "hold-ended",
			holdId: "hold-1",
			runId: null,
			error: null,
		});
		book.apply(held);
		expect(book.of(P, S)?.held).toBeNull();
	});
});
