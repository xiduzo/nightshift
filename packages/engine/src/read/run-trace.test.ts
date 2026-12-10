import { describe, expect, test } from "bun:test";
import { type EnginePayloads, foldRun } from "../log";
import { runEvents as log } from "../testing/run-events";
import { runTrace } from "./run-trace";
import { sumCost } from "./run-views";

const started: EnginePayloads["RunStarted"] = {
	projectId: "p1",
	flowName: "nightly",
	title: "nightly",
	start: "build",
	inputs: {},
};

const step = (
	nodeId: string,
	nodeType: EnginePayloads["StepStarted"]["nodeType"],
	extra: Partial<EnginePayloads["StepStarted"]> = {},
): EnginePayloads["StepStarted"] => ({
	nodeId,
	nodeType,
	visit: 1,
	transcriptPath: "t",
	logPath: null,
	deviceId: "mac",
	...extra,
});

const ended = (
	outcome: string,
	extra: Partial<EnginePayloads["StepEnded"]> = {},
): EnginePayloads["StepEnded"] => ({
	outcome,
	outputs: {},
	error: null,
	...extra,
});

describe("runTrace", () => {
	test("is null for a log with no run", () => {
		expect(runTrace(foldRun([]))).toBeNull();
	});

	test("says whether the run is a test run: monitoring sends only its spend", () => {
		const trace = (payload: EnginePayloads["RunStarted"]) =>
			runTrace(foldRun(log().push("RunStarted", payload).events));
		expect(trace(started)?.test).toBe(false);
		expect(
			trace({ ...started, test: { pinned: {}, skipped: { build: "pass" } } })
				?.test,
		).toBe(true);
	});

	test("gives each step its ends, sessions with harness, model, tokens and cost", () => {
		const { events } = log()
			.at(1000)
			.push("RunStarted", started)
			.at(1010)
			.push(
				"StepStarted",
				step("build", "agent", { rung: { by: "agent", last: true } }),
				{ stepId: "s1" },
			)
			.at(1020)
			.push(
				"SessionStarted",
				{ prompt: "p", resumeSessionId: null, harness: "claude-code" },
				{ stepId: "s1", sessionId: "x1" },
			)
			.at(1021)
			.push(
				"HarnessSessionAssigned",
				{ harnessSessionId: "h1", model: "claude-sonnet" },
				{ stepId: "s1", sessionId: "x1" },
			)
			.at(1100)
			.push(
				"SessionEnded",
				{
					outcome: "finished",
					error: null,
					errorKind: null,
					usage: { inputTokens: 900, outputTokens: 100, cacheReadTokens: 400 },
					costUsd: 0.25,
					costSource: "reported",
					resetAt: null,
				},
				{ stepId: "s1", sessionId: "x1" },
			)
			.at(1110)
			.push("StepEnded", ended("pass"), { stepId: "s1" })
			.at(1200)
			.push("RunEnded", {
				status: "finished",
				reason: null,
				endReason: "finished",
			});

		const trace = runTrace(foldRun(events));
		expect(trace).not.toBeNull();
		if (!trace) return;
		expect(trace).toMatchObject({
			runId: "run-1",
			projectId: "p1",
			flowName: "nightly",
			trigger: "manual",
			startedAt: 1000,
			ends: [
				{
					seq: 7,
					openedAt: 1000,
					at: 1200,
					status: "finished",
					first: true,
				},
			],
		});
		expect(trace.steps).toEqual([
			{
				id: "s1",
				nodeId: "build",
				nodeType: "agent",
				visit: 1,
				parentStepId: null,
				deviceId: "mac",
				rung: "first",
				startedAt: 1010,
				ends: [
					{
						seq: 6,
						openedAt: 1010,
						at: 1110,
						outcome: "pass",
						error: null,
						costUsd: null,
						costBasis: "billed",
						first: true,
						landing: {
							ladder: "work",
							rung: "first",
							tier: null,
							tries: 1,
							costUsd: 0.25,
						},
						sessions: [
							{
								id: "x1",
								harness: "claude-code",
								model: "claude-sonnet",
								startedAt: 1020,
								endedAt: 1100,
								costUsd: 0.25,
								costBasis: "billed",
								tokens: {
									input: 900,
									output: 100,
									cacheRead: 400,
									cacheWrite: 0,
								},
							},
						],
						gateWaits: [],
						sleeps: [],
						knowledge: { searches: 0, reads: 0, byFile: 0 },
					},
				],
			},
		]);
	});

	test("an end counts the knowledge its agents searched, read and read by file in its part", () => {
		const use = { projectId: "p", via: "step" as const };
		const trace = log()
			.runStarted()
			.stepStarted("s1", "build")
			.push(
				"KnowledgeSearched",
				{ ...use, query: "deploy", hits: [] },
				{ stepId: "s1" },
			)
			.push(
				"KnowledgeRead",
				{ ...use, path: "a.md", found: true },
				{ stepId: "s1" },
			)
			.push(
				"KnowledgeRead",
				{ ...use, path: "", found: false, way: "file" },
				{ stepId: "s1" },
			)
			.stepEnded("s1")
			.stepReopened("s1")
			.push(
				"KnowledgeSearched",
				{ ...use, query: "again", hits: [] },
				{ stepId: "s1" },
			)
			.stepEnded("s1")
			.trace();
		expect(trace?.steps[0]?.ends.map((end) => end.knowledge)).toEqual([
			{ searches: 1, reads: 1, byFile: 1 },
			{ searches: 1, reads: 0, byFile: 0 },
		]);
	});

	test("an end's parts cost what the Spend tab counts: a session cut short, a decider's estimate", () => {
		const b = log()
			.runStarted()
			.stepStarted("s1", "build")
			.sessionStarted("s1", "x1")
			.sessionEnded("s1", "x1", "interrupted", 0.4, {
				usage: { inputTokens: 10, outputTokens: 5 },
				costSource: "estimated",
			})
			.stepEnded("s1", "interrupted")
			.stepStarted("d1", "decide")
			.push(
				"StepEnded",
				{
					outcome: "yes",
					outputs: {},
					error: null,
					costUsd: 0.02,
					costSource: "estimated",
				},
				{ stepId: "d1" },
			)
			.ended("interrupted");
		const trace = runTrace(b.state());
		const [build, decide] = trace?.steps ?? [];
		expect(build?.ends[0]?.sessions).toMatchObject([
			{ id: "x1", costUsd: 0.4, costBasis: "estimated" },
		]);
		expect(decide?.ends[0]).toMatchObject({
			costUsd: 0.02,
			costBasis: "estimated",
		});
		const parts = (trace?.steps ?? []).flatMap((s) => s.ends);
		const exported = parts.reduce(
			(usd, end) =>
				usd +
				(end.costUsd ?? 0) +
				end.sessions.reduce((n, x) => n + (x.costUsd ?? 0), 0),
			0,
		);
		expect(exported).toBeCloseTo(sumCost(b.state()).usd);
	});

	test("lists each end of a reopened step and a resumed run, with where it opened", () => {
		const { events } = log()
			.at(1000)
			.push("RunStarted", started)
			.at(1010)
			.push("StepStarted", step("ask", "decision"), { stepId: "g" })
			.at(1011)
			.push("GateOpened", { question: "Ship?", choices: [] }, { stepId: "g" })
			.at(1100)
			.push("StepEnded", ended("stopped"), { stepId: "g" })
			.at(1101)
			.push("RunEnded", {
				status: "stopped",
				reason: "Stopped",
				endReason: "stopped_by_person",
			})
			.at(2000)
			.push("RunResumed", {
				nodeId: "ask",
				stepId: null,
				prompt: null,
				by: "person",
			})
			.at(2001)
			.push("StepReopened", { prompt: null }, { stepId: "g" })
			.at(2500)
			.push("StepEnded", ended("yes"), { stepId: "g" })
			.at(2600)
			.push("RunEnded", {
				status: "finished",
				reason: null,
				endReason: "finished",
			});

		const trace = runTrace(foldRun(events));
		expect(
			trace?.ends.map(({ openedAt, at, first }) => ({ openedAt, at, first })),
		).toEqual([
			{ openedAt: 1000, at: 1101, first: true },
			{ openedAt: 2000, at: 2600, first: false },
		]);
		const gate = trace?.steps[0];
		expect(
			gate?.ends.map(({ seq, openedAt, at, first, outcome }) => ({
				seq,
				openedAt,
				at,
				first,
				outcome,
			})),
		).toEqual([
			{ seq: 4, openedAt: 1010, at: 1100, first: true, outcome: "stopped" },
			{ seq: 8, openedAt: 2001, at: 2500, first: false, outcome: "yes" },
		]);
		expect(gate?.ends.map((end) => end.gateWaits)).toEqual([
			[{ from: 1011, to: 1100 }],
			[],
		]);
	});

	test("names what each sleep waited for, and the Call step a step ran in", () => {
		const { events } = log()
			.at(1000)
			.push("RunStarted", started)
			.at(1010)
			.push("StepStarted", step("each", "call"), { stepId: "c" })
			.at(1020)
			.push(
				"StepStarted",
				step("pause", "wait", { scope: { parentStepId: "c", itemId: null } }),
				{ stepId: "w" },
			)
			.at(1030)
			.push(
				"WaitStarted",
				{ reason: "duration", until: 1500, message: "m", since: 1030 },
				{ stepId: "w" },
			)
			.at(1500)
			.push("WaitEnded", { early: false }, { stepId: "w" })
			.at(1510)
			.push("StepEnded", ended("done"), { stepId: "w" });

		const trace = runTrace(foldRun(events));
		const wait = trace?.steps.find((s) => s.id === "w");
		expect(wait?.parentStepId).toBe("c");
		expect(wait?.ends[0]?.sleeps).toEqual([
			{ from: 1030, to: 1500, reason: "duration" },
		]);
		expect(trace?.ends).toEqual([]);
	});
});

