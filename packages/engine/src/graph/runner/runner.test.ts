import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { run, user } from "@nightshift/db/schema";
import type { Flow } from "@nightshift/flows";
import { FAILURE_MESSAGE, Refusal } from "@nightshift/refusal";
import { now as timeNow } from "@nightshift/time";
import { eq } from "drizzle-orm";
import type { RunRef } from "../../device";
import { foldRun } from "../../log";
import { getRunRow } from "../../log/run-row/run-row";
import { deriveSteps } from "../../read/run-views";
import { WALKED_ELSEWHERE } from "../../run-status";
import { defaultRunSettings } from "../../settings/settings";
import {
	agent,
	command,
	edge,
	flowOf,
	type Harness,
	placementOn,
	startRun,
	testRunner,
} from "../../testing/graph";
import {
	createSandbox,
	type Sandbox,
	scriptedHarness,
	testDevice,
	waitFor,
} from "../../testing/test-support";
import type { Runner } from "./runner";
import { openThread, type Thread } from "./thread";
import { ENGINE_FAILED, RELEASED } from "./turn";

let sandbox: Sandbox;
let runners: Runner[];
beforeEach(async () => {
	sandbox = await createSandbox();
	runners = [];
});
afterEach(async () => {
	for (const runner of runners) await runner.release();
	await sandbox.cleanup();
});

const worker = () =>
	flowOf(
		[agent("worker", "Build it"), command("check", "true")],
		[edge("e1", "worker", "pass", "check")],
	);

const gate = (id: string) => ({
	id,
	type: "decision" as const,
	position: { x: 0, y: 0 },
	prompt: "Ship it?",
	options: [{ name: "yes" }, { name: "no" }],
	by: "person" as const,
});

async function setup(
	flow: Flow,
	cap = 2,
	overrides: Parameters<typeof testRunner>[1] = {},
) {
	const scripted = scriptedHarness();
	const h = await startRun(sandbox, flow, { harness: scripted.harness });
	const runner = testRunner(h, {
		...overrides,
		shared: {
			settings: () => ({ ...defaultRunSettings(), maxConcurrentRuns: cap }),
			...overrides.shared,
		},
	});
	runners.push(runner);
	return { h, runner, sessions: scripted.sessions };
}

async function another(flow: Flow): Promise<string> {
	return (await startRun(sandbox, flow)).runId;
}

const start = (runner: Runner, runId: string, before?: Promise<void>) =>
	runner.take(runId, {
		kind: "start",
		prepare: async () => {
			await before;
			return {
				row: await getRunRow(sandbox.db, runId),
				inputs: {},
				stopAt: null,
			};
		},
	});

const statusOf = async (h: Harness, runId = h.runId) =>
	(await h.log.state(runId)).status;

function latch() {
	let open = () => {};
	const opened = new Promise<void>((resolve) => {
		open = resolve;
	});
	return { opened, open };
}

