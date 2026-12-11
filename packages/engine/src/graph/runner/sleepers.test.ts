import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import {
	fakeHarness,
	reportingScript,
	usageLimitScript,
} from "@nightshift/agents/testing";
import { foldRun } from "../../log";
import { getRunRow } from "../../log/run-row/run-row";
import { deriveSteps, parseCalledFlows, parseRunFlow } from "../../read";
import {
	agent,
	command,
	edge,
	flowOf,
	startRun,
	testRunner,
} from "../../testing/graph";
import { runEvents } from "../../testing/run-events";
import {
	createSandbox,
	type Sandbox,
	waitFor,
} from "../../testing/test-support";
import { closeOpenWork, openWork } from "./open-work";
import { openThread, type ThreadState } from "./thread";
import { createSleeps, planWake } from "./wake";

const at = { x: 0, y: 0 };
const T0 = 1_800_000_000_000;
const RESET: Record<string, number> = { a: T0 + 100_000, b: T0 + 200_000 };

let sandbox: Sandbox;
let quiet: ReturnType<typeof spyOn>;
beforeAll(async () => {
	sandbox = await createSandbox();
	quiet = spyOn(console, "error").mockImplementation(() => {});
});
afterAll(async () => {
	quiet.mockRestore();
	await sandbox.cleanup();
});

const a = agent("a", "Do a");
const nap = {
	id: "b",
	type: "wait" as const,
	position: at,
	until: { kind: "duration" as const, minutes: 200 },
};
const beside = (b: { id: string }, done: string) =>
	flowOf(
		[
			command("start", "true"),
			a,
			b as never,
			{ id: "joined", type: "join", position: at, wait: "all" },
		],
		[
			edge("1", "start", "pass", "a"),
			edge("2", "start", "pass", "b"),
			edge("3", "a", "pass", "joined"),
			edge("4", "b", done, "joined"),
		],
	);
const SHAPES = {
	"two Agents": beside(agent("b", "Do b"), "pass"),
	"an Agent and a Wait": beside(nap, "done"),
	"one Agent": flowOf([a]),
};

async function walk(name: keyof typeof SHAPES, crash: number) {
	let now = T0;
	const owners = new Map<string, string>();
	const harness = fakeHarness((input) => {
		const id = input.resumeSessionId
			? (owners.get(input.resumeSessionId) as string)
			: (input.prompt.split(" ")[1] as string);
		if (!input.resumeSessionId) {
			owners.set(`fake-session-${owners.size + 1}`, id);
		}
		const reset = RESET[id] as number;
		return now < reset
			? usageLimitScript(reset - 1000)
			: reportingScript("pass", "Done.");
	});
	const h = await startRun(sandbox, SHAPES[name], { harness, now: () => now });
	let writes = 0;
	let died = false;
	function daemon() {
		let dead = false;
		const point = () => {
			if (dead) throw new Error("the daemon died");
			if (writes++ !== crash) return;
			dead = true;
			died = true;
			throw new Error("the daemon died");
		};
		const { log } = h.deps.shared;
		return testRunner(h, {
			overdueSweepMs: 3_600_000,
			shared: {
				log: {
					...log,
					append: async (input, rows) => {
						point();
						return log.append(input, rows);
					},
				},
			},
			openThread: (row, deps) => {
				const thread = openThread(row, deps);
				const { saver } = thread;
				const put = saver.put.bind(saver);
				const putWrites = saver.putWrites.bind(saver);
				saver.put = async (...args) => {
					point();
					return put(...args);
				};
				saver.putWrites = async (...args) => {
					point();
					return putWrites(...args);
				};
				return thread;
			},
		});
	}
	let runner = daemon();
	const state = async () => foldRun(await h.events());
	const still = async () => {
		await waitFor(() => !runner.isActive(h.runId));
		if (!died) return;
		died = false;
		await runner.release();
		runner = daemon();
		const open = openWork(await state(), { kind: "interrupted" });
		await closeOpenWork(
			{
				log: h.log,
				bus: h.deps.shared.bus,
				flowOf: parseRunFlow,
				calledFlowsOf: parseCalledFlows,
			},
			h.runId,
			{ kind: "interrupted", reason: "Night Shift stopped." },
		);
		if (open.endsRun) {
			await runner.take(h.runId, { kind: "resume", by: "daemon" });
		} else runner.restore(h.runId, await state());
		await waitFor(() => !runner.isActive(h.runId));
	};
	await runner
		.take(h.runId, {
			kind: "start",
			prepare: async () => ({
				row: await getRunRow(sandbox.db, h.runId),
				inputs: {},
				stopAt: null,
			}),
		})
		.catch(() => {});
	await still();
	for (let i = 0; i < 10 && (await state()).status === "sleeping"; i++) {
		now += 50_000;
		await runner.take(h.runId, { kind: "wake", early: false }).catch(() => {});
		await still();
	}
	const run = await state();
	await runner.release();
	const steps = deriveSteps(run);
	return {
		status: run.status,
		passed: steps
			.filter((s) => s.outcome === "pass" || s.outcome === "done")
			.map((s) => s.nodeId)
			.filter((id) => id === "a" || id === "b")
			.sort(),
		open: steps.filter((s) => s.endedAt === null).length,
		writes,
	};
}

