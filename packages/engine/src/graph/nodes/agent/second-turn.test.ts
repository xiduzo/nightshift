import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { claudeCodeHarness } from "@nightshift/agents";
import {
	fakeBin,
	fakeHarness,
	reportingScript,
} from "@nightshift/agents/testing";
import type { AgentSessionInput } from "@nightshift/agents/types";
import type { AgentNode, Policy } from "@nightshift/flows";
import { foldRun } from "../../../log";
import { deriveSteps } from "../../../read/run-views";
import {
	agent as agentNode,
	drive,
	flowOf,
	MINUTE,
	payloads,
	startRun,
	walk,
} from "../../../testing/graph";
import { sandboxPerTest } from "../../../testing/sandbox-per-test";
import { connectionsOf } from "../../../testing/test-support";
import { SECOND_TURN } from "./second-turn";

type Script = Exclude<
	NonNullable<Parameters<typeof fakeHarness>[0]>,
	(...args: never[]) => unknown
>;
type FakeStep = NonNullable<Script["steps"]>[number];

const agent = (id: string, extra: Partial<AgentNode> = {}) =>
	agentNode(id, `Work on ${id}`, extra);

const withPolicy = (nodes: AgentNode[], policy: Policy) => ({
	...flowOf({ start: nodes[0]?.id ?? "", nodes, edges: [] }),
	policy,
});

const call = (name: string, input: unknown): FakeStep => ({
	type: "tool",
	name,
	input,
	result: "ok",
});

const usd = (costUsd: number) => ({
	type: "finished" as const,
	usage: { inputTokens: 10, outputTokens: 5, costUsd },
});

const silent: Script = {
	steps: [
		{ type: "text", text: "Thinking." },
		{ type: "wait", ms: 30_000 },
	],
};

const loops: Script = {
	steps: [
		call("Bash", { command: "bun test" }),
		call("Bash", { command: "bun test" }),
		call("Bash", { command: "bun test" }),
		{ type: "wait", ms: 30_000 },
	],
};

const noReport: Script = {
	steps: [{ type: "text", text: "The work is done." }],
	outcome: usd(0.25),
};

const inTurn = (...scripts: Script[]) =>
	fakeHarness(
		(_input: AgentSessionInput, turn: number) =>
			scripts[turn] ?? reportingScript("pass"),
	);

const ownPrompt = (harness: ReturnType<typeof fakeHarness>) =>
	harness.calls[0]?.prompt ?? "";

const turnsOf = (harness: ReturnType<typeof fakeHarness>) =>
	harness.calls.map((c) => [c.prompt, c.resumeSessionId ?? null]);

const outcomes = [{ name: "pass" }, { name: "fail" }];

const IDLE = "The agent showed no activity for 1 min, so the step stopped.";
const LOOPING =
	"The agent called Bash 3 times in a row with the same input, so the step stopped.";

const sandbox = sandboxPerTest();

