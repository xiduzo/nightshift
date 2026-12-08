import { describe, expect, test } from "bun:test";
import { FLOW_VERSION, type FlowNodeType } from "@nightshift/flows";
import { foldRun, type RunEndReason } from "../../log";

import type {
	EngineEventType,
	EnginePayloads,
	LoggedEvent,
} from "../../log/events/events";
import type { Scope } from "../../log/events/step/step-payloads";
import {
	type ClosingEvent,
	type CutShort,
	closingEvents,
	openWork,
	type RunFlows,
} from "./open-work";

function log() {
	const events: LoggedEvent[] = [];
	const push = <T extends EngineEventType>(
		type: T,
		payload: EnginePayloads[T],
		ids: { stepId?: string; sessionId?: string } = {},
	) => {
		events.push({
			seq: events.length + 1,
			runId: "run",
			stepId: ids.stepId ?? null,
			sessionId: ids.sessionId ?? null,
			type,
			payload,
			at: 1_000 + events.length,
		} as LoggedEvent);
		return b;
	};
	const b = {
		events,
		started: () =>
			push("RunStarted", {
				projectId: "p",
				flowName: "f",
				title: "f",
				start: "a",
			} as EnginePayloads["RunStarted"]),
		step: (
			stepId: string,
			nodeId: string,
			nodeType: FlowNodeType | "gate",
			scope: Scope | null = null,
		) =>
			push(
				"StepStarted",
				{
					nodeId,
					nodeType: nodeType as FlowNodeType,
					visit: 1,
					transcriptPath: `/t/${stepId}`,
					deviceId: "d1",
					logPath: null,
					scope,
				},
				{ stepId },
			),
		session: (stepId: string, sessionId: string) =>
			push(
				"SessionStarted",
				{ prompt: "Go", resumeSessionId: null, harness: "claude-code" },
				{ stepId, sessionId },
			),
		item: (stepId: string, id: string, index: number) =>
			push(
				"ItemStarted",
				{
					item: { id, title: id, url: null, value: id },
					index,
					branch: null,
					baseBranch: null,
					inputs: {},
				},
				{ stepId },
			),
		itemEnded: (stepId: string, itemId: string, state: "done" | "failed") =>
			push("ItemEnded", { itemId, state, reason: null }, { stepId }),
		gate: (stepId: string) =>
			push(
				"GateOpened",
				{ question: "Ship it?", choices: [{ name: "yes" }, { name: "no" }] },
				{ stepId },
			),
		sleep: (stepId: string) =>
			push(
				"WaitStarted",
				{ reason: "duration", until: 9_000, message: "Waits.", since: 1_000 },
				{ stepId },
			),
		ended: (status: "finished" | "stopped") =>
			push("RunEnded", {
				status,
				reason: null,
				endReason: status === "finished" ? "finished" : "stopped_by_person",
			}),
	};
	return b;
}

const FLOWS: RunFlows = {
	flow: {
		version: FLOW_VERSION,
		start: "a",
		nodes: [
			{ id: "a", type: "agent", prompt: "work" },
			{ id: "d", type: "decision", by: "person", options: [] },
			{ id: "once", type: "call", flow: "inner" },
			{
				id: "loop",
				type: "call",
				flow: "inner",
				each: { source: { kind: "json", value: "[]" } },
			},
			{ id: "nap", type: "wait", until: { kind: "duration", minutes: 1 } },
		],
		edges: [],
	},
	called: {
		inner: {
			version: FLOW_VERSION,
			start: "w",
			nodes: [{ id: "w", type: "agent", prompt: "inner work" }],
			edges: [],
		},
	},
} as unknown as RunFlows;

const STOPPED: CutShort = { kind: "stopped" };
const INTERRUPTED: CutShort = {
	kind: "interrupted",
	reason: "Night Shift stopped while this run ran.",
};
const LOST = "Night Shift stopped while this ran.";
const LOST_SESSION = {
	outcome: "interrupted",
	error: LOST,
	errorKind: null,
} as const;