const WALKS = [
	["two Agents", 16, 62],
	["an Agent and a Wait", 11, 56],
	["one Agent", 4, 22],
] as const;
for (const [name, from, total] of WALKS) {
	const good = {
		status: "finished" as const,
		passed: (name === "one Agent" ? ["a"] : ["a", "b"]) as ("a" | "b")[],
		open: 0,
	};
	test(`${name}, no crash`, async () => {
		const { writes, ...end } = await walk(name, -1);
		expect(end).toEqual(good);
		expect(writes).toBe(total);
	});
	test(
		`${name}, the daemon dies before each write: the run finishes by itself`,
		async () => {
			const bad: object[] = [];
			for (let crash = from; crash < total - 1; crash++) {
				const { writes: _, ...end } = await walk(name, crash);
				if (!Bun.deepEquals(end, good)) bad.push({ crash, ...end });
			}
			expect(bad).toEqual([]);
		},
		{ timeout: 60_000 },
	);
}

test("a Gate beside a sleeper: the answer goes on at once while the sleeper sleeps on, and a second answer is refused", async () => {
	let now = T0;
	const harness = fakeHarness((input) =>
		input.resumeSessionId
			? reportingScript("pass", "Done.")
			: input.prompt === "Do a" && now < (RESET.a as number)
				? usageLimitScript((RESET.a as number) - 1000)
				: reportingScript("needs-input", "Which one?"),
	);
	const h = await startRun(
		sandbox,
		beside(agent("b", "Do b", { ask: "person" }), "pass"),
		{ harness, now: () => now },
	);
	let runner = testRunner(h, { overdueSweepMs: 3_600_000 });
	const state = async () => foldRun(await h.events());
	const still = () => waitFor(() => !runner.isActive(h.runId));
	try {
		await runner.take(h.runId, {
			kind: "start",
			prepare: async () => ({
				row: await getRunRow(sandbox.db, h.runId),
				inputs: {},
				stopAt: null,
			}),
		});
		const gate = await waitFor(async () => (await state()).gate ?? false);
		await still();
		const answer = () =>
			runner.take(h.runId, {
				kind: "answer",
				stepId: gate.stepId,
				choice: "answer",
				note: "The red one.",
			});
		await answer();
		await still();
		expect(
			harness.calls.filter((call) => call.prompt === "The red one."),
		).toHaveLength(1);
		expect((await state()).status).toBe("sleeping");
		await expect(answer()).rejects.toThrow(
			"This Gate has its answer. The run continues with it.",
		);
		await runner.release();
		runner = testRunner(h, { overdueSweepMs: 3_600_000 });
		const open = openWork(await state(), { kind: "interrupted" });
		expect(open).toMatchObject({ steps: [], endsRun: false });
		runner.restore(h.runId, await state());
		now = RESET.a as number;
		await runner.take(h.runId, { kind: "wake", early: false });
		await waitFor(async () => (await state()).status === "finished");
		expect(
			harness.calls.filter((call) => call.prompt === "The red one."),
		).toHaveLength(1);
	} finally {
		await runner.release();
	}
});

