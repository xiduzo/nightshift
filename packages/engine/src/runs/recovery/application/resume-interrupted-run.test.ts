import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Refusal } from "@nightshift/refusal";
import { runRecord } from "../../../access/adapters/out/in-memory-run-records";
import type { TakeOptions } from "../../../graph";
import type { EnginePayloads, LoggedEvent } from "../../../log";
import { RunRefusal } from "../../../run-status";
import { eventsOf } from "../adapters/out/in-memory-neighbours";
import { recoveryPorts } from "../test-support";
import {
	type ResumeInterruptedRunPorts,
	resumeInterruptedRun,
} from "./resume-interrupted-run";

const RUN_ID = "run-1";
const started = {
	projectId: "project-1",
	flowName: "f",
	title: "f",
	start: "a",
} as EnginePayloads["RunStarted"];

const interrupted = () =>
	eventsOf(RUN_ID).push("RunStarted", started).push("RunEnded", {
		status: "interrupted",
		reason: "Night Shift stopped.",
		endReason: "_OTHER",
	}).events;

let warned: unknown[][] = [];
let failed: unknown[][] = [];
let spies: ReturnType<typeof spyOn>[] = [];
beforeEach(() => {
	warned = [];
	failed = [];
	spies = [
		spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
			warned.push(args);
		}),
		spyOn(console, "error").mockImplementation((...args: unknown[]) => {
			failed.push(args);
		}),
	];
});
afterEach(() => {
	for (const spy of spies) spy.mockRestore();
});

async function setup(
	overrides: Partial<ResumeInterruptedRunPorts> = {},
	log = interrupted(),
) {
	const ports = await recoveryPorts();
	const row = runRecord({ id: RUN_ID, spaceId: "space-1" });
	ports.runs.add(row);
	ports.facts.seed(RUN_ID, log);
	ports.turns.set(RUN_ID, { row, runState: ports.fold(log), active: false });
	const options: (TakeOptions | undefined)[] = [];
	const explained: { runId: string; reason: string }[] = [];
	let why: string | null = null;
	let failure: unknown = null;
	const resume = resumeInterruptedRun({
		stopped: () => false,
		recovered: async () => {},
		openRun: ports.openRun,
		holds: ports.holds,
		facts: ports.facts,
		turns: {
			isActive: (runId) => ports.turns.isActive(runId),
			hold: (runId, work) => ports.turns.hold(runId, work),
			take: async (runId, intent, given) => {
				options.push(given);
				const taken = await ports.turns.take(runId, intent, given);
				if (failure) throw failure;
				return taken;
			},
		},
		checkResume: async () => why,
		openWork: {
			letGo: (runId) => ports.openWork.letGo(runId),
			async notContinued(runId, reason) {
				explained.push({ runId, reason });
			},
		},
		...overrides,
	});
	return {
		ports,
		resume,
		options,
		explained,
		because(reason: string) {
			why = reason;
		},
		failsWith(error: unknown) {
			failure = error;
		},
		nowIs(events: LoggedEvent[], active = false) {
			ports.turns.set(RUN_ID, { row, runState: ports.fold(events), active });
		},
	};
}

const STOPPED = "Night Shift stopped while this run ran.";