const sessionEnded = (
	stepId: string,
	sessionId: string,
	how: Pick<
		EnginePayloads["SessionEnded"],
		"outcome" | "error" | "errorKind"
	> = {
		outcome: "stopped",
		error: "The step was stopped.",
		errorKind: "aborted",
	},
): ClosingEvent => ({
	type: "SessionEnded",
	stepId,
	sessionId,
	payload: { ...how, usage: null, costUsd: null, resetAt: null },
});
const stepEnded = (
	stepId: string,
	outputs: Record<string, unknown>,
	outcome: "stopped" | "error" | "interrupted" = "stopped",
	error: string | null = null,
): ClosingEvent => ({
	type: "StepEnded",
	stepId,
	payload: { outcome, outputs: { ...outputs, outcome }, error },
});
const runEnded = (
	status: "stopped" | "failed" | "interrupted",
	reason: string | null = null,
	endReason: RunEndReason = status === "stopped"
		? "stopped_by_person"
		: "_OTHER",
	node?: string,
): ClosingEvent => ({
	type: "RunEnded",
	payload: { status, reason, endReason, ...(node ? { node } : {}) },
});

describe("closingEvents: a stop", () => {
	test("an Agent step with an open session: the session, then the step, then the run", () => {
		const { events } = log()
			.started()
			.step("s1", "a", "agent")
			.session("s1", "x");
		expect(closingEvents(foldRun(events), STOPPED, FLOWS)).toEqual([
			sessionEnded("s1", "x"),
			stepEnded("s1", { visit: 1 }),
			runEnded("stopped"),
		]);
	});

	test("an open session ends with its spend so far", () => {
		const { events } = log()
			.started()
			.step("s1", "a", "agent")
			.session("s1", "x");
		const spent = {
			usage: { inputTokens: 10, outputTokens: 2 },
			costUsd: 0.3,
			costSource: "estimated" as const,
		};
		const state = foldRun(events);
		const session = state.sessions.get("x");
		if (!session) throw new Error("no session");
		const running = {
			...state,
			sessions: new Map([["x", { ...session, spent }]]),
		};
		const [ended] = closingEvents(running, STOPPED, FLOWS);
		expect(ended?.type).toBe("SessionEnded");
		expect(ended?.payload).toEqual({
			outcome: "stopped",
			error: "The step was stopped.",
			errorKind: "aborted",
			...spent,
			resetAt: null,
		});
	});

	test("a step parked at a Gate and a sleeping step end too", () => {
		const gate = log().started().step("g", "d", "decision").gate("g");
		expect(closingEvents(foldRun(gate.events), STOPPED, FLOWS)).toEqual([
			stepEnded("g", { note: "", visit: 1 }),
			runEnded("stopped"),
		]);
		const nap = log().started().step("n", "nap", "wait").sleep("n");
		expect(closingEvents(foldRun(nap.events), STOPPED, FLOWS)).toEqual([
			stepEnded("n", { visit: 1 }),
			runEnded("stopped"),
		]);
	});

	test("a Call once ends after the step inside it, with an empty label", () => {
		const { events } = log()
			.started()
			.step("c", "once", "call")
			.step("w", "w", "agent", { parentStepId: "c", itemId: null });
		expect(closingEvents(foldRun(events), STOPPED, FLOWS)).toEqual([
			stepEnded("w", { visit: 1 }),
			stepEnded("c", { ended: "", visit: 1 }),
			runEnded("stopped"),
		]);
	});

	test("a Call with each counts its items: one done, one failed, one cut short", () => {
		const { events } = log()
			.started()
			.step("c", "loop", "call")
			.item("c", "i1", 1)
			.itemEnded("c", "i1", "done")
			.item("c", "i2", 2)
			.itemEnded("c", "i2", "failed")
			.item("c", "i3", 3)
			.step("w", "w", "agent", { parentStepId: "c", itemId: "i3" });
		const closing = closingEvents(foldRun(events), STOPPED, FLOWS);
		expect(
			closing.map((e) => (e.type === "RunEnded" ? e.type : e.stepId)),
		).toEqual(["w", "c", "RunEnded"]);
		expect(closing[1]).toMatchObject({
			payload: {
				outcome: "stopped",
				outputs: {
					outcome: "stopped",
					done_count: 1,
					failed_count: 1,
					results: [
						{ id: "i1", state: "done" },
						{ id: "i2", state: "failed" },
						{ id: "i3", state: "running" },
					],
				},
			},
		});
	});

	test("a Decision ends with an empty note", () => {
		const { events } = log().started().step("d1", "d", "decision");
		expect(closingEvents(foldRun(events), STOPPED, FLOWS)).toEqual([
			stepEnded("d1", { note: "", visit: 1 }),
			runEnded("stopped"),
		]);
	});

	test("a run that ended already: nothing to end", () => {
		const { events } = log()
			.started()
			.step("s1", "a", "agent")
			.ended("finished");
		expect(closingEvents(foldRun(events), STOPPED, FLOWS)).toEqual([
			stepEnded("s1", { visit: 1 }),
		]);
		expect(
			closingEvents(
				foldRun(log().started().ended("finished").events),
				STOPPED,
				FLOWS,
			),
		).toEqual([]);
	});
});

