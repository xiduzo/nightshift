import { beforeEach, describe, expect, test } from "bun:test";
import { event } from "@nightshift/db/schema";
import type { ScheduleLog } from "../../application/ports";
import type { ScheduleHistory } from "../../domain/schedule-history";
import { scheduleGround } from "../../test-support";
import { drizzleScheduleLog } from "./drizzle-schedule-log";

const make = async () => {
	const ground = await scheduleGround();
	return {
		projectId: "project-1",
		otherProjectId: "project-2",
		open: () => drizzleScheduleLog(ground.deps),
		runStarted: ground.runStarted,
		append: ground.deps.log.append,
		forgetFacts: () => ground.deps.db.delete(event),
	};
};

describe("ScheduleLog over drizzle", () => {
	let under: Awaited<ReturnType<typeof make>>;
	let log: ScheduleLog;
	let P: string;
	const S = "nightly";

	beforeEach(async () => {
		under = await make();
		log = under.open();
		P = under.projectId;
	});

	test("knows nothing of a schedule without a fact", async () => {
		expect((await log.histories()).of(P, S)).toBeUndefined();
		expect(await log.deliveries(P, S, 10)).toEqual([]);
	});

	test("a fired fact shows at once, with its run", async () => {
		const histories = await log.histories();
		await log.fired({
			projectId: P,
			scheduleId: S,
			at: 100,
			runId: "run-1",
			error: null,
		});
		expect(histories.of(P, S)).toEqual({
			lastAt: 100,
			last: { kind: "fired", at: 100, runId: "run-1" },
			runIds: ["run-1"],
			held: null,
		});
		expect((await log.histories()).of(P, S)).toEqual({
			lastAt: 100,
			last: { kind: "fired", at: 100, runId: "run-1" },
			runIds: ["run-1"],
			held: null,
		});
	});

	test("a start that failed shows as failed, with its words", async () => {
		await log.fired({
			projectId: P,
			scheduleId: S,
			at: 100,
			runId: null,
			error: 'The flow "gone" does not exist.',
		});
		expect((await log.histories()).of(P, S)).toEqual({
			lastAt: 100,
			last: {
				kind: "failed",
				at: 100,
				error: 'The flow "gone" does not exist.',
			},
			runIds: [],
			held: null,
		});
	});

	test("a skipped fact shows at once, with its reason and the run that still ran", async () => {
		const histories = await log.histories();
		await log.skipped({
			projectId: P,
			scheduleId: S,
			at: 100,
			reason: "An earlier run of this schedule is still waiting.",
			runId: "run-1",
		});
		const skipped: ScheduleHistory = {
			lastAt: 100,
			last: {
				kind: "skipped",
				at: 100,
				reason: "An earlier run of this schedule is still waiting.",
				runId: "run-1",
			},
			runIds: [],
			held: null,
		};
		expect(histories.of(P, S)).toEqual(skipped);
		expect((await log.histories()).of(P, S)).toEqual(skipped);
	});

	test("the start of a run with the schedule as its trigger counts as fired", async () => {
		await under.runStarted({
			projectId: P,
			scheduleId: S,
			at: 100,
			runId: "cut-short",
		});
		expect((await log.histories()).of(P, S)).toEqual({
			lastAt: 100,
			last: { kind: "fired", at: 100, runId: "cut-short" },
			runIds: ["cut-short"],
			held: null,
		});
	});

	test("an older fact does not replace a newer last result", async () => {
		await log.fired({
			projectId: P,
			scheduleId: S,
			at: 200,
			runId: "run-2",
			error: null,
		});
		await log.skipped({
			projectId: P,
			scheduleId: S,
			at: 100,
			reason: "late",
			runId: null,
		});
		expect((await log.histories()).of(P, S)).toEqual({
			lastAt: 200,
			last: { kind: "fired", at: 200, runId: "run-2" },
			runIds: ["run-2"],
			held: null,
		});
	});

	test("keeps each schedule and each project apart", async () => {
		await log.fired({
			projectId: P,
			scheduleId: S,
			at: 100,
			runId: "run-1",
			error: null,
		});
		const histories = await log.histories();
		expect(histories.of(P, "other")).toBeUndefined();
		expect(histories.of(under.otherProjectId, S)).toBeUndefined();
	});

	test("a log that starts again reads the same histories", async () => {
		await under.runStarted({
			projectId: P,
			scheduleId: S,
			at: 100,
			runId: "run-1",
		});
		await log.fired({
			projectId: P,
			scheduleId: S,
			at: 100,
			runId: "run-1",
			error: null,
		});
		await log.skipped({
			projectId: P,
			scheduleId: S,
			at: 200,
			reason: "You paused this schedule for tonight.",
			runId: null,
		});
		const before = (await log.histories()).of(P, S);
		const again = under.open();
		expect((await again.histories()).of(P, S)).toEqual(before);
		expect(before).toEqual({
			lastAt: 200,
			last: {
				kind: "skipped",
				at: 200,
				reason: "You paused this schedule for tonight.",
				runId: null,
			},
			runIds: ["run-1"],
			held: null,
		});
	});

	test("a log that starts again goes on from the histories the last log kept", async () => {
		for (const [n, runId] of ["run-1", "run-2", "run-3"].entries()) {
			await under.runStarted({ projectId: P, scheduleId: S, at: n, runId });
		}
		const before = (await log.histories()).of(P, S);
		await under.forgetFacts();
		await under.runStarted({
			projectId: P,
			scheduleId: S,
			at: 9,
			runId: "run-4",
		});
		const again = under.open();
		expect((await again.histories()).of(P, S)).toEqual({
			lastAt: 9,
			last: { kind: "fired", at: 9, runId: "run-4" },
			runIds: [...(before?.runIds ?? []), "run-4"],
			held: null,
		});
		expect(before?.runIds).toEqual(["run-1", "run-2", "run-3"]);
	});

	test("reads a start held for the schedule, and the end of that start", async () => {
		const trigger = { kind: "schedule", scheduleId: S, at: 100 } as const;
		await under.append({
			type: "StartHeld",
			payload: {
				holdId: "hold-1",
				projectId: P,
				walkerId: "here",
				input: { projectId: P, flowName: "night" },
				startedBy: null,
				trigger,
				at: 110,
				startAt: 3_600_000,
				latest: 7_200_000,
				share: 50,
			},
		});
		expect((await log.histories()).of(P, S)?.held).toEqual({
			at: 100,
			holdId: "hold-1",
		});
		await under.append({
			type: "HeldStartEnded",
			payload: {
				holdId: "hold-1",
				projectId: P,
				how: "time",
				runId: null,
				error: "The run cap is reached.",
			},
		});
		expect((await under.open().histories()).of(P, S)).toEqual({
			lastAt: 100,
			last: { kind: "failed", at: 100, error: "The run cap is reached." },
			runIds: [],
			held: null,
		});
	});

	test("reads the facts another log wrote since its last read", async () => {
		const other = under.open();
		await log.histories();
		await other.fired({
			projectId: P,
			scheduleId: S,
			at: 100,
			runId: "run-1",
			error: null,
		});
		expect((await log.histories()).of(P, S)?.lastAt).toBe(100);
	});

	test("lists the webhooks of one schedule, newest first, at most the limit", async () => {
		const received = (
			scheduleId: string,
			at: number,
			projectId = P,
		): Promise<void> =>
			log.received({
				projectId,
				scheduleId,
				at,
				result: "accepted",
				runId: null,
				woke: 0,
				signal: null,
				error: null,
			});
		await received("review", 100);
		await received("other", 150);
		await received("review", 200);
		await received("review", 300, under.otherProjectId);
		await log.received({
			projectId: P,
			scheduleId: "review",
			at: 400,
			result: "filtered",
			runId: null,
			woke: 0,
			signal: null,
			error: "The rule failed: boom",
		});
		await log.received({
			projectId: P,
			scheduleId: "review",
			at: 500,
			result: "accepted",
			runId: "run-9",
			woke: 2,
			signal: null,
			error: null,
		});

		expect(await log.deliveries(P, "review", 10)).toEqual([
			{ at: 500, result: "accepted", reason: null, runId: "run-9", woke: 2 },
			{
				at: 400,
				result: "filtered",
				reason: "The rule failed: boom",
				runId: null,
				woke: 0,
			},
			{ at: 200, result: "accepted", reason: null, runId: null, woke: 0 },
			{ at: 100, result: "accepted", reason: null, runId: null, woke: 0 },
		]);
		expect(
			(await log.deliveries(P, "review", 2)).map((delivery) => delivery.at),
		).toEqual([500, 400]);
		expect((await log.histories()).of(P, "review")).toBeUndefined();
	});
});
