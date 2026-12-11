import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { claudeCodeHarness } from "@nightshift/agents";
import {
	fakeBin,
	fakeHarness,
	reportingScript,
} from "@nightshift/agents/testing";
import type { AgentNode, Policy } from "@nightshift/flows";
import { now } from "@nightshift/time";
import { getRunRow } from "../../log";
import {
	agent as agentNode,
	drive,
	edge,
	flowOf,
	MINUTE,
	payloads,
	startRun,
	testRunner,
	walk,
} from "../../testing/graph";
import { sandboxPerTest } from "../../testing/sandbox-per-test";
import { waitFor } from "../../testing/test-support";

type FakeStep = NonNullable<
	NonNullable<Parameters<typeof fakeHarness>[0]> extends infer S
		? S extends { steps?: infer T }
			? T
			: never
		: never
>[number];

const agent = (id: string, extra: Partial<AgentNode> = {}) =>
	agentNode(id, `Work on ${id}`, extra);

const withPolicy = (
	nodes: AgentNode[],
	policy: Policy,
	edges: ReturnType<typeof edge>[] = [],
) => ({
	...flowOf({ start: nodes[0]?.id ?? "", nodes, edges }),
	policy,
});

const spent = (inputTokens: number): FakeStep => ({
	type: "usage",
	usage: { inputTokens, outputTokens: 0 },
});

const call = (name: string, input: unknown): FakeStep => ({
	type: "tool",
	name,
	input,
	result: "ok",
});

const sandbox = sandboxPerTest();

describe("the run budget", () => {
	test("the spend so far past the budget stops the session and the run, failed, with a budget warning", async () => {
		const harness = fakeHarness({
			model: "claude-sonnet-4-6",
			steps: [
				{ type: "text", text: "Working." },
				spent(1_000_000),
				{ type: "wait", ms: 30_000 },
			],
		});
		const h = await startRun(
			sandbox,
			withPolicy([agent("worker")], { budgetUsd: 1 }),
			{ harness },
		);
		const started = now();
		const { parked } = await drive(h, { inputs: {} });
		expect(now() - started).toBeLessThan(10_000);
		const reason =
			"The run spent $3.00 of its $1.00 budget, so it stopped. Resume it to spend up to $1.00 more.";
		expect(parked[0]).toMatchObject({
			kind: "parked",
			nodeId: "worker",
			status: "failed",
			reason,
		});
		const logged = await h.events();
		expect(payloads(logged, "SessionEnded")[0]).toMatchObject({
			outcome: "failed",
			errorKind: "aborted",
		});
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "stopped",
			error: reason,
		});
		expect(payloads(logged, "RunWarned")).toEqual([
			{ kind: "budget", message: reason },
		]);
		expect(harness.calls[0]?.maxBudgetUsd).toBe(1);
	});

	test("a step that took the run past its budget ends; the next step does not start", async () => {
		const harness = fakeHarness({
			...reportingScript("pass"),
			model: "claude-sonnet-4-6",
			outcome: {
				type: "finished",
				usage: { inputTokens: 1_000_000, outputTokens: 0 },
			},
		});
		const { h, parked } = await walk(
			sandbox,
			withPolicy([agent("first"), agent("second")], { budgetUsd: 2 }, [
				edge("e1", "first", "pass", "second"),
			]),
			{ harness },
		);
		const reason =
			'The run spent $3.00 of its $2.00 budget, so it stopped before node "second". Resume it to spend up to $2.00 more.';
		expect(parked[0]).toMatchObject({ status: "failed", reason });
		const logged = await h.events();
		expect(payloads(logged, "StepStarted").map((p) => p.nodeId)).toEqual([
			"first",
		]);
		expect(payloads(logged, "RunWarned")).toEqual([
			{ kind: "budget", message: reason },
		]);
		expect(harness.calls).toHaveLength(1);
	});

	test("Claude Code stopping at the budget it was given stops the run the same way", async () => {
		const harness = fakeHarness({
			model: "claude-sonnet-4-6",
			outcome: {
				type: "finished",
				limit: "budget",
				usage: { inputTokens: 500_000, outputTokens: 0, costUsd: 1.5 },
			},
		});
		const { h, parked } = await walk(
			sandbox,
			withPolicy([agent("worker")], { budgetUsd: 1.5 }),
			{ harness },
		);
		expect(parked[0]).toMatchObject({
			status: "failed",
			reason:
				"The run spent $1.50 of its $1.50 budget, so it stopped. Resume it to spend up to $1.50 more.",
		});
		expect(payloads(await h.events(), "RunWarned")[0]?.kind).toBe("budget");
	});

	test("a run that continues one Claude Code session keeps what each session cost, so it stops at its budget and not before", async () => {
		const costState = join(sandbox.root, "claude-cost-state.json");
		const claudeLog = join(sandbox.root, "claude.jsonl");
		const claude = await fakeBin(sandbox.root, "claude", "fake-claude", {
			FAKE_CLAUDE_COST_USD: "0.25",
			FAKE_CLAUDE_COST_STATE: costState,
			FAKE_CLAUDE_LOG: claudeLog,
			FAKE_CLAUDE_CALLS: JSON.stringify([
				{
					name: "report_step",
					arguments: { outcome: "fail", summary: "Again." },
				},
			]),
		});
		const { h } = await walk(
			sandbox,
			withPolicy(
				[agent("worker", { session: "resume" })],
				{ budgetUsd: 1.25 },
				[{ ...edge("again", "worker", "fail", "worker"), max: 3 }],
			),
			{ harness: claudeCodeHarness({ claudeExecutable: claude }) },
		);
		const logged = await h.events();
		expect(payloads(logged, "SessionStarted")).toHaveLength(4);
		expect(payloads(logged, "SessionEnded").map((p) => p.costUsd)).toEqual([
			0.25, 0.25, 0.25, 0.25,
		]);
		expect(JSON.parse(await readFile(costState, "utf8"))).toEqual({
			"fake-claude-session": 1,
		});
		expect(
			payloads(logged, "RunWarned").filter((w) => w.kind === "budget"),
		).toEqual([]);
		const budgets = (await readFile(claudeLog, "utf8"))
			.trim()
			.split("\n")
			.map((line) => {
				const argv: string[] = JSON.parse(line).argv;
				return argv[argv.indexOf("--max-budget-usd") + 1];
			});
		expect(budgets).toEqual(["1.25", "1.00", "0.75", "0.50"]);
	});

	test("without a budget nothing stops and the harness gets no budget", async () => {
		const harness = fakeHarness({
			...reportingScript("pass"),
			model: "claude-sonnet-4-6",
			steps: [spent(10_000_000), ...(reportingScript("pass").steps ?? [])],
		});
		const { h, state } = await walk(sandbox, flowOf([agent("worker")]), {
			harness,
		});
		expect(state.ended?.status).toBe("finished");
		expect(harness.calls[0]?.maxBudgetUsd).toBeUndefined();
		expect(payloads(await h.events(), "RunWarned")).toEqual([]);
	});
});