describe("resumeInterruptedRun", () => {
	test("an interrupted run continues in a Turn of the daemon, inside the start hold of its Space", async () => {
		const { ports, resume, options } = await setup();
		await resume(RUN_ID);
		expect(ports.holds.started).toEqual([{ spaceId: "space-1", when: "wait" }]);
		expect(ports.turns.taken).toEqual([
			{ runId: RUN_ID, intent: { kind: "resume", by: "daemon" } },
		]);
		expect(options[0]?.whenFull).toBe("queue");
	});

	test("a full run cap queues it, and a freed slot asks again from the top", async () => {
		const { ports, resume, options } = await setup();
		await resume(RUN_ID);
		options[0]?.retry?.();
		await new Promise((resolve) => setTimeout(resolve, 0));
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(ports.holds.started).toHaveLength(2);
		expect(ports.turns.taken).toHaveLength(2);
	});

	test("a run a person resumed meanwhile is left alone", async () => {
		const resumed = eventsOf(RUN_ID)
			.push("RunStarted", started)
			.push("RunEnded", {
				status: "interrupted",
				reason: "Night Shift stopped.",
				endReason: "_OTHER",
			})
			.push("RunResumed", {
				nodeId: "a",
				stepId: null,
				prompt: null,
				by: "person",
			});
		const { ports, resume } = await setup({}, resumed.events);
		await resume(RUN_ID);
		expect(ports.turns.taken).toEqual([]);
	});

	test("a run a drive holds is left alone", async () => {
		const { ports, resume } = await setup();
		ports.turns.set(RUN_ID, {
			row: runRecord({ id: RUN_ID, spaceId: "space-1" }),
			runState: eventsOf(RUN_ID).push("RunStarted", started).state(),
			active: true,
		});
		await resume(RUN_ID);
		expect(ports.turns.taken).toEqual([]);
	});

	test("a run that may not continue now says why on the run and lets go of what it holds", async () => {
		const { ports, resume, because, explained } = await setup();
		because("its stop time has passed.");
		await resume(RUN_ID);
		expect(ports.turns.taken).toEqual([]);
		expect(explained).toEqual([
			{
				runId: RUN_ID,
				reason: `${STOPPED} It did not continue on its own: its stop time has passed.`,
			},
		]);
		expect(ports.openWork.letGone).toEqual([RUN_ID]);
	});

	test("a resume that another run's lease refuses says so on the run and lets go of what it holds", async () => {
		const { ports, resume, failsWith, explained } = await setup();
		const words =
			'The run "deploy" holds the lease "stack" now. Resume this run when that run lets go of it.';
		failsWith(new RunRefusal("not-now", words));
		await resume(RUN_ID);
		expect(explained).toEqual([
			{
				runId: RUN_ID,
				reason: `${STOPPED} It did not continue on its own: ${words}`,
			},
		]);
		expect(ports.openWork.letGone).toEqual([RUN_ID]);
	});

	test("a resume whose service does not start again says so on the run and lets go of what it holds", async () => {
		const { ports, resume, failsWith, explained } = await setup();
		const words =
			'The service "stack" did not start again. Its computer cannot be reached now. Try again later.';
		failsWith(new RunRefusal("not-now", words));
		await resume(RUN_ID);
		expect(explained[0]?.reason).toBe(
			`${STOPPED} It did not continue on its own: ${words}`,
		);
		expect(ports.openWork.letGone).toEqual([RUN_ID]);
	});

	test("a resume that the Host of the leases cannot answer says so on the run and lets go of what it holds", async () => {
		const { ports, resume, failsWith, explained } = await setup();
		failsWith(new Refusal("unavailable", "The Host cannot be reached now."));
		await resume(RUN_ID);
		expect(explained[0]?.reason).toBe(
			`${STOPPED} It did not continue on its own: The Host cannot be reached now.`,
		);
		expect(ports.openWork.letGone).toEqual([RUN_ID]);
	});

	test("a resume that fails for a reason Night Shift does not know tells the person to resume the run, with no internals", async () => {
		const { ports, resume, failsWith, explained } = await setup();
		failsWith(new Error("SQLITE_BUSY: database is locked"));
		await resume(RUN_ID);
		expect(explained[0]?.reason).toBe(
			`${STOPPED} It did not continue on its own: something went wrong in Night Shift. Resume the run to try again.`,
		);
		expect(ports.openWork.letGone).toEqual([RUN_ID]);
		expect(failed[0]?.[0]).toBe("[engine] could not resume run run-1");
	});

	test("a resume that fails while a person continued the run meanwhile leaves the run alone", async () => {
		const { ports, resume, failsWith, explained, nowIs } = await setup();
		failsWith(new RunRefusal("not-now", "This run is still running."));
		nowIs(
			[
				...interrupted(),
				...eventsOf(RUN_ID).push("RunResumed", {
					nodeId: "a",
					stepId: null,
					prompt: null,
					by: "person",
				}).events,
			],
			true,
		);
		await resume(RUN_ID);
		expect(explained).toEqual([]);
		expect(ports.openWork.letGone).toEqual([]);
	});

	test("a resume that fails for a run that another Device walks now leaves the run alone", async () => {
		const elsewhere = new RunRefusal(
			"walked-elsewhere",
			"Another device runs this run. Try again on that device.",
		);
		const { ports, resume, failsWith, explained } = await setup({
			turns: {
				isActive: () => false,
				take: async () => {
					throw elsewhere;
				},
				hold: async () => {
					throw elsewhere;
				},
			},
		});
		failsWith(elsewhere);
		await resume(RUN_ID);
		expect(explained).toEqual([]);
		expect(ports.openWork.letGone).toEqual([]);
	});

	test("a resume that fails because Night Shift stops writes nothing on the run", async () => {
		let stopped = false;
		const { ports, resume, explained } = await setup({
			stopped: () => stopped,
			turns: {
				isActive: () => false,
				hold: async () => {
					throw new Error("no hold while Night Shift stops");
				},
				take: async () => {
					stopped = true;
					throw new Refusal(
						"unavailable",
						"Night Shift is restarting. Try again in a moment.",
					);
				},
			},
		});
		await resume(RUN_ID);
		expect(explained).toEqual([]);
		expect(ports.openWork.letGone).toEqual([]);
	});

	test("a stopped engine resumes nothing", async () => {
		const { ports, resume } = await setup({ stopped: () => true });
		await resume(RUN_ID);
		expect(ports.holds.started).toEqual([]);
		expect(ports.turns.taken).toEqual([]);
	});

	test("an engine that stops while the start hold waits resumes nothing", async () => {
		let stopped = false;
		const { ports, resume } = await setup({
			stopped: () => stopped,
			holds: {
				start<T>(_spaceId: string, work: () => Promise<T>) {
					stopped = true;
					return work();
				},
			},
		});
		await resume(RUN_ID);
		expect(ports.turns.taken).toEqual([]);
	});

	test("it waits for startup recovery first", async () => {
		let done = () => {};
		const recovering = new Promise<void>((resolve) => {
			done = resolve;
		});
		const { ports, resume } = await setup({ recovered: () => recovering });
		const resumed = resume(RUN_ID);
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(ports.holds.started).toEqual([]);
		done();
		await resumed;
		expect(ports.turns.taken).toHaveLength(1);
	});

	test("a run this Replica does not have is skipped, with no error", async () => {
		const { ports, resume } = await setup();
		await resume("run-gone");
		expect(ports.holds.started).toEqual([]);
		expect(failed).toEqual([]);
	});

	test("a failure is logged, never thrown", async () => {
		const { resume } = await setup({
			openRun: async () => {
				throw new Error("the database is locked");
			},
		});
		await resume(RUN_ID);
		expect(failed[0]?.[0]).toBe("[engine] could not resume run run-1");
	});
});
