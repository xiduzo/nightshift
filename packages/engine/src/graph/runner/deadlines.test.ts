import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { foldRun, runFiles } from "../../log";

import type {
	EngineEventType,
	EnginePayloads,
	LoggedEvent,
} from "../../log/events/events";
import type { Scope, StepBudget } from "../../log/events/step/step-payloads";
import { findOverdue } from "./deadlines";

const MINUTE = 1_000;
const dir = await mkdtemp(join(tmpdir(), "deadlines-"));
afterAll(() => rm(dir, { recursive: true, force: true }));

function log() {
	const events: LoggedEvent[] = [];
	const push = <T extends EngineEventType>(
		at: number,
		type: T,
		payload: EnginePayloads[T],
		stepId: string | null = null,
		sessionId: string | null = null,
	) => {
		events.push({
			seq: events.length + 1,
			runId: "run-1",
			stepId,
			sessionId,
			type,
			payload,
			at,
		} as LoggedEvent);
		return builder;
	};
	const builder = {
		events,
		push,
		started: () =>
			push(0, "RunStarted", {
				projectId: "p",
				flowName: "f",
				title: "f",
				start: "worker",
				inputs: {},
			}),
		step: (
			at: number,
			stepId: string,
			budget: StepBudget,
			scope: Scope | null = null,
		) =>
			push(
				at,
				"StepStarted",
				{
					nodeId: stepId,
					nodeType: "agent",
					visit: 1,
					transcriptPath: join(dir, `${stepId}.ndjson`),
					deviceId: "d1",
					logPath: null,
					scope,
					...budget,
				},
				stepId,
			),
	};
	return builder;
}

const check = (events: LoggedEvent[], now: number, graceMs = 0) =>
	findOverdue(
		foldRun(events),
		{ now, graceMs, minuteMs: MINUTE },
		runFiles(dir, "run-1"),
	);

describe("findOverdue", () => {
	test("a step past its budget is overdue once the grace passed too", async () => {
		const { events } = log()
			.started()
			.step(100, "worker", { timeoutMs: 5 * MINUTE });
		expect(await check(events, 100 + 5 * MINUTE - 1)).toBeNull();
		expect(await check(events, 100 + 5 * MINUTE, MINUTE)).toBeNull();
		expect(await check(events, 100 + 6 * MINUTE, MINUTE)).toEqual({
			stepId: "worker",
			nodeId: "worker",
			reason: "timeout",
			error: "The step ran past its time budget of 5 min.",
		});
	});

	test("a step without a budget, or from a log before budgets, is never overdue", async () => {
		const { events } = log().started().step(100, "worker", {});
		expect(await check(events, 100 + 1000 * MINUTE)).toBeNull();
	});

	test("the idle clock counts from the step's last transcript entry", async () => {
		const { events } = log()
			.started()
			.step(100, "talker", { idleMs: 3 * MINUTE });
		expect((await check(events, 100 + 3 * MINUTE))?.reason).toBe("idle");
		await writeFile(
			join(dir, "talker.ndjson"),
			`${JSON.stringify({ seq: 1, stepId: "talker", sessionId: null, at: 100 + 2 * MINUTE, event: { type: "text", messageId: "m", delta: "hi" } })}\n`,
		);
		expect(await check(events, 100 + 3 * MINUTE)).toBeNull();
		expect(await check(events, 100 + 5 * MINUTE)).toEqual({
			stepId: "talker",
			nodeId: "talker",
			reason: "idle",
			error: "The agent showed no activity for 3 min, so the step stopped.",
		});
	});

	test("the end of a session and the start of the next one count as activity: a second turn is not overdue while it starts", async () => {
		const b = log()
			.started()
			.step(100, "twice", { idleMs: 3 * MINUTE });
		const session = (at: number, id: string, resumed: string | null) =>
			b.push(
				at,
				"SessionStarted",
				{ prompt: "Go on", resumeSessionId: resumed, harness: "claude-code" },
				"twice",
				id,
			);
		session(100, "s1", null);
		await writeFile(
			join(dir, "twice.ndjson"),
			`${JSON.stringify({ seq: 1, stepId: "twice", sessionId: "s1", at: 100 + MINUTE, event: { type: "text", messageId: "m", delta: "hi" } })}\n`,
		);
		const cut = 100 + 4 * MINUTE;
		b.push(
			cut + 6_000,
			"SessionEnded",
			{
				outcome: "failed",
				error: "ended",
				errorKind: "aborted",
				usage: null,
				costUsd: null,
				resetAt: null,
			},
			"twice",
			"s1",
		);
		expect(await check(b.events, cut + MINUTE + 1, MINUTE)).toBeNull();
		session(cut + 20_000, "s2", "h1");
		expect(await check(b.events, cut + 3 * MINUTE, MINUTE)).toBeNull();
		expect(
			(await check(b.events, cut + 20_000 + 4 * MINUTE, MINUTE))?.reason,
		).toBe("idle");
	});

	test("a long transcript is read from its end", async () => {
		const { events } = log()
			.started()
			.step(0, "long", { idleMs: 3 * MINUTE });
		const entry = (seq: number, at: number) =>
			`${JSON.stringify({ seq, stepId: "long", sessionId: null, at, event: { type: "text", messageId: "m", delta: "x".repeat(2_000) } })}\n`;
		const lines = Array.from({ length: 100 }, (_, i) => entry(i + 1, i));
		await writeFile(
			join(dir, "long.ndjson"),
			lines.join("") + entry(101, 10 * MINUTE),
		);
		expect(await check(events, 12 * MINUTE)).toBeNull();
		expect((await check(events, 13 * MINUTE))?.reason).toBe("idle");
	});

	test("a wait parks the clock, and its end starts it again", async () => {
		const b = log()
			.started()
			.step(100, "worker", { timeoutMs: 5 * MINUTE })
			.push(
				200,
				"WaitStarted",
				{
					reason: "usage-limit",
					until: 100 * MINUTE,
					message: "Usage limit",
					since: 200,
				},
				"worker",
			);
		expect(await check(b.events, 50 * MINUTE)).toBeNull();
		b.push(100 * MINUTE, "WaitEnded", { early: false }, "worker");
		expect(await check(b.events, 104 * MINUTE)).toBeNull();
		expect((await check(b.events, 105 * MINUTE))?.reason).toBe("timeout");
	});

	test("a Call step's clock moves with the work inside it", async () => {
		const scope = { parentStepId: "caller", itemId: null };
		const b = log()
			.started()
			.step(0, "caller", { timeoutMs: 5 * MINUTE })
			.step(4 * MINUTE, "inner", {}, scope);
		expect(await check(b.events, 8 * MINUTE)).toBeNull();
		expect((await check(b.events, 9 * MINUTE))?.stepId).toBe("caller");
	});

	test("nothing is overdue in a run that ended", async () => {
		const { events } = log()
			.started()
			.step(100, "worker", { timeoutMs: MINUTE })
			.push(200, "RunEnded", {
				status: "interrupted",
				reason: null,
				endReason: "_OTHER",
			});
		expect(await check(events, 100 * MINUTE)).toBeNull();
	});
});