describe("the turn limit", () => {
	test("goes to Claude Code on the command line: the node's own, else the policy's", async () => {
		const harness = fakeHarness(reportingScript("pass"));
		await walk(
			sandbox,
			withPolicy(
				[agent("own", { maxTurns: 7 }), agent("policy")],
				{ maxTurns: 9 },
				[edge("e1", "own", "pass", "policy")],
			),
			{ harness },
		);
		expect(harness.calls.map((c) => c.maxTurns)).toEqual([7, 9]);
	});

	test("Claude Code stopping at its turn limit ends the step fail, with a turns warning", async () => {
		const harness = fakeHarness({
			steps: [{ type: "text", text: "Still working." }],
			outcome: { type: "finished", limit: "turns" },
		});
		const { h } = await walk(
			sandbox,
			flowOf(
				[agent("worker", { maxTurns: 4 }), agent("fixer")],
				[edge("e1", "worker", "fail", "fixer")],
			),
			{ harness },
		);
		const logged = await h.events();
		const message =
			"The agent reached its limit of 4 turns, so the step stopped.";
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: message,
		});
		expect(payloads(logged, "EdgeTaken")[0]?.to).toBe("fixer");
		expect(
			payloads(logged, "RunWarned").filter((w) => w.kind === "turns"),
		).toEqual([{ kind: "turns", message }]);
	});

	test("for another harness the engine counts the turns and stops the session past the limit", async () => {
		const harness = fakeHarness({
			steps: [
				call("Read", { path: "a.ts" }),
				call("Read", { path: "b.ts" }),
				call("Read", { path: "c.ts" }),
				{ type: "wait", ms: 30_000 },
			],
		});
		const { h, parked } = await walk(
			sandbox,
			flowOf([agent("worker", { harness: "opencode", maxTurns: 2 })]),
			{ harness, harnessName: "opencode" },
		);
		const message =
			"The agent reached its limit of 2 turns, so the step stopped.";
		expect(parked[0]).toMatchObject({
			status: "failed",
			reason:
				'Node "worker" ended with "fail" and no edge leaves it on that outcome.',
		});
		const logged = await h.events();
		expect(payloads(logged, "SessionEnded")[0]).toMatchObject({
			errorKind: "aborted",
		});
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: message,
		});
		expect(payloads(logged, "RunWarned")).toEqual([{ kind: "turns", message }]);
		expect(parked[0]).toMatchObject({ endReason: "guard.turns" });
	});

	test("a turn limit with no way on stores guard.turns, and the reason stays a sentence", async () => {
		const harness = fakeHarness({
			steps: [{ type: "text", text: "Still working." }],
			outcome: { type: "finished", limit: "turns" },
		});
		const h = await startRun(
			sandbox,
			flowOf([agent("worker", { maxTurns: 4 })]),
			{ harness },
		);
		const runner = testRunner(h);
		try {
			await runner.take(h.runId, {
				kind: "start",
				prepare: async () => ({
					row: await getRunRow(sandbox.db, h.runId),
					inputs: {},
					stopAt: null,
				}),
			});
			await waitFor(async () =>
				(await h.events()).some((event) => event.type === "RunEnded"),
			);
			const ended = payloads(await h.events(), "RunEnded")[0];
			expect(ended?.endReason).toBe("guard.turns");
			expect(ended?.reason?.includes(" ")).toBe(true);
			expect(ended?.reason).not.toBe("guard.turns");
		} finally {
			await runner.release();
		}
	});
});