describe("take: one Turn at a time per run", () => {
	test("two starts at once with a cap of one: one is refused (I2)", async () => {
		const { h, runner } = await setup(worker(), 1);
		const other = await another(worker());
		const [a, b] = await Promise.allSettled([
			start(runner, h.runId),
			start(runner, other),
		]);
		expect(a).toEqual({ status: "fulfilled", value: { kind: "driving" } });
		expect(b.status).toBe("rejected");
		expect(String((b as PromiseRejectedResult).reason)).toContain(
			"The run cap is reached: 1 of 1",
		);
		expect((b as PromiseRejectedResult).reason).toMatchObject({
			kind: "conflict",
		});
		expect(runner.isActive(other)).toBe(false);
	});

	test("a stop during a start's Turn waits for it, then stops the new walk (I1, I3)", async () => {
		const { h, runner, sessions } = await setup(worker());
		const prepared = latch();
		const starting = start(runner, h.runId, prepared.opened);
		const stopping = runner.take(h.runId, { kind: "stop", by: "person" });
		await Bun.sleep(20);
		expect(runner.isActive(h.runId)).toBe(true);
		prepared.open();
		expect(await starting).toEqual({ kind: "driving" });
		expect(await stopping).toEqual({ kind: "halted" });
		expect(await statusOf(h)).toBe("stopped");
		expect(runner.isActive(h.runId)).toBe(false);
		const session = sessions[0];
		if (session) expect(session.input.signal.aborted).toBe(true);
	});

	test("a stop right after a person's resume stops the walk the resume began", async () => {
		const { h, runner, sessions } = await setup(worker());
		await start(runner, h.runId);
		await waitFor(() => sessions[0]);
		await runner.take(h.runId, { kind: "stop", by: "person" });
		const [resumed, stopped] = await Promise.all([
			runner.take(h.runId, { kind: "resume", by: "person" }),
			runner.take(h.runId, { kind: "stop", by: "person" }),
		]);
		expect(resumed).toEqual({ kind: "driving" });
		expect(stopped).toEqual({ kind: "halted" });
		expect(await statusOf(h)).toBe("stopped");
		expect(
			(await h.events())
				.filter((e) => e.type === "StopRequested")
				.map((e) => e.payload),
		).toEqual([{ by: "person" }, { by: "person" }]);
	});

	test("a take inside a Turn of the same run throws; one of another run goes (I11)", async () => {
		const { h, runner } = await setup(worker());
		const other = await another(worker());
		await expect(
			runner.hold(h.runId, () =>
				runner.take(h.runId, { kind: "stop", by: "person" }),
			),
		).rejects.toThrow("cannot wait for another Turn of the same run");
		await expect(
			runner.hold(h.runId, () =>
				runner.take(other, { kind: "stop", by: "person" }),
			),
		).resolves.toEqual({ kind: "halted" });
	});

	test("a Turn on a run another Device walks now is refused; the overdue check leaves it (I9)", async () => {
		const { h, runner } = await setup(worker());
		await sandbox.db
			.update(run)
			.set({ walkerId: "another-device" })
			.where(eq(run.id, h.runId));
		await expect(
			runner.take(h.runId, { kind: "stop", by: "person" }),
		).rejects.toThrow(WALKED_ELSEWHERE);
		await expect(runner.hold(h.runId, async () => {})).rejects.toThrow(
			WALKED_ELSEWHERE,
		);
		expect(await runner.take(h.runId, { kind: "overdue", graceMs: 0 })).toEqual(
			{ kind: "unchanged" },
		);
	});
});

describe("take: a stop", () => {
	test("ends a run the log says runs when no drive holds it: its drive could not log the end", async () => {
		const h = await startRun(sandbox, flowOf([command("check", "true")]));
		let failed = false;
		const runner = testRunner(h, {
			shared: {
				log: {
					...h.log,
					async append(event, writes) {
						if (event.type === "RunEnded" && !failed) {
							failed = true;
							throw new Error("The disk is full.");
						}
						return h.log.append(event, writes);
					},
				},
			},
		});
		runners.push(runner);
		await start(runner, h.runId);
		await waitFor(() => failed && !runner.isActive(h.runId), {
			label: "the drive to end without its RunEnded",
		});
		expect(await statusOf(h)).toBe("running");

		expect(await runner.take(h.runId, { kind: "stop", by: "person" })).toEqual({
			kind: "halted",
		});
		expect(await statusOf(h)).toBe("stopped");
		expect(await runner.take(h.runId, { kind: "stop", by: "person" })).toEqual({
			kind: "unchanged",
		});
	});
});