for (const [where, before] of [
	["before the checkpoint after the answer", "checkpoint"],
	["as the answered Agent goes on", "StepReopened"],
] as const)
	test(`the daemon dies ${where}, beside a sleeper: the next answer moves the run, and the Agent gets the first one`, async () => {
		let now = T0;
		const harness = fakeHarness((input) =>
			input.resumeSessionId
				? reportingScript("pass", "Done.")
				: input.prompt === "Do a" && now < (RESET.a as number)
					? usageLimitScript((RESET.a as number) - 1000)
					: reportingScript("needs-input", "Which one?"),
		);
		const h = await startRun(
			sandbox,
			beside(agent("b", "Do b", { ask: "person" }), "pass"),
			{ harness, now: () => now },
		);
		let died = false;
		let answered = false;
		let runner = testRunner(h, {
			overdueSweepMs: 3_600_000,
			openThread: (row, deps) => {
				const thread = openThread(row, deps);
				const { log } = thread.ctx;
				thread.ctx.log = {
					...log,
					append: async (input, rows) => {
						if (died || input.type === before) {
							died = true;
							throw new Error("the daemon died");
						}
						return log.append(input, rows);
					},
				};
				const put = thread.saver.put.bind(thread.saver);
				thread.saver.put = async (...args) => {
					if (died || (before === "checkpoint" && answered)) {
						died = true;
						throw new Error("the daemon died");
					}
					return put(...args);
				};
				return thread;
			},
		});
		const state = async () => foldRun(await h.events());
		const still = () => waitFor(() => !runner.isActive(h.runId));
		try {
			await runner.take(h.runId, {
				kind: "start",
				prepare: async () => ({
					row: await getRunRow(sandbox.db, h.runId),
					inputs: {},
					stopAt: null,
				}),
			});
			const gate = await waitFor(async () => (await state()).gate ?? false);
			await still();
			const answer = (note: string) =>
				runner.take(h.runId, {
					kind: "answer",
					stepId: gate.stepId,
					choice: "answer",
					note,
				});
			answered = true;
			await answer("The red one.").catch(() => {});
			await waitFor(() => died && !runner.isActive(h.runId));
			await runner.release();
			runner = testRunner(h, { overdueSweepMs: 3_600_000 });
			await closeOpenWork(
				{
					log: h.log,
					bus: h.deps.shared.bus,
					flowOf: parseRunFlow,
					calledFlowsOf: parseCalledFlows,
				},
				h.runId,
				{ kind: "interrupted", reason: "Night Shift stopped." },
			);
			runner.restore(h.runId, await state());
			expect((await state()).status).toBe("waiting");
			await answer("The blue one.").catch((error: Error) => {
				expect(error.message).toBe(
					"This Gate has its answer. The run continues with it.",
				);
			});
			await still();
			now = RESET.a as number;
			await runner.take(h.runId, { kind: "wake", early: false });
			await waitFor(async () => (await state()).status === "finished");
			const told = harness.calls.map((call) => call.prompt);
			expect(told.filter((p) => p === "The red one.")).toHaveLength(1);
			expect(told).not.toContain("The blue one.");
		} finally {
			await runner.release();
		}
	});

test("a second answer to an answered ask, while another branch waits at its Gate, is refused and never sent", async () => {
	const harness = fakeHarness((input) =>
		input.resumeSessionId
			? reportingScript("pass", "Done.")
			: reportingScript("needs-input", "Which one?"),
	);
	const asks = (id: string) => agent(id, `Do ${id}`, { ask: "person" });
	const h = await startRun(
		sandbox,
		flowOf(
			[
				command("start", "true"),
				asks("a"),
				asks("b"),
				{ id: "joined", type: "join", position: at, wait: "all" },
			],
			[
				edge("1", "start", "pass", "a"),
				edge("2", "start", "pass", "b"),
				edge("3", "a", "pass", "joined"),
				edge("4", "b", "pass", "joined"),
			],
		),
		{ harness },
	);
	const runner = testRunner(h, { overdueSweepMs: 3_600_000 });
	const state = async () => foldRun(await h.events());
	const still = () => waitFor(() => !runner.isActive(h.runId));
	const answer = async (nodeId: string, note: string) => {
		const gate = (await state()).gates.find((g) => g.nodeId === nodeId);
		return runner.take(h.runId, {
			kind: "answer",
			stepId: gate?.stepId ?? "",
			choice: "answer",
			note,
		});
	};
	try {
		await runner.take(h.runId, {
			kind: "start",
			prepare: async () => ({
				row: await getRunRow(sandbox.db, h.runId),
				inputs: {},
				stopAt: null,
			}),
		});
		await waitFor(async () => (await state()).gates.length === 2);
		await still();
		await answer("a", "For a.");
		await still();
		await expect(answer("a", "Again for a.")).rejects.toThrow(
			"This Gate does not wait anymore.",
		);
		await answer("b", "For b.");
		await waitFor(async () => (await state()).status === "finished");
		const told = harness.calls.map((call) => call.prompt);
		expect(told).toContain("For a.");
		expect(told).toContain("For b.");
		expect(told).not.toContain("Again for a.");
	} finally {
		await runner.release();
	}
});

