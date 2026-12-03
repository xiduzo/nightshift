import { describe, expect, test } from "bun:test";
import type { Schedule } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { atLocal } from "@nightshift/time/testing";
import { allowing } from "../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT } from "../../contract";
import { createScheduleWatch } from "../domain/schedule-watch";
import { schedulePorts } from "../test-support";
import { fireDueSchedules } from "./fire-due-schedules";
import { runScheduleNow } from "./run-schedule-now";

function at(day: number, hours: number, minutes = 0, seconds = 0): number {
	return atLocal(2026, 9, day, hours, minutes, seconds);
}

const P = "project-1";
const SPACE = "space-1";
const ANN = { personId: "person-ann", door: "session" as const };

function nightly(extra: Partial<Schedule> = {}): Schedule {
	return {
		id: "nightly",
		flow: "night",
		inputs: {},
		cron: "0 22 * * *",
		enabled: true,
		...extra,
	};
}

async function project(schedules: Schedule[], now = at(16, 12)) {
	const ports = await schedulePorts(now);
	for (const spaceId of [SPACE, "space-2"]) {
		ports.access.members.join(spaceId, ANN.personId, "member");
	}
	ports.projects.add({ id: P, spaceId: SPACE });
	ports.store.seed(P, { schedules });
	const runNow = runScheduleNow(ports);
	return {
		ports,
		runNowAs: runNow,
		runNow: (scheduleId: string) =>
			runNow(ANN, { spaceId: SPACE, projectId: P, scheduleId }),
		runNowAsNightShift: (scheduleId: string) =>
			runNow(NIGHT_SHIFT, { spaceId: SPACE, projectId: P, scheduleId }),
		runNowIn: (spaceId: string) =>
			runNow(ANN, { spaceId, projectId: P, scheduleId: "nightly" }),
	};
}

const refusalOf = (work: Promise<unknown>) =>
	work.then(
		() => null,
		(error: unknown) => error,
	);