describe("take: the run cap", () => {
	test("an answer on a full cap is refused and the Gate stays open; with a slot, it returns once the Gate's step ended", async () => {
		const { h, runner, sessions } = await setup(flowOf([gate("approve")]), 1);
		await start(runner, h.runId);
		await waitFor(async () => (await statusOf(h)) === "waiting");
		const busy = await another(worker());
		await start(runner, busy);
		await waitFor(() => sessions[0]);
		const stepId = foldRun(await h.events()).gate?.stepId as string;
		const answer = {
			kind: "answer" as const,
			stepId,
			choice: "yes",
			note: "",
		};

		await expect(runner.take(h.runId, answer)).rejects.toThrow("run cap");
		expect(foldRun(await h.events()).gate?.stepId).toBe(stepId);

		await runner.take(busy, { kind: "stop", by: "person" });
		expect(await runner.take(h.runId, answer)).toEqual({ kind: "driving" });
		const gateStep = deriveSteps(foldRun(await h.events())).find(
			(s) => s.id === stepId,
		);
		expect(gateStep?.endedAt).not.toBeNull();
		expect(foldRun(await h.events()).gate).toBeNull();
	});

	test("Turns queued on a full cap retry in order, each once, when a slot frees (I10)", async () => {
		const { h, runner, sessions } = await setup(worker(), 1);
		const first = await another(worker());
		const second = await another(worker());
		for (const [index, runId] of [first, second].entries()) {
			await start(runner, runId);
			await waitFor(() => sessions.length > index);
			await runner.take(runId, { kind: "stop", by: "person" });
		}
		await start(runner, h.runId);
		const retried: string[] = [];
		for (const runId of [first, second, first]) {
			expect(
				await runner.take(
					runId,
					{ kind: "resume", by: "daemon" },
					{ whenFull: "queue", retry: () => retried.push(runId) },
				),
			).toEqual({ kind: "queued" });
		}
		await runner.take(h.runId, { kind: "stop", by: "person" });
		expect(retried).toEqual([first, second]);
	});

	test("a daemon resume queued without its own retry goes on by itself when a slot frees", async () => {
		const { h, runner, sessions } = await setup(worker(), 1);
		const queued = await another(worker());
		await start(runner, queued);
		await waitFor(() => sessions[0]);
		await runner.take(queued, { kind: "stop", by: "person" });
		await start(runner, h.runId);
		await waitFor(() => sessions[1]);
		expect(
			await runner.take(
				queued,
				{ kind: "resume", by: "daemon" },
				{ whenFull: "queue" },
			),
		).toEqual({ kind: "queued" });
		await runner.take(h.runId, { kind: "stop", by: "person" });
		const resumed = async () =>
			(await h.log.events(queued)).filter((e) => e.type === "RunResumed");
		await waitFor(async () => (await resumed()).length > 0);
		expect(await resumed()).toHaveLength(1);
		expect(runner.isActive(queued)).toBe(true);
	});
});