test("recovery keeps every sleeper", () => {
	const open = openWork(both().state(), { kind: "interrupted" });
	expect(open.steps).toEqual([]);
	expect(open.endsRun).toBe(false);
});

test("recovery keeps every open Gate, and a sleeper beside one", () => {
	const log = runEvents()
		.runStarted()
		.stepStarted("a", "a")
		.waitStarted("a", { until: 400 })
		.stepStarted("g", "g")
		.gateOpened("g")
		.stepStarted("h", "h")
		.gateOpened("h");
	const open = openWork(log.state(), { kind: "interrupted" });
	expect(open.steps).toEqual([]);
	expect(open.endsRun).toBe(false);
});

for (const [saved, order] of [
	...[0, 1, 2].flatMap((n) => [
		[n, ["b", "a"]],
		[n, ["a", "b"]],
	]),
] as [number, string[]][])
	test(`two branches ask, the daemon dies after ${saved} writes past the second ask, and ${order[0]} is answered first: each answer reaches its own Agent`, async () => {
		const harness = fakeHarness((input) =>
			input.resumeSessionId
				? reportingScript("pass", "Done.")
				: reportingScript("needs-input", "Which one?"),
		);
		const asks = (id: string) => agent(id, `Do ${id}`, { ask: "person" });
		const h = await startRun(
			sandbox,
			flowOf(
				[
					command("start", "true"),
					asks("a"),
					asks("b"),
					{ id: "joined", type: "join", position: at, wait: "all" },
				],
				[
					edge("1", "start", "pass", "a"),
					edge("2", "start", "pass", "b"),
					edge("3", "a", "pass", "joined"),
					edge("4", "b", "pass", "joined"),
				],
			),
			{ harness },
		);
		let gates = 0;
		let writes = 0;
		let died = false;
		let runner = testRunner(h, {
			overdueSweepMs: 3_600_000,
			openThread: (row, deps) => {
				const thread = openThread(row, deps);
				const { log } = thread.ctx;
				thread.ctx.log = {
					...log,
					append: async (input, rows) => {
						if (died) throw new Error("the daemon died");
						if (input.type === "GateOpened") gates++;
						return log.append(input, rows);
					},
				};
				const putWrites = thread.saver.putWrites.bind(thread.saver);
				thread.saver.putWrites = async (...args) => {
					if (died || (gates === 2 && writes++ >= saved)) {
						died = true;
						throw new Error("the daemon died");
					}
					return putWrites(...args);
				};
				return thread;
			},
		});
		const state = async () => foldRun(await h.events());
		try {
			await runner.take(h.runId, {
				kind: "start",
				prepare: async () => ({
					row: await getRunRow(sandbox.db, h.runId),
					inputs: {},
					stopAt: null,
				}),
			});
			await waitFor(() => died && !runner.isActive(h.runId));
			await runner.release();
			runner = testRunner(h, { overdueSweepMs: 3_600_000 });
			await closeOpenWork(
				{
					log: h.log,
					bus: h.deps.shared.bus,
					flowOf: parseRunFlow,
					calledFlowsOf: parseCalledFlows,
				},
				h.runId,
				{ kind: "interrupted", reason: "Night Shift stopped." },
			);
			expect((await state()).gates.map((g) => g.nodeId).sort()).toEqual([
				"a",
				"b",
			]);
			for (const nodeId of order) {
				const gate = (await state()).gates.find((g) => g.nodeId === nodeId);
				await runner.take(h.runId, {
					kind: "answer",
					stepId: gate?.stepId ?? "",
					choice: "answer",
					note: `For ${nodeId}.`,
				});
				await waitFor(() => !runner.isActive(h.runId));
			}
			await waitFor(async () => (await state()).status === "finished");
			const owners = new Map<string, string>();
			for (const call of harness.calls) {
				if (!call.resumeSessionId) {
					owners.set(`fake-session-${owners.size + 1}`, call.prompt);
				}
			}
			const told = harness.calls
				.filter((call) => call.prompt.startsWith("For "))
				.map((call) => [owners.get(call.resumeSessionId ?? ""), call.prompt]);
			expect(told.sort()).toEqual([
				["Do a", "For a."],
				["Do b", "For b."],
			]);
		} finally {
			await runner.release();
		}
	});