describe("runTrace, where the work landed", () => {
	test("names each try's rung, and puts the landing on the latest end of the step it landed on, also in the trace of one step", () => {
		const { events } = log()
			.at(1000)
			.push("RunStarted", started)
			.push(
				"StepStarted",
				step("build", "agent", { rung: { by: "agent", tier: 0 } }),
				{ stepId: "s1" },
			)
			.push(
				"StepEnded",
				ended("fail", { outputs: { tier: "Sonnet", tries: 1 } }),
				{ stepId: "s1" },
			)
			.push(
				"StepStarted",
				step("build", "agent", { rung: { by: "agent", tier: 1, last: true } }),
				{ stepId: "s2" },
			)
			.push(
				"StepEnded",
				ended("stopped", { outputs: { tier: "Opus", tries: 2 } }),
				{ stepId: "s2" },
			)
			.push("StepReopened", { prompt: null }, { stepId: "s2" })
			.push(
				"StepEnded",
				ended("pass", {
					outputs: { tier: "Opus", tries: 2 },
					costUsd: 0.3,
					costSource: "reported",
				}),
				{ stepId: "s2" },
			)
			.push("StepStarted", step("check", "command"), { stepId: "s3" })
			.push("StepEnded", ended("pass"), { stepId: "s3" });

		const run = foldRun(events);
		const whole = runTrace(run);
		for (const id of ["s1", "s2", "s3"]) {
			expect(runTrace(run, id)).toEqual({
				...whole,
				steps: whole?.steps.filter((s) => s.id === id),
			} as typeof whole);
		}
		const steps = whole?.steps ?? [];
		expect(steps.map((s) => [s.id, s.rung])).toEqual([
			["s1", "first"],
			["s2", "later"],
			["s3", undefined],
		]);
		expect(steps.map((s) => s.ends.map((end) => end.landing ?? null))).toEqual([
			[null],
			[
				null,
				{
					ladder: "work",
					rung: "later",
					tier: "Opus",
					tries: 2,
					costUsd: 0.3,
				},
			],
			[null],
		]);
	});
});