describe("take: a drive's time and a thread that cannot move", () => {
	test("overdue: within its budget the step goes on; past budget plus grace it ends as its timer would", async () => {
		let now = timeNow();
		const { h, runner, sessions } = await setup(
			flowOf([
				agent("worker", "Build it", { timeoutMinutes: 60, idleMinutes: 600 }),
			]),
			2,
			{ shared: { now: () => now } },
		);
		await start(runner, h.runId);
		await waitFor(() => sessions[0]);
		const minute = h.deps.shared.minuteMs;
		now += 61 * minute;
		expect(
			await runner.take(h.runId, { kind: "overdue", graceMs: minute }),
		).toEqual({ kind: "unchanged" });
		now += minute;
		expect(
			await runner.take(h.runId, { kind: "overdue", graceMs: minute }),
		).toEqual({ kind: "halted" });
		expect(sessions[0]?.input.signal.aborted).toBe(true);
		expect(await statusOf(h)).toBe("failed");
		expect(runner.isActive(h.runId)).toBe(false);
	});

	test("the sweep: a run whose Turn is slow holds back only its own check, not another run's", async () => {
		let now = timeNow();
		const { h, runner, sessions } = await setup(worker(), 2, {
			shared: { now: () => now },
			overdueSweepMs: 10,
		});
		await start(runner, h.runId);
		await waitFor(() => sessions[0]);
		const slow = latch();
		let held = false;
		const holding = runner.hold(h.runId, async () => {
			held = true;
			await slow.opened;
		});
		await waitFor(() => held);
		const late = await another(
			flowOf([agent("worker", "Build it", { timeoutMinutes: 60 })]),
		);
		await start(runner, late);
		await waitFor(() => sessions[1]);
		now += 62 * h.deps.shared.minuteMs;

		await waitFor(async () => (await statusOf(h, late)) === "failed", {
			label: "the sweep to end the late run",
		});
		expect(sessions[1]?.input.signal.aborted).toBe(true);
		expect(await statusOf(h)).toBe("running");
		slow.open();
		await holding;
	});

	test("a rerun whose thread cannot move ends the run failed, so the log does not say it runs", async () => {
		const { h, runner, sessions } = await setup(worker(), 2, {
			openThread: (row, deps) => ({
				...openThread(row, deps),
				clearTasks: async () => {
					throw new Error("the checkpoint is gone");
				},
			}),
		});
		await start(runner, h.runId);
		await waitFor(() => sessions[0]);
		await runner.take(h.runId, { kind: "stop", by: "person" });
		const logged = spyOn(console, "error").mockImplementation(() => {});
		await expect(
			runner.take(h.runId, { kind: "rerun", by: "person", nodeId: "worker" }),
		).rejects.toThrow("the checkpoint is gone");
		const details = String(logged.mock.calls[0]?.[1]);
		logged.mockRestore();
		expect(details).toContain("the checkpoint is gone");
		const events = await h.events();
		expect(events.at(-2)).toMatchObject({
			type: "RunResumed",
			payload: { action: "rerun" },
		});
		expect(events.at(-1)).toMatchObject({
			type: "RunEnded",
			payload: {
				status: "failed",
				reason: `The run could not start again. ${FAILURE_MESSAGE}`,
			},
		});
		expect(runner.isActive(h.runId)).toBe(false);
	});

	test("a walk that breaks on a failure ends the run failed in plain words, and logs the details", async () => {
		const broken = new TypeError(
			"Cannot read properties of undefined (reading 'checkpoint_ns')",
		);
		const { h, runner } = await setup(worker(), 2, {
			openThread: (row, deps) => ({
				...openThread(row, deps),
				drive: async () => {
					throw broken;
				},
			}),
		});
		const logged = spyOn(console, "error").mockImplementation(() => {});
		try {
			await start(runner, h.runId);
			await waitFor(async () => (await statusOf(h)) === "failed", {
				label: "the failed run",
			});
			expect((await h.events()).at(-1)).toMatchObject({
				type: "RunEnded",
				payload: { status: "failed", reason: ENGINE_FAILED },
			});
			expect(logged).toHaveBeenCalledWith(
				`[engine] the walk of run ${h.runId} failed`,
				broken,
			);
		} finally {
			logged.mockRestore();
		}
	});
});