test("two branches ask, the daemon dies as b's Gate opens, and b is answered first: b went on without it, and the person hears that its Gate does not wait anymore", async () => {
	const harness = fakeHarness((input) =>
		input.resumeSessionId
			? reportingScript("pass", "Done.")
			: reportingScript("needs-input", "Which one?"),
	);
	const asks = (id: string) => agent(id, `Do ${id}`, { ask: "person" });
	const h = await startRun(
		sandbox,
		flowOf(
			[
				command("start", "true"),
				asks("a"),
				asks("b"),
				{ id: "joined", type: "join", position: at, wait: "all" },
			],
			[
				edge("1", "start", "pass", "a"),
				edge("2", "start", "pass", "b"),
				edge("3", "a", "pass", "joined"),
				edge("4", "b", "pass", "joined"),
			],
		),
		{ harness },
	);
	let died = false;
	let runner = testRunner(h, {
		overdueSweepMs: 3_600_000,
		openThread: (row, deps) => {
			const thread = openThread(row, deps);
			const { log } = thread.ctx;
			thread.ctx.log = {
				...log,
				append: async (input, rows) => {
					if (died) throw new Error("the daemon died");
					const b = [...(await log.state(h.runId)).steps.values()].find(
						(step) => step.nodeId === "b",
					);
					const opensB = input.type === "GateOpened" && input.stepId === b?.id;
					if (opensB) {
						await waitFor(
							async () =>
								(await log.state(h.runId)).gates.some(
									(gate) => gate.nodeId === "a",
								),
							{ label: "the Gate of a" },
						);
					}
					const written = await log.append(input, rows);
					if (opensB) {
						died = true;
						throw new Error("the daemon died");
					}
					return written;
				},
			};
			return thread;
		},
	});
	const state = async () => foldRun(await h.events());
	const answer = async (nodeId: string, note: string) => {
		const gate = (await state()).gates.find((g) => g.nodeId === nodeId);
		return runner.take(h.runId, {
			kind: "answer",
			stepId: gate?.stepId ?? "",
			choice: "answer",
			note,
		});
	};
	try {
		await runner
			.take(h.runId, {
				kind: "start",
				prepare: async () => ({
					row: await getRunRow(sandbox.db, h.runId),
					inputs: {},
					stopAt: null,
				}),
			})
			.catch(() => {});
		await waitFor(() => died && !runner.isActive(h.runId));
		await runner.release();
		runner = testRunner(h, { overdueSweepMs: 3_600_000 });
		await closeOpenWork(
			{
				log: h.log,
				bus: h.deps.shared.bus,
				flowOf: parseRunFlow,
				calledFlowsOf: parseCalledFlows,
			},
			h.runId,
			{ kind: "interrupted", reason: "Night Shift stopped." },
		);
		expect((await state()).gates.map((g) => g.nodeId).sort()).toEqual([
			"a",
			"b",
		]);
		await expect(answer("b", "For b.")).rejects.toThrow(
			"This Gate does not wait anymore.",
		);
		await waitFor(() => !runner.isActive(h.runId));
		await answer("a", "For a.");
		await waitFor(async () => (await state()).status === "finished");
		const told = harness.calls.map((call) => call.prompt);
		expect(told).toContain("For a.");
		expect(told).not.toContain("For b.");
	} finally {
		await runner.release();
	}
});