describe("closingEvents: a missed deadline", () => {
	test("the overdue step gets its timer's error; its caller and the run fail with the step's reason", () => {
		const { events } = log()
			.started()
			.step("c", "once", "call")
			.step("w", "w", "agent", { parentStepId: "c", itemId: null })
			.session("w", "x");
		const cut: CutShort = {
			kind: "overdue",
			stepId: "w",
			nodeId: "w",
			reason: "timeout",
			error: "The step ran past its time budget.",
		};
		const reason = 'Node "w" failed: The step ran past its time budget.';
		expect(closingEvents(foldRun(events), cut, FLOWS)).toEqual([
			sessionEnded("w", "x", {
				outcome: "failed",
				error: "The step was stopped.",
				errorKind: "aborted",
			}),
			stepEnded("w", { visit: 1 }, "error", cut.error),
			stepEnded("c", { ended: "", visit: 1 }, "error", reason),
			runEnded("failed", reason, "_OTHER", "w"),
		]);
	});

	test("a step with no activity for its idle limit: the stall guard's warning, and the run ends guard.idle", () => {
		const { events } = log()
			.started()
			.step("w", "w", "agent")
			.session("w", "x");
		const cut: CutShort = {
			kind: "overdue",
			stepId: "w",
			nodeId: "w",
			reason: "idle",
			error: "Nothing came for a while.",
		};
		const reason = 'Node "w" failed: Nothing came for a while.';
		expect(closingEvents(foldRun(events), cut, FLOWS)).toEqual([
			sessionEnded("w", "x", {
				outcome: "failed",
				error: "The step was stopped.",
				errorKind: "aborted",
			}),
			stepEnded("w", { visit: 1 }, "error", cut.error),
			{
				type: "RunWarned",
				stepId: "w",
				payload: { kind: "stalled", message: cut.error },
			},
			runEnded("failed", reason, "guard.idle", "w"),
		]);
	});
});