describe("a start's first part: the run's copy of the project", () => {
	async function copyLater(copy: (run: RunRef) => Promise<void>) {
		const scripted = scriptedHarness();
		const h = await startRun(sandbox, worker(), {
			harness: scripted.harness,
			branch: "",
		});
		const made: RunRef[] = [];
		const runner = testRunner(h, {
			shared: {
				placement: placementOn(() => ({
					...testDevice(h.local),
					worktree: async (asked) => {
						made.push(asked);
						await copy(asked);
						return {
							worktreePath: sandbox.repoPath,
							branch: `nightshift/${asked.id}`,
							baseRef: "main",
						};
					},
				})),
			},
		});
		runners.push(runner);
		return { h, runner, made, sessions: scripted.sessions };
	}

	const typesOf = async (h: Harness) =>
		(await h.events()).map((event) => event.type);

	test("is made before the first step, in the name of the Person who starts the run", async () => {
		await sandbox.db.insert(user).values([
			{ id: "carol", name: "Carol", email: "carol@example.com", role: "user" },
			{ id: "kim", name: "Kim", email: "kim@nightshift.invalid", role: "user" },
		]);
		for (const [person, author] of [
			["carol", { name: "Carol", email: "carol@example.com" }],
			["kim", undefined],
		] as const) {
			const { h, runner, made, sessions } = await copyLater(async () => {});
			await sandbox.db
				.update(run)
				.set({ startedBy: person })
				.where(eq(run.id, h.runId));
			await start(runner, h.runId);
			await waitFor(() => sessions[0]);
			expect(made).toEqual([
				{
					id: h.runId,
					projectId: "project-1",
					baseRef: "main",
					...(author ? { author } : {}),
				},
			]);
			const types = await typesOf(h);
			expect(types.indexOf("WorktreeCreated")).toBeGreaterThan(0);
			expect(types.indexOf("WorktreeCreated")).toBeLessThan(
				types.indexOf("StepStarted"),
			);
		}
	});

	test("that cannot be made ends the run failed before any step, in plain words", async () => {
		const { h, runner, sessions } = await copyLater(async () => {
			throw new Refusal("conflict", "The project has no commits yet.");
		});
		expect(await start(runner, h.runId)).toEqual({ kind: "driving" });
		await waitFor(async () => (await statusOf(h)) === "failed");
		await waitFor(() => !runner.isActive(h.runId));
		expect(await typesOf(h)).toEqual(["RunStarted", "RunEnded"]);
		expect((await h.events()).at(-1)?.payload).toMatchObject({
			status: "failed",
			reason:
				"test could not make the run's copy of the project. The project has no commits yet.",
		});
		expect(sessions).toEqual([]);
	});

	test("a stop while the copy is made waits for it, then stops the run before its first step", async () => {
		const copying = latch();
		const asked = latch();
		const { h, runner, sessions } = await copyLater(async () => {
			asked.open();
			await copying.opened;
		});
		expect(await start(runner, h.runId)).toEqual({ kind: "driving" });
		await asked.opened;
		const stopping = runner.take(h.runId, { kind: "stop", by: "person" });
		await Bun.sleep(20);
		expect(await statusOf(h)).toBe("running");
		copying.open();
		expect(await stopping).toEqual({ kind: "halted" });
		expect(await statusOf(h)).toBe("stopped");
		const types = await typesOf(h);
		expect(types).toContain("WorktreeCreated");
		expect(types).not.toContain("StepStarted");
		expect(sessions).toEqual([]);
	});
});