describe("Run now", () => {
	test("starts the schedule's run at once, with its inputs and the schedule as the trigger", async () => {
		const { ports, runNow } = await project([
			nightly({ inputs: { epic: "42" }, stopAt: "07:00", baseRef: "main" }),
		]);
		const run = await runNow("nightly");
		expect(ports.runs.started).toHaveLength(1);
		expect(ports.runs.started[0]).toMatchObject({
			input: {
				projectId: P,
				flowName: "night",
				inputs: { epic: "42" },
				baseRef: "main",
				stopAt: at(17, 7),
			},
			trigger: { kind: "schedule", scheduleId: "nightly", at: at(16, 12) },
		});
		expect(run).toBe(ports.runs.started[0]?.run as typeof run);
		expect(await ports.facts()).toEqual([
			{
				kind: "fired",
				projectId: P,
				scheduleId: "nightly",
				at: at(16, 12),
				runId: run.id,
				error: null,
			},
		]);
	});

	test("the run is the schedule's Person's, else the person's who asks", async () => {
		const { ports, runNow, runNowAsNightShift } = await project([
			nightly({ id: "mine" }),
			nightly({ id: "carols", person: "person-carol" }),
			nightly({ id: "nobodys" }),
		]);
		await runNow("mine");
		await runNow("carols");
		await runNowAsNightShift("nobodys");
		expect(ports.runs.started.map((start) => start.input.startedBy)).toEqual([
			"person-ann",
			"person-carol",
			undefined,
		]);
	});

	test("tonight's start still fires after it, and a pause tonight stays", async () => {
		const paused = nightly({ id: "paused", pausedUntil: at(17, 6) });
		const { ports, runNow } = await project([nightly(), paused]);
		const look = fireDueSchedules({
			...ports,
			watch: createScheduleWatch(ports.clock()),
		});
		const idle = { held: () => false, stopped: () => false };
		await look(idle);
		await runNow("nightly");
		await runNow("paused");
		ports.runs.setStatus("run-1", "finished");
		ports.runs.setStatus("run-2", "finished");
		expect(
			(await ports.store.list(P, { validate: false })).schedules[1],
		).toEqual(paused);

		ports.clock.set(at(16, 22, 0, 20));
		await look(idle);
		expect(
			(await ports.facts()).map((fact) => [
				fact.kind,
				fact.scheduleId,
				fact.at,
			]),
		).toEqual([
			["fired", "nightly", at(16, 12)],
			["fired", "paused", at(16, 12)],
			["fired", "nightly", at(16, 22)],
			["skipped", "paused", at(16, 22)],
		]);
	});

	test("a start that waits for a cleaner hour is removed, and the run starts now", async () => {
		const { ports, runNow } = await project(
			[nightly({ cleanerWaitMinutes: 360 })],
			at(16, 21, 59),
		);
		const look = fireDueSchedules({
			...ports,
			watch: createScheduleWatch(ports.clock()),
		});
		const idle = { held: () => false, stopped: () => false };
		await look(idle);
		ports.runs.holdsUntil(at(17, 3));
		ports.clock.set(at(16, 22, 0, 20));
		await look(idle);
		expect(await ports.runs.holds(P)).toHaveLength(1);

		ports.clock.set(at(16, 23));
		await runNow("nightly");
		expect(await ports.runs.holds(P)).toEqual([]);
		expect(ports.runs.started).toHaveLength(1);
	});

	test("refuses while an earlier run of the schedule is open, and starts nothing", async () => {
		const { ports, runNow } = await project([nightly()]);
		await runNow("nightly");
		ports.runs.setStatus("run-1", "waiting");
		const refused = await refusalOf(runNow("nightly"));
		expect(refused).toBeInstanceOf(Refusal);
		expect(refused).toMatchObject({
			kind: "conflict",
			message:
				"An earlier run of this schedule is still waiting. Wait for it to end, or stop it.",
		});
		expect(ports.runs.started).toHaveLength(1);

		ports.runs.setStatus("run-1", "stopped");
		await runNow("nightly");
		expect(ports.runs.started).toHaveLength(2);
	});

	test("refuses a schedule that does not exist, and one that starts no flow", async () => {
		const { ports, runNow } = await project([
			{ id: "signal-only", inputs: {}, enabled: true },
		]);
		expect(await refusalOf(runNow("gone"))).toMatchObject({
			kind: "not-found",
			message: "This schedule does not exist. Someone may have removed it.",
		});
		expect(await refusalOf(runNow("signal-only"))).toMatchObject({
			kind: "invalid",
			message: "This schedule starts no flow.",
		});
		expect(ports.runs.started).toEqual([]);
		expect(await ports.facts()).toEqual([]);
	});

	test("a project of another Space is not found, before anyone is asked anything", async () => {
		const { ports, runNowIn } = await project([nightly()]);
		expect(await refusalOf(runNowIn("space-2"))).toMatchObject({
			kind: "not-found",
		});
		expect(ports.runs.shown).toEqual([]);
		expect(ports.runs.started).toEqual([]);
	});

	test("asks who may see the run before it starts it, and shows the run as that says", async () => {
		const { ports, runNow } = await project([nightly()]);
		ports.runs.hidePaths();
		const start = ports.runs.start;
		let askedBeforeStart = 0;
		ports.runs.start = async (input, trigger) => {
			askedBeforeStart = ports.runs.shown.length;
			return start(input, trigger);
		};
		const run = await runNow("nightly");
		expect(askedBeforeStart).toBe(1);
		expect(ports.runs.shown).toEqual([{ spaceId: SPACE, actor: ANN }]);
		expect(run.worktreePath).toBe("");
		expect(ports.runs.started[0]?.run.worktreePath).not.toBe("");
	});

	test("what the start refuses passes through, and nothing is logged", async () => {
		const { ports, runNow } = await project([nightly()]);
		const cap = new Refusal("conflict", "The run cap is reached.");
		ports.runs.failNextStart(cap);
		expect(await refusalOf(runNow("nightly"))).toBe(cap);
		expect(await ports.facts()).toEqual([]);
	});

	test("works while the scheduler is switched off", async () => {
		const { ports, runNow } = await project([nightly()]);
		ports.switch.turn(false);
		ports.switch.start(false);
		await runNow("nightly");
		expect(ports.runs.started).toHaveLength(1);
	});

	test("owners, admins and members may, and nobody else", async () => {
		const { ports, runNowAs } = await project([nightly()]);
		for (const spaceId of [SPACE, "space-2"]) {
			expect(
				await ports.access.whoMay(
					spaceId,
					(actor) =>
						runNowAs(actor, { spaceId, projectId: P, scheduleId: "nightly" }),
					async () => [
						ports.runs.shown,
						ports.runs.started,
						await ports.facts(),
					],
				),
			).toEqual(allowing("owner", "admin", "member"));
		}
	});
});