describe("a report that Night Shift cannot use", () => {
	test("no report, then a good one: the step ends with its outcome, and the transcript has both turns", async () => {
		const harness = inTurn(noReport, reportingScript("pass", "All done."));
		const { h, state } = await walk(
			sandbox,
			flowOf([agent("worker", { outcomes })]),
			{ harness },
		);
		expect(state.ended?.status).toBe("finished");
		const asked = SECOND_TURN.reportAgain(SECOND_TURN.noReport);
		expect(asked).toBe(
			"Night Shift could not use your report. It found no report that it can read. Send your report again.",
		);
		expect(turnsOf(harness)).toEqual([
			[ownPrompt(harness), null],
			[asked, "fake-session-1"],
		]);
		const logged = await h.events();
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "pass",
			error: null,
			outputs: { output: "The work is done.", summary: "All done." },
		});
		expect(payloads(logged, "SessionStarted").map((s) => s.prompt)).toEqual([
			ownPrompt(harness),
			asked,
		]);
		const [step] = deriveSteps(foldRun(logged));
		expect(step?.sessions.map((s) => s.ending?.outcome)).toEqual([
			"finished",
			"finished",
		]);
		expect(payloads(logged, "RunWarned")).toEqual([]);
	});

	test("data that does not match, then data that does: the message names the problem", async () => {
		const output = {
			type: "object",
			properties: { count: { type: "number" } },
			required: ["count"],
		};
		const harness = inTurn(
			reportingScript("pass", "Counted.", { count: "three" }),
			reportingScript("pass", "Counted.", { count: 3 }),
		);
		const { h } = await walk(sandbox, flowOf([agent("worker", { output })]), {
			harness,
		});
		expect(harness.calls[1]?.prompt).toBe(
			"Night Shift could not use your report. The agent's data does not match the output schema: data/count must be number. Send your report again.",
		);
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "pass",
			outputs: { data: { count: 3 } },
		});
	});

	test("no report twice: the step fails as before, after one more turn only", async () => {
		const harness = inTurn(noReport, noReport, reportingScript("pass"));
		const { h, parked } = await walk(
			sandbox,
			flowOf([agent("worker", { outcomes })]),
			{ harness },
		);
		expect(harness.calls).toHaveLength(2);
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "error",
			error:
				"The agent finished with no step report. This node needs one of its outcomes: pass, fail.",
		});
		expect(parked[0]).toMatchObject({ status: "failed" });
	});

	test("a node that needs no report passes without one, in one turn", async () => {
		const harness = inTurn(noReport);
		const { state } = await walk(sandbox, flowOf([agent("worker")]), {
			harness,
		});
		expect(state.ended?.status).toBe("finished");
		expect(harness.calls).toHaveLength(1);
	});

	test("a broken report line of Claude Code, then a good line: the step ends with its outcome", async () => {
		const claudeLog = join(sandbox.root, "claude.jsonl");
		const claude = await fakeBin(sandbox.root, "claude", "fake-claude", {
			FAKE_CLAUDE_LOG: claudeLog,
			FAKE_CLAUDE_RESULT:
				'I read the files.\nNIGHTSHIFT-REPORT: {"outcome": "pass", "summary": "Read',
			FAKE_CLAUDE_CONTINUED: JSON.stringify({
				FAKE_CLAUDE_RESULT:
					'NIGHTSHIFT-REPORT: {"outcome": "pass", "summary": "Read it."}',
			}),
		});
		const { h, state } = await walk(
			sandbox,
			flowOf([agent("worker", { outcomes, permissionMode: "plan" })]),
			{ harness: claudeCodeHarness({ claudeExecutable: claude }) },
		);
		expect(state.ended?.status).toBe("finished");
		const runs: { argv: string[]; prompt: string }[] = (
			await readFile(claudeLog, "utf8")
		)
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
		expect(runs).toHaveLength(2);
		expect(runs[0]?.argv).not.toContain("--resume");
		expect(runs[1]?.argv).toContain("--resume");
		expect(runs[1]?.prompt).toStartWith(
			SECOND_TURN.reportAgain(SECOND_TURN.noReport),
		);
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "pass",
			outputs: { summary: "Read it." },
		});
	});
});