describe("a halted run leaves no thread with the runner", () => {
	function opened() {
		const threads: Thread[] = [];
		return {
			threads,
			openThread: (...args: Parameters<typeof openThread>) => {
				const thread = openThread(...args);
				threads.push(thread);
				return thread;
			},
		};
	}

	test("stopped during a step: a resume opens a new thread and the run finishes", async () => {
		const { threads, openThread } = opened();
		const { h, runner, sessions } = await setup(worker(), 2, { openThread });
		await start(runner, h.runId);
		await waitFor(() => sessions[0]);
		await runner.take(h.runId, { kind: "stop", by: "person" });
		expect(await statusOf(h)).toBe("stopped");
		const before = threads.length;

		await runner.take(h.runId, { kind: "resume", by: "person" });
		expect(threads).toHaveLength(before + 1);
		const resumed = await waitFor(() => sessions[1]);
		resumed.emit({ type: "report", outcome: "pass", summary: "Done." });
		resumed.finish();
		await waitFor(async () => (await statusOf(h)) === "finished");
		expect(
			deriveSteps(foldRun(await h.events())).map((s) => [s.nodeId, s.outcome]),
		).toEqual([
			["worker", "pass"],
			["check", "pass"],
		]);
	});

	test("stopped while it waits at a Gate: a resume opens a new thread and asks again", async () => {
		const { threads, openThread } = opened();
		const { h, runner } = await setup(
			flowOf(
				[gate("approve"), command("check", "true")],
				[edge("e1", "approve", "yes", "check")],
			),
			2,
			{ openThread },
		);
		await start(runner, h.runId);
		await waitFor(async () => (await statusOf(h)) === "waiting");
		await waitFor(() => !runner.isActive(h.runId));
		await runner.take(h.runId, { kind: "stop", by: "person" });
		expect(await statusOf(h)).toBe("stopped");
		const before = threads.length;

		await runner.take(h.runId, { kind: "resume", by: "person" });
		expect(threads).toHaveLength(before + 1);
		await waitFor(async () => (await statusOf(h)) === "waiting");
		await runner.take(h.runId, {
			kind: "answer",
			stepId: foldRun(await h.events()).gate?.stepId as string,
			choice: "yes",
			note: "",
		});
		await waitFor(async () => (await statusOf(h)) === "finished");
		expect(
			deriveSteps(foldRun(await h.events())).map((s) => [s.nodeId, s.outcome]),
		).toEqual([
			["approve", "stopped"],
			["approve", "yes"],
			["check", "pass"],
		]);
	});

	test("halted as overdue: a rerun of the step opens a new thread and the run finishes", async () => {
		let now = timeNow();
		const { threads, openThread } = opened();
		const { h, runner, sessions } = await setup(
			flowOf([
				agent("worker", "Build it", { timeoutMinutes: 60, idleMinutes: 600 }),
			]),
			2,
			{ openThread, shared: { now: () => now } },
		);
		await start(runner, h.runId);
		await waitFor(() => sessions[0]);
		now += 62 * h.deps.shared.minuteMs;
		expect(
			await runner.take(h.runId, {
				kind: "overdue",
				graceMs: h.deps.shared.minuteMs,
			}),
		).toEqual({ kind: "halted" });
		expect(await statusOf(h)).toBe("failed");
		const before = threads.length;

		await runner.take(h.runId, {
			kind: "rerun",
			by: "person",
			nodeId: "worker",
		});
		expect(threads).toHaveLength(before + 1);
		const again = await waitFor(() => sessions[1]);
		again.emit({ type: "report", outcome: "pass", summary: "Done." });
		again.finish();
		await waitFor(async () => (await statusOf(h)) === "finished");
	});
});