describe("closingEvents: a daemon that died", () => {
	test("an Agent step and its session end interrupted, and the run with the cut's reason", () => {
		const { events } = log()
			.started()
			.step("s1", "a", "agent")
			.session("s1", "x");
		expect(closingEvents(foldRun(events), INTERRUPTED, FLOWS)).toEqual([
			sessionEnded("s1", "x", LOST_SESSION),
			stepEnded("s1", { visit: 1 }, "interrupted", LOST),
			runEnded("interrupted", INTERRUPTED.reason),
		]);
	});

	test("a Call ends after the step inside it, with its kind's outputs", () => {
		const { events } = log()
			.started()
			.step("c", "once", "call")
			.step("w", "w", "agent", { parentStepId: "c", itemId: null });
		expect(closingEvents(foldRun(events), INTERRUPTED, FLOWS)).toEqual([
			stepEnded("w", { visit: 1 }, "interrupted", LOST),
			stepEnded("c", { ended: "", visit: 1 }, "interrupted", LOST),
			runEnded("interrupted", INTERRUPTED.reason),
		]);
	});

	test("an open Gate and a sleeping step stay open, and so does their run", () => {
		const gate = log().started().step("g", "d", "decision").gate("g");
		expect(closingEvents(foldRun(gate.events), INTERRUPTED, FLOWS)).toEqual([]);
		const nap = log()
			.started()
			.step("c", "once", "call")
			.step("n", "nap", "wait", { parentStepId: "c", itemId: null })
			.sleep("n");
		expect(closingEvents(foldRun(nap.events), INTERRUPTED, FLOWS)).toEqual([]);
	});

	test("a run that is not running gets only its stray steps ended", () => {
		const { events } = log()
			.started()
			.step("s1", "a", "agent")
			.ended("stopped");
		expect(closingEvents(foldRun(events), INTERRUPTED, FLOWS)).toEqual([
			stepEnded("s1", { visit: 1 }, "interrupted", LOST),
		]);
	});
});

describe("closingEvents: an old log or a broken snapshot", () => {
	test("a step of a kind this build does not know ends as a Call step, for every cut", () => {
		const { events } = log()
			.started()
			.step("g", "approve", "gate" as FlowNodeType);
		expect(closingEvents(foldRun(events), STOPPED, FLOWS)).toEqual([
			stepEnded("g", { ended: "", visit: 1 }),
			runEnded("stopped"),
		]);
		expect(closingEvents(foldRun(events), INTERRUPTED, FLOWS)).toEqual([
			stepEnded("g", { ended: "", visit: 1 }, "interrupted", LOST),
			runEnded("interrupted", INTERRUPTED.reason),
		]);
	});

	test("without the flows, a Call with each still counts its items from the log", () => {
		const { events } = log()
			.started()
			.step("c", "loop", "call")
			.item("c", "i1", 1)
			.itemEnded("c", "i1", "done");
		expect(closingEvents(foldRun(events), STOPPED, null)[0]).toMatchObject({
			stepId: "c",
			payload: { outputs: { outcome: "stopped", done_count: 1 } },
		});
		const once = log().started().step("c", "once", "call");
		expect(closingEvents(foldRun(once.events), STOPPED, null)[0]).toEqual(
			stepEnded("c", { ended: "", visit: 1 }),
		);
	});
});

describe("openWork: what a cut ends", () => {
	test("a stop ends a parked step; an interrupt leaves it open, and the run with it", () => {
		const { events } = log().started().step("g", "d", "decision").gate("g");
		expect(openWork(foldRun(events), { kind: "stopped" })).toMatchObject({
			steps: [{ id: "g" }],
			endsRun: true,
		});
		expect(openWork(foldRun(events), { kind: "interrupted" })).toEqual({
			sessions: [],
			steps: [],
			endsRun: false,
		});
	});

	test("steps come innermost first", () => {
		const { events } = log()
			.started()
			.step("c", "once", "call")
			.step("w", "w", "agent", { parentStepId: "c", itemId: null });
		expect(
			openWork(foldRun(events), { kind: "interrupted" }).steps.map((s) => s.id),
		).toEqual(["w", "c"]);
	});

	test("an interrupt ends a run only when it ran", () => {
		const running = log().started().step("s1", "a", "agent").session("s1", "x");
		expect(
			openWork(foldRun(running.events), { kind: "interrupted" }),
		).toMatchObject({
			sessions: [{ id: "x" }],
			steps: [{ id: "s1" }],
			endsRun: true,
		});
		const ended = log().started().ended("finished");
		expect(
			openWork(foldRun(ended.events), { kind: "interrupted" }).endsRun,
		).toBe(false);
		expect(openWork(foldRun(ended.events), { kind: "stopped" }).endsRun).toBe(
			false,
		);
	});
});