describe("a session that goes silent", () => {
	test("one continue in the same session, then the outcome", async () => {
		const harness = inTurn(silent, reportingScript("pass", "Finished."));
		const { h, state } = await walk(
			sandbox,
			withPolicy([agent("worker")], { idleMinutes: 1 }),
			{ harness },
		);
		expect(state.ended?.status).toBe("finished");
		expect(SECOND_TURN.goOn).toBe(
			"You stopped without a result. Continue, and end with your report. If something blocks you, send no report and say what blocks you.",
		);
		expect(turnsOf(harness)).toEqual([
			[ownPrompt(harness), null],
			[SECOND_TURN.goOn, "fake-session-1"],
		]);
		expect(harness.calls[0]?.signal.aborted).toBe(true);
		const logged = await h.events();
		expect(payloads(logged, "SessionEnded")).toMatchObject([
			{
				outcome: "failed",
				errorKind: "aborted",
				error: "The agent stopped without a result, so Night Shift ended it.",
			},
			{ outcome: "finished", error: null },
		]);
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "pass",
			error: null,
			outputs: { summary: "Finished." },
		});
		expect(payloads(logged, "RunWarned")).toEqual([]);
	});

	test("a second turn that only says what blocks the agent: the step fails as the silent stop, with what the agent said", async () => {
		const harness = inTurn(silent, {
			steps: [
				{
					type: "text",
					text: "I am blocked: the server asks for a login.",
				},
			],
		});
		const { h, parked } = await walk(
			sandbox,
			withPolicy([agent("worker")], { idleMinutes: 1 }),
			{ harness },
		);
		expect(harness.calls).toHaveLength(2);
		const reason = `${IDLE} It got one more turn and gave no report. It said: I am blocked: the server asks for a login.`;
		const logged = await h.events();
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: reason,
			outputs: {
				output: "I am blocked: the server asks for a login.",
				session_id: "fake-session-1",
			},
		});
		expect(payloads(logged, "RunWarned")).toEqual([
			{ kind: "stalled", message: reason },
		]);
		expect(parked[0]).toMatchObject({ status: "failed" });
	});

	test("a second turn that ends with no word and no report: the step fails as the silent stop", async () => {
		const harness = inTurn(silent, { steps: [] });
		const { h } = await walk(
			sandbox,
			withPolicy([agent("worker")], { idleMinutes: 1 }),
			{ harness },
		);
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: `${IDLE} It got one more turn and gave no report.`,
		});
	});

	test("silent twice: the step fails as before, with the stalled warning", async () => {
		const harness = inTurn(silent, silent, reportingScript("pass"));
		const { h, parked } = await walk(
			sandbox,
			withPolicy([agent("worker")], { idleMinutes: 1 }),
			{ harness },
		);
		expect(harness.calls).toHaveLength(2);
		const logged = await h.events();
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: IDLE,
		});
		expect(payloads(logged, "RunWarned")).toEqual([
			{ kind: "stalled", message: IDLE },
		]);
		expect(parked[0]).toMatchObject({ status: "failed" });
	});

	test("a session that cannot continue: the step fails as before, and does not start over", async () => {
		const harness = inTurn(silent, {
			steps: [],
			outcome: {
				type: "error",
				kind: "harness",
				message: "No conversation found with session ID: fake-session-1",
			},
		});
		const { h } = await walk(
			sandbox,
			withPolicy([agent("worker")], { idleMinutes: 1 }),
			{ harness },
		);
		expect(harness.calls).toHaveLength(2);
		const logged = await h.events();
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: IDLE,
		});
		expect(payloads(logged, "RunWarned")).toEqual([
			{ kind: "stalled", message: IDLE },
		]);
	});

	test("a continue that the Device refuses: the step ends with the reason, the output and the session of the first turn", async () => {
		const harness = inTurn(silent);
		const own = connectionsOf();
		let sessions = 0;
		const { h, parked } = await walk(
			sandbox,
			withPolicy([agent("worker")], { idleMinutes: 1 }),
			{
				harness,
				connections: {
					...own,
					mcpServersFor: async (node, use) =>
						sessions++ === 0
							? own.mcpServersFor(node, use)
							: { ok: false, message: "The secret TOKEN is gone." },
				},
			},
		);
		expect(harness.calls).toHaveLength(1);
		const logged = await h.events();
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: IDLE,
			outputs: { output: "Thinking.", session_id: "fake-session-1" },
		});
		expect(payloads(logged, "RunWarned")).toEqual([
			{ kind: "stalled", message: IDLE },
		]);
		expect(parked[0]).toMatchObject({ status: "failed" });
	});

	test("Night Shift ends the process of Claude Code, then continues its session", async () => {
		const claudeLog = join(sandbox.root, "claude.jsonl");
		const processes = join(sandbox.root, "processes.jsonl");
		const claude = await fakeBin(sandbox.root, "claude", "fake-claude", {
			FAKE_CLAUDE_LOG: claudeLog,
			FAKE_PROCESS_LOG: processes,
			FAKE_CLAUDE_SLEEP_MS: "60000",
			FAKE_CLAUDE_CONTINUED: JSON.stringify({
				FAKE_CLAUDE_SLEEP_MS: "",
				FAKE_CLAUDE_CALLS: JSON.stringify([
					{
						name: "report_step",
						arguments: { outcome: "pass", summary: "Went on." },
					},
				]),
			}),
		});
		const { h, state } = await walk(
			sandbox,
			withPolicy([agent("worker")], { idleMinutes: 1 }),
			{
				harness: claudeCodeHarness({
					claudeExecutable: claude,
					abortGraceMs: 300,
				}),
			},
		);
		expect(state.ended?.status).toBe("finished");
		const [first, second] = (await readFile(processes, "utf8"))
			.trim()
			.split("\n")
			.map((line): { pid: number; beside: number[] } => JSON.parse(line));
		expect(second?.beside).toEqual([]);
		expect(second?.pid).not.toBe(first?.pid);
		const runs: { argv: string[]; prompt: string }[] = (
			await readFile(claudeLog, "utf8")
		)
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
		expect(runs[1]?.argv.slice(runs[1].argv.indexOf("--resume"))[1]).toBe(
			"fake-claude-session",
		);
		expect(runs[1]?.prompt).toStartWith(SECOND_TURN.goOn);
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "pass",
			outputs: { summary: "Went on." },
		});
	});
});