describe("a run keeps only the checkpoints a re-entry reads", () => {
	async function checkpoints(runId: string): Promise<Record<string, number>> {
		const result = await sandbox.db.$client.execute({
			sql: "SELECT checkpoint_ns AS ns, count(*) AS n FROM lg_checkpoint WHERE thread_id = ? GROUP BY checkpoint_ns",
			args: [runId],
		});
		return Object.fromEntries(
			result.rows.map((row) => [String(row.ns), Number(row.n)]),
		);
	}

	test("a failed run keeps its latest checkpoint, and a resume goes on from it", async () => {
		const { h, runner, sessions } = await setup(worker());
		await start(runner, h.runId);
		(await waitFor(() => sessions[0])).fail("The harness broke.");
		await waitFor(async () => (await statusOf(h)) === "failed");
		await waitFor(() => !runner.isActive(h.runId));
		expect(await checkpoints(h.runId)).toEqual({ "": 1 });

		await runner.take(h.runId, { kind: "resume", by: "person" });
		const resumed = await waitFor(() => sessions[1]);
		expect(resumed.input.resumeSessionId).toBe("harness-0");
		resumed.emit({ type: "report", outcome: "pass", summary: "Done." });
		resumed.finish();
		await waitFor(async () => (await statusOf(h)) === "finished");
		expect(
			deriveSteps(foldRun(await h.events())).map((s) => [s.nodeId, s.outcome]),
		).toEqual([
			["worker", "pass"],
			["check", "pass"],
		]);
	});

	test("a run stopped at a Gate inside a Call keeps the body's namespace: a resume asks again inside it, and runs nothing twice", async () => {
		const review = flowOf(
			[
				{
					id: "first",
					type: "decision",
					position: { x: 0, y: 0 },
					prompt: "",
					options: [{ name: "go", when: "true" }],
					by: "rule",
				},
				gate("approve"),
			],
			[edge("r1", "first", "go", "approve")],
		);
		const call = {
			id: "call",
			type: "call" as const,
			position: { x: 0, y: 0 },
			flow: "review",
			inputs: {},
		};
		const h = await startRun(sandbox, flowOf([call]), {
			flows: { review },
		});
		const runner = testRunner(h);
		runners.push(runner);
		await start(runner, h.runId);
		await waitFor(async () => (await statusOf(h)) === "waiting");
		const parked = await waitFor(async () => {
			const now = await checkpoints(h.runId);
			return Object.values(now).every((n) => n === 1) ? now : null;
		});
		expect(Object.keys(parked)).toHaveLength(2);

		await runner.take(h.runId, { kind: "stop", by: "person" });
		const kept = await checkpoints(h.runId);
		expect(kept[""]).toBe(1);
		const bodies = Object.keys(kept).filter((ns) => ns !== "");
		expect(bodies).toHaveLength(1);
		expect(bodies[0]).toStartWith("call:");

		await runner.take(h.runId, { kind: "resume", by: "person" });
		await waitFor(async () => (await statusOf(h)) === "waiting");
		const gateStep = foldRun(await h.events()).gate?.stepId as string;
		await runner.take(h.runId, {
			kind: "answer",
			stepId: gateStep,
			choice: "yes",
			note: "",
		});
		await waitFor(async () => (await statusOf(h)) === "finished");
		const steps = deriveSteps(foldRun(await h.events()));
		expect(steps.filter((s) => s.nodeId === "first")).toHaveLength(1);
		expect(steps.map((s) => [s.nodeId, s.visit, s.outcome])).toEqual([
			["call", 1, "pass"],
			["first", 1, "go"],
			["approve", 1, "stopped"],
			["approve", 2, "yes"],
		]);
		expect(await checkpoints(h.runId)).toEqual({ "": 1 });
	});
});

describe("release: the handover to a new engine (I7)", () => {
	test("new Turns and queued ones are refused, the Turn in flight finishes, and the drive writes nothing more", async () => {
		const hung = scriptedHarness({ hang: true });
		const h = await startRun(sandbox, worker(), { harness: hung.harness });
		const runner = testRunner(h);
		await start(runner, h.runId);
		const session = await waitFor(() => hung.sessions[0]);
		const inFlight = latch();
		let held = false;
		const holding = runner.hold(h.runId, async () => {
			held = true;
			await inFlight.opened;
			return "done";
		});
		await waitFor(() => held);
		const queued = runner.take(h.runId, { kind: "stop", by: "person" });

		const releasing = runner.release();
		await expect(
			runner.take(h.runId, { kind: "stop", by: "person" }),
		).rejects.toThrow(RELEASED);
		await expect(runner.hold(h.runId, async () => {})).rejects.toThrow(
			RELEASED,
		);
		inFlight.open();
		expect(await holding).toBe("done");
		await expect(queued).rejects.toThrow(RELEASED);
		await releasing;
		expect(session.input.signal.aborted).toBe(true);
		expect(runner.isActive(h.runId)).toBe(false);

		const before = (await h.events()).length;
		session.emit({ type: "report", outcome: "pass", summary: "Too late." });
		session.finish();
		await Bun.sleep(50);
		expect((await h.events()).length).toBe(before);
		expect(await statusOf(h)).toBe("running");
	});
});
