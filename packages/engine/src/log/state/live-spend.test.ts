import { describe, expect, test } from "bun:test";
import { runEvents } from "../../testing/run-events";
import { sessionCost } from "./cost";
import { foldRun } from "./fold-run";
import { type LiveSpend, withLiveSpend } from "./live-spend";

const spend = (costUsd: number, at: number): LiveSpend => ({
	spaceId: "space",
	runId: "run",
	stepId: "s1",
	sessionId: "x1",
	walkerId: "walker",
	spent: { usage: { inputTokens: 10, outputTokens: 1 }, costUsd },
	at,
});

describe("the spend so far of a running session", () => {
	test("counts for the session, its step and the run, and moves the last activity", () => {
		const b = runEvents("run")
			.at(10)
			.runStarted()
			.stepStarted("s1", "worker")
			.sessionStarted("s1", "x1");
		const running = withLiveSpend(foldRun(b.events), [spend(0.2, 90)]);
		const session = running.sessions.get("x1");
		expect(session?.spent?.costUsd).toBe(0.2);
		expect(session?.lastAt).toBe(90);
		expect(running.steps.get("s1")?.cost.usd).toBe(0.2);
		expect(running.steps.get("s1")?.sessions[0]).toBe(session as never);
		expect(running.lastAt).toBe(90);
		expect(sessionCost(session as never).usd).toBe(0.2);
	});

	test("does not count for a session that ended: its end holds its spend", () => {
		const b = runEvents("run")
			.runStarted()
			.stepStarted("s1", "worker")
			.sessionStarted("s1", "x1")
			.sessionEnded("s1", "x1", "finished", 0.25);
		const state = foldRun(b.events);
		const running = withLiveSpend(state, [spend(0.2, 90)]);
		expect(running.sessions.get("x1")).toBe(state.sessions.get("x1"));
		expect(running.steps.get("s1")?.cost.usd).toBe(0.25);
	});

	test("leaves the state it was given as it was", () => {
		const b = runEvents("run")
			.runStarted()
			.stepStarted("s1", "worker")
			.sessionStarted("s1", "x1");
		const state = foldRun(b.events);
		withLiveSpend(state, [spend(0.2, 90)]);
		expect(state.sessions.get("x1")?.spent).toBeNull();
		expect(state.steps.get("s1")?.cost.usd).toBe(0);
	});
});