describe("the same call three times in a row", () => {
	test("one continue in the same session, then the outcome", async () => {
		const harness = inTurn(loops, reportingScript("pass", "Fixed."));
		const { h, state } = await walk(sandbox, flowOf([agent("worker")]), {
			harness,
		});
		expect(state.ended?.status).toBe("finished");
		expect(turnsOf(harness)).toEqual([
			[ownPrompt(harness), null],
			[SECOND_TURN.goOn, "fake-session-1"],
		]);
		const logged = await h.events();
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "pass",
			error: null,
		});
		expect(payloads(logged, "RunWarned")).toEqual([]);
	});

	test("a second turn after a loop that gives no report: the step fails as the loop stop, with what the agent said", async () => {
		const harness = inTurn(loops, {
			steps: [{ type: "text", text: "The tests\nneed a database." }],
		});
		const { h } = await walk(sandbox, flowOf([agent("worker")]), { harness });
		const reason = `${LOOPING} It got one more turn and gave no report. It said: The tests need a database.`;
		const logged = await h.events();
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: reason,
		});
		expect(payloads(logged, "RunWarned")).toEqual([
			{ kind: "looping", message: reason },
		]);
	});

	test("the same again in the second turn: the step fails as before, with the looping warning", async () => {
		const harness = inTurn(loops, loops, reportingScript("pass"));
		const { h } = await walk(sandbox, flowOf([agent("worker")]), { harness });
		expect(harness.calls).toHaveLength(2);
		const logged = await h.events();
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: LOOPING,
		});
		expect(payloads(logged, "RunWarned")).toEqual([
			{ kind: "looping", message: LOOPING },
		]);
	});

	test("silent after a second turn for a loop: the step fails as before", async () => {
		const harness = inTurn(loops, silent, reportingScript("pass"));
		const { h } = await walk(
			sandbox,
			withPolicy([agent("worker")], { idleMinutes: 1 }),
			{ harness },
		);
		expect(harness.calls).toHaveLength(2);
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: IDLE,
		});
	});
});