describe("the stall guard", () => {
	test("every Agent step gets the policy's idle limit; past it the step ends fail and the run warns it stalled", async () => {
		const harness = fakeHarness({
			steps: [
				{ type: "text", text: "Thinking." },
				{ type: "wait", ms: 30_000 },
			],
		});
		const { h, parked } = await walk(
			sandbox,
			withPolicy([agent("worker")], { idleMinutes: 1 }),
			{ harness },
		);
		const message =
			"The agent showed no activity for 1 min, so the step stopped.";
		const logged = await h.events();
		expect(payloads(logged, "StepStarted")[0]?.idleMs).toBe(MINUTE);
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: message,
		});
		expect(payloads(logged, "RunWarned")).toEqual([
			{ kind: "stalled", message },
		]);
		expect(parked[0]).toMatchObject({ status: "failed" });
	});

	test("a step that stops at its idle limit leaves no process of the agent behind", async () => {
		const processes = join(sandbox.root, "processes.jsonl");
		const claude = await fakeBin(sandbox.root, "claude", "fake-claude", {
			FAKE_PROCESS_LOG: processes,
			FAKE_PROCESS_IGNORES_TERM: "1",
			FAKE_PROCESS_CHILD: "own",
			FAKE_PROCESS_HANGS: "1",
		});
		const alive = (pid: number) => {
			try {
				process.kill(pid, 0);
				return true;
			} catch {
				return false;
			}
		};
		const { h } = await walk(
			sandbox,
			withPolicy([agent("worker")], { idleMinutes: 1 }),
			{
				harness: claudeCodeHarness({
					claudeExecutable: claude,
					abortGraceMs: 300,
				}),
			},
		);
		const [line] = (await readFile(processes, "utf8")).split("\n");
		const started: { pid: number; child: number } = JSON.parse(line ?? "{}");
		const left = [started.pid, started.child].filter(alive);
		for (const target of left.flatMap((pid) => [-pid, pid])) {
			try {
				process.kill(target, "SIGKILL");
			} catch {}
		}
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "fail",
		});
		expect(started.child).toBeGreaterThan(1);
		expect(left).toEqual([]);
	});

	test("the node's own idle limit wins over the policy's", async () => {
		const harness = fakeHarness(reportingScript("pass"));
		const { h } = await walk(
			sandbox,
			withPolicy([agent("worker", { idleMinutes: 3 })], { idleMinutes: 1 }),
			{ harness },
		);
		expect(payloads(await h.events(), "StepStarted")[0]?.idleMs).toBe(
			3 * MINUTE,
		);
	});
});

describe("the loop guard", () => {
	test("three identical tool calls in a row end the step fail, with a looping warning", async () => {
		const harness = fakeHarness({
			steps: [
				call("Bash", { command: "bun test" }),
				call("Bash", { command: "bun test" }),
				call("Bash", { command: "bun test" }),
				{ type: "wait", ms: 30_000 },
			],
		});
		const { h } = await walk(sandbox, flowOf([agent("worker")]), { harness });
		const logged = await h.events();
		const message =
			"The agent called Bash 3 times in a row with the same input, so the step stopped.";
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "fail",
			error: message,
		});
		expect(payloads(logged, "RunWarned")).toEqual([
			{ kind: "looping", message },
		]);
	});

	test("three different tool calls do not trip it", async () => {
		const harness = fakeHarness({
			...reportingScript("pass"),
			steps: [
				call("Bash", { command: "bun test" }),
				call("Bash", { command: "bun run lint" }),
				call("Bash", { command: "bun run build" }),
				...(reportingScript("pass").steps ?? []),
			],
		});
		const { h, state } = await walk(sandbox, flowOf([agent("worker")]), {
			harness,
		});
		expect(state.ended?.status).toBe("finished");
		expect(payloads(await h.events(), "RunWarned")).toEqual([]);
	});
});