const both = () =>
	runEvents()
		.runStarted()
		.stepStarted("a", "a")
		.waitStarted("a", { until: 400 })
		.stepStarted("b", "b")
		.waitStarted("b", { until: 800 });
const wait = (stepId: string) => ({
	kind: "wait" as const,
	stepId,
	nodeId: stepId,
	reason: "usage-limit" as const,
	until: null,
	message: "",
});
const sits = (...ids: string[]): ThreadState => ({
	kind: "interrupted",
	value: wait(ids[0] as string),
	interrupts: ids.map((id) => ({ id: `i-${id}`, value: wait(id) })),
});
const WOKEN = { kind: "wake", early: false };

test("a wake moves the step that wakes, and each interrupt whose step the log does not hold asleep", () => {
	const plan = (log: ReturnType<typeof both>, thread: ThreadState) =>
		planWake(log.state(), thread, { early: false }, 900);
	expect(plan(both(), sits("a", "b"))).toMatchObject({
		step: { id: "a" },
		entry: { kind: "resume", each: { "i-a": WOKEN } },
	});
	expect(plan(both().waitEnded("a"), sits("a", "b"))).toMatchObject({
		step: { id: "b" },
		entry: { each: { "i-a": WOKEN, "i-b": WOKEN } },
	});
	expect(plan(both(), sits("b"))).toMatchObject({
		step: { id: "a" },
		entry: { kind: "continue" },
	});
	expect(plan(both(), { kind: "pending", next: ["a", "b"] })).toMatchObject({
		entry: { kind: "continue" },
	});
});

test("a new daemon sets the timer of a sleep that comes before the deadline of a Gate beside it", async () => {
	const woken: string[] = [];
	const sleeps = createSleeps({
		now: () => 500,
		lookMs: 60_000,
		wake: (id) => woken.push(id),
	});
	sleeps.restore(
		"run-1",
		runEvents()
			.runStarted()
			.stepStarted("a", "a")
			.waitStarted("a", { until: 400 })
			.stepStarted("g", "g")
			.push(
				"GateOpened",
				{
					question: "Ship it?",
					choices: [{ name: "yes" }],
					deadline: { at: 900_000, choose: "yes" },
				},
				{ stepId: "g" },
			)
			.state(),
	);
	await waitFor(() => woken.length > 0, { timeoutMs: 500 });
	sleeps.dispose();
	expect(woken).toEqual(["run-1"]);
});

test("a new daemon sets the timer of the step that wakes first", async () => {
	const woken: string[] = [];
	const sleeps = createSleeps({
		now: () => 500,
		lookMs: 60_000,
		wake: (id) => woken.push(id),
	});
	sleeps.restore(
		"run-1",
		runEvents()
			.runStarted()
			.stepStarted("a", "a")
			.waitStarted("a", { until: 400 })
			.stepStarted("b", "b")
			.waitStarted("b", { until: 900_000 })
			.state(),
	);
	await waitFor(() => woken.length > 0, { timeoutMs: 500 });
	sleeps.dispose();
	expect(woken).toEqual(["run-1"]);
});

test("a resume that cannot wake the run says so, and the run stays as it was", async () => {
	const h = await startRun(sandbox, flowOf([agent("a", "Do a")]));
	await h.log.append({
		type: "StepStarted",
		runId: h.runId,
		stepId: "s1",
		payload: {
			nodeId: "a",
			nodeType: "agent",
			visit: 1,
			transcriptPath: "/t",
			deviceId: "d1",
			logPath: null,
			scope: null,
		},
	});
	await h.log.append({
		type: "WaitStarted",
		runId: h.runId,
		stepId: "s1",
		payload: {
			reason: "usage-limit",
			until: T0,
			message: "Waits.",
			since: 0,
		},
	});
	const before = (await h.events()).length;
	const runner = testRunner(h);
	await expect(
		runner.take(h.runId, { kind: "resume", by: "person" }),
	).rejects.toThrow(
		"Night Shift could not wake this run. Stop the run, then resume it.",
	);
	expect((await h.events()).length).toBe(before);
	await runner.release();
});