describe("what gets no second turn", () => {
	test("a stop by a person", async () => {
		const controller = new AbortController();
		const harness = inTurn(silent);
		const h = await startRun(
			sandbox,
			withPolicy([agent("worker")], { idleMinutes: 5 }),
			{ harness, signal: controller.signal },
		);
		setTimeout(() => controller.abort(), 100);
		const { parked } = await drive(h, { inputs: {} });
		expect(parked[0]).toMatchObject({
			status: "stopped",
			endReason: "stopped_by_person",
		});
		expect(harness.calls).toHaveLength(1);
		expect(payloads(await h.events(), "SessionEnded")[0]).toMatchObject({
			outcome: "stopped",
			errorKind: "aborted",
		});
	});

	test("a time budget: it counts over both turns", async () => {
		const harness = inTurn(silent, {
			steps: [
				{ type: "text", text: "Still at it." },
				{ type: "wait", ms: 0.6 * MINUTE },
				{ type: "text", text: "More." },
				{ type: "wait", ms: 0.6 * MINUTE },
				{ type: "text", text: "More." },
				{ type: "wait", ms: 30 * MINUTE },
			],
		});
		const { h } = await walk(
			sandbox,
			withPolicy([agent("worker", { timeoutMinutes: 2 })], {
				idleMinutes: 1,
			}),
			{ harness },
		);
		expect(harness.calls).toHaveLength(2);
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "error",
			error: "The step ran past its time budget of 2 min.",
		});
	});

	test("a turn limit", async () => {
		const harness = inTurn({
			steps: [{ type: "text", text: "One." }],
			outcome: { type: "finished", limit: "turns" },
		});
		const { h } = await walk(
			sandbox,
			withPolicy([agent("worker", { outcomes })], { maxTurns: 1 }),
			{ harness },
		);
		expect(harness.calls).toHaveLength(1);
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: "The agent reached its limit of 1 turns, so the step stopped.",
		});
	});

	test("an agent whose continue is not sure to keep the session", async () => {
		const harness = inTurn(noReport, reportingScript("pass"));
		const { h } = await walk(
			sandbox,
			flowOf([agent("worker", { outcomes, harness: "codex" })]),
			{ harness, harnessName: "codex" },
		);
		expect(harness.calls).toHaveLength(1);
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "error",
		});
	});
});

describe("the cost of a second turn", () => {
	test("a first turn that ends past the run budget with no report keeps its output, and gets no second turn", async () => {
		const harness = inTurn({ ...noReport, outcome: usd(1.2) });
		const { h, parked } = await walk(
			sandbox,
			withPolicy([agent("worker", { outcomes })], { budgetUsd: 1 }),
			{ harness },
		);
		expect(harness.calls).toHaveLength(1);
		expect(parked[0]).toMatchObject({ status: "failed" });
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "stopped",
			guard: "budget",
			outputs: {
				output: "The work is done.",
				session_id: "fake-session-1",
			},
		});
	});

	test("the step costs the sum of both turns", async () => {
		const harness = inTurn(noReport, {
			...reportingScript("pass"),
			outcome: usd(0.5),
		});
		const { h } = await walk(sandbox, flowOf([agent("worker", { outcomes })]), {
			harness,
		});
		const [step] = deriveSteps(foldRun(await h.events()));
		expect(step?.outcome).toBe("pass");
		expect(step?.cost?.usd).toBeCloseTo(0.75, 6);
	});

	test("the run budget holds: the second turn gets what the first left, and stops past it", async () => {
		const harness = inTurn(
			{ ...noReport, outcome: usd(0.6) },
			{
				steps: [
					{ type: "text", text: "Again." },
					{
						type: "usage",
						usage: { inputTokens: 10, outputTokens: 5, costUsd: 0.7 },
					},
					{ type: "wait", ms: 30_000 },
				],
			},
		);
		const { h, parked } = await walk(
			sandbox,
			withPolicy([agent("worker", { outcomes })], { budgetUsd: 1 }),
			{ harness },
		);
		expect(harness.calls.map((c) => c.maxBudgetUsd)).toEqual([1, 0.4]);
		const reason =
			"The run spent $1.30 of its $1.00 budget, so it stopped. Resume it to spend up to $1.00 more.";
		expect(parked[0]).toMatchObject({ status: "failed", reason });
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "stopped",
			error: reason,
		});
	});
});
