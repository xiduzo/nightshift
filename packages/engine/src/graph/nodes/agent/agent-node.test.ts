import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	failingScript,
	fakeHarness,
	reportingScript,
	usageLimitScript,
} from "@nightshift/agents/testing";
import type { AgentHarness, AgentSessionInput } from "@nightshift/agents/types";
import { agentSession, step } from "@nightshift/db/schema";
import type { AgentNode } from "@nightshift/flows";
import { now } from "@nightshift/time";
import { eq } from "drizzle-orm";
import { foldRun } from "../../../log";
import { readTranscriptFile } from "../../../log/transcript/transcripts";
import { deriveSteps } from "../../../read/run-views";
import {
	agent as agentNode,
	drive,
	edge,
	flowOf,
	held,
	MINUTE,
	payloads,
	resume,
	startRun,
	walk,
} from "../../../testing/graph";
import { testKnowledge } from "../../../testing/knowledge";
import { sandboxPerTest } from "../../../testing/sandbox-per-test";
import { cliToolsOf } from "../../../testing/test-support";
import { DEFAULT_RESUME_PROMPT } from "../../context/context";
import { ASK_CHOICES } from "./agent-ask";

/**
 * The Agent node on the compiled graph, driven by the fake harness with a
 * real run log and checkpoint saver: what the Agent's body makes of a session
 * (the prompt, the step report, a question to a person, the CLI tools, the sessions it
 * continues), plus one wait and one crash re-entry through the whole graph.
 * The shared rules (the entry checks, the stop time, the sleep, the resume
 * point) are tested once in step-runner.test.ts, sleep.test.ts and
 * resume-point.test.ts.
 */

const agent = (id: string, extra: Record<string, unknown> = {}) =>
	agentNode(id, `Work on ${id}: {{task}}`, extra as Partial<AgentNode>);

/** Some turns of the event loop. */
async function turns(count: number) {
	for (let i = 0; i < count; i++) {
		await new Promise<void>((resolve) => setImmediate(resolve));
	}
}

const sandbox = sandboxPerTest();

describe("the Agent node", () => {
	test("a harness without a cost: its tokens are priced for the model it ran", async () => {
		const harness = fakeHarness({
			...reportingScript("pass"),
			model: "claude-sonnet-4-6",
			outcome: {
				type: "finished",
				usage: { inputTokens: 1_000_000, outputTokens: 100_000 },
			},
		});
		const { h } = await walk(sandbox, flowOf([agent("worker")]), { harness });
		const logged = await h.events();
		const [ended] = payloads(logged, "SessionEnded");
		expect(ended?.costSource).toBe("estimated");
		expect(ended?.costUsd).toBeCloseTo(4.5, 6);
		expect(payloads(logged, "RunWarned")).toEqual([]);
		const cost = deriveSteps(foldRun(logged))[0]?.cost;
		expect(cost?.usd).toBeCloseTo(4.5, 6);
		expect(cost).toMatchObject({ estimated: true, missing: 0 });
	});

	test("the agent gets the project's knowledge when the folder has files, unless the node says no", async () => {
		const { knowledge, folder } = testKnowledge(sandbox);
		await mkdir(folder("project-1"), { recursive: true });
		await writeFile(join(folder("project-1"), "a.md"), "# A\n");
		const harness = fakeHarness(reportingScript("pass"));
		await walk(
			sandbox,
			flowOf(
				[agent("reader"), agent("blind", { knowledge: false })],
				[edge("e1", "reader", "pass", "blind")],
			),
			{ harness, knowledge },
		);
		const [reader, blind] = harness.calls;
		expect(reader?.addDirs).toEqual([folder("project-1")]);
		expect(reader?.instructions).toContain(folder("project-1"));
		expect(reader?.env?.NS_KNOWLEDGE).toBe(folder("project-1"));
		expect(blind?.addDirs).toBeUndefined();
		expect(blind?.instructions).toBeUndefined();
		expect(blind?.env?.NS_KNOWLEDGE).toBeUndefined();
	});

	test("a node that lists folders gets a copy of those only, gone when the step ends", async () => {
		const { knowledge, folder } = testKnowledge(sandbox);
		const root = folder("project-1");
		await mkdir(join(root, "books"), { recursive: true });
		await mkdir(join(root, "results"), { recursive: true });
		await writeFile(join(root, "books", "a.md"), "# A\n");
		await writeFile(join(root, "results", "r.md"), "# R\n");
		const harness = fakeHarness(reportingScript("pass"));
		await walk(
			sandbox,
			flowOf([agent("reader", { knowledge: ["./books/"] })]),
			{ harness, knowledge },
		);
		const [reader] = harness.calls;
		const view = reader?.env?.NS_KNOWLEDGE;
		expect(view).toBeString();
		expect(view).not.toBe(root);
		expect(reader?.addDirs).toEqual([view as string]);
		expect(reader?.instructions).toContain(view as string);
		expect(reader?.instructions).not.toContain(root);
		expect(existsSync(view as string)).toBe(false);
	});

	test("the agent's searches and reads of the knowledge go to the log on its step, not to the transcript", async () => {
		const { knowledge, folder } = testKnowledge(sandbox);
		await mkdir(join(folder("project-1"), "wiki"), { recursive: true });
		await writeFile(
			join(folder("project-1"), "wiki", "deploy.md"),
			"# Deploy\n\nWe deploy at night.\n",
		);
		const harness = fakeHarness({
			steps: [
				{ type: "tool", name: "search_knowledge", input: { query: "deploy" } },
				{
					type: "tool",
					name: "read_knowledge",
					input: { path: "wiki/deploy.md" },
				},
				{ type: "report", outcome: "pass", summary: "Done." },
			],
		});
		const { h } = await walk(sandbox, flowOf([agent("reader")]), {
			harness,
			knowledge,
		});
		const logged = await h.events();
		const uses = logged.filter((e) => e.type.startsWith("Knowledge"));
		const [started] = logged.filter((e) => e.type === "SessionStarted");
		const ids = [started?.stepId ?? null, started?.sessionId ?? null];
		expect(uses.map((e) => [e.type, e.stepId, e.sessionId])).toEqual([
			["KnowledgeSearched", ...ids],
			["KnowledgeRead", ...ids],
		]);
		expect(payloads(logged, "KnowledgeSearched")).toEqual([
			{
				projectId: "project-1",
				query: "deploy",
				hits: [
					{
						path: "wiki/deploy.md",
						section: "Deploy",
						line: 1,
						page: null,
						found: ["words"],
					},
				],
				via: "step",
			},
		]);
		expect(payloads(logged, "KnowledgeRead")).toEqual([
			{
				projectId: "project-1",
				path: "wiki/deploy.md",
				found: true,
				via: "step",
			},
		]);
		const [step] = deriveSteps(foldRun(logged));
		expect(step?.knowledge).toHaveLength(2);
		const lines = await readTranscriptFile(step?.transcriptPath ?? "");
		expect(JSON.stringify(lines)).not.toContain('"knowledge"');
	});

	test("the notes people kept reach the agent before it starts, and the log names which on its step", async () => {
		const { knowledge, folder } = testKnowledge(sandbox);
		const accepted = join(folder("project-1"), "learnings", "accepted");
		await mkdir(accepted, { recursive: true });
		await writeFile(
			join(accepted, "told-ada.md"),
			"# Learnings people told\n\nWhat a person of this Space told agents about this project.\n\n- Deploys wait for two people.\n  Told by Ada on 2026-11-16.\n- Run make first.\n  Told by Ada on 2026-11-20.\n",
		);
		const harness = fakeHarness(reportingScript("pass"));
		const { h } = await walk(
			sandbox,
			flowOf(
				[
					agent("reader"),
					agent("blind", { knowledge: false }),
					agent("wiki", { knowledge: ["wiki"] }),
				],
				[
					edge("e1", "reader", "pass", "blind"),
					edge("e2", "blind", "pass", "wiki"),
				],
			),
			{ harness, knowledge },
		);
		const [reader, blind, wiki] = harness.calls;
		expect(reader?.instructions).toEndWith(
			"\n\nPeople kept these notes about this project. Follow them:\n- Run make first.\n- Deploys wait for two people.",
		);
		expect(blind?.instructions).toBeUndefined();
		expect(wiki?.instructions).not.toContain("People kept these notes");
		const logged = await h.events();
		const [started] = logged.filter((e) => e.type === "SessionStarted");
		const given = logged.filter((e) => e.type === "KnowledgeNotesGiven");
		expect(given.map((e) => [e.runId, e.stepId, e.sessionId])).toEqual([
			[
				started?.runId ?? null,
				started?.stepId ?? null,
				started?.sessionId ?? null,
			],
		]);
		expect(payloads(logged, "KnowledgeNotesGiven")).toEqual([
			{
				projectId: "project-1",
				notes: [
					expect.stringMatching(/^[0-9a-f]{16}$/),
					expect.stringMatching(/^[0-9a-f]{16}$/),
				],
				leftOut: 0,
			},
		]);
		const [step] = deriveSteps(foldRun(logged));
		expect(step?.knowledge).toEqual([]);
	});

	test("a step of a flow's run gets the notes of its node first, then of its flow, then of the project, in a Subflow too", async () => {
		const { knowledge, folder } = testKnowledge(sandbox);
		const accepted = join(folder("project-1"), "learnings", "accepted");
		const keep = async (dir: string, note: string) => {
			await mkdir(join(accepted, dir), { recursive: true });
			await writeFile(join(accepted, dir, "run-1.md"), `- ${note}\n`);
		};
		await keep("", "Of the project.");
		await keep("flows/nightly", "Of the flow.");
		await keep("flows/nightly/nodes/review/fix", "Of the node fix.");
		await keep("flows/weekly", "Of another flow.");
		const harness = fakeHarness(reportingScript("pass"));
		await walk(
			sandbox,
			flowOf(
				[
					agent("check"),
					{
						id: "review",
						type: "call",
						position: { x: 0, y: 0 },
						flow: "fixes",
						inputs: {},
					},
				],
				[edge("e1", "check", "pass", "review")],
			),
			{
				harness,
				knowledge,
				flowName: "nightly",
				flows: {
					fixes: flowOf([agent("fix")], [], {
						inputs: [{ name: "task", type: "text", default: "the tests" }],
					}),
				},
			},
		);
		const notes = (instructions?: string) =>
			instructions?.split("Follow them:\n")[1]?.split("\n");
		const [check, fix] = harness.calls;
		expect(notes(check?.instructions)).toEqual([
			"- Of the flow.",
			"- Of the project.",
		]);
		expect(notes(fix?.instructions)).toEqual([
			"- Of the node fix.",
			"- Of the flow.",
			"- Of the project.",
		]);
	});

	test("the spend so far goes to the log, not to the transcript", async () => {
		const usage = (outputTokens: number) => ({
			type: "usage" as const,
			usage: { inputTokens: 1_000_000, outputTokens },
		});
		const harness = fakeHarness({
			...reportingScript("pass"),
			model: "claude-sonnet-4-6",
			// The first usage goes out at once, the next two within 5 s: only the last of them.
			steps: [
				usage(0),
				{ type: "text", text: "Working." },
				usage(50_000),
				usage(100_000),
				...(reportingScript("pass").steps ?? []),
			],
			outcome: { type: "finished", usage: { inputTokens: 1, outputTokens: 1 } },
		});
		const { h } = await walk(sandbox, flowOf([agent("worker")]), { harness });
		const logged = await h.events();
		const spent = payloads(logged, "SessionUsage");
		expect(spent).toHaveLength(1);
		expect(spent[0]?.costSource).toBe("estimated");
		expect(spent[0]?.costUsd).toBeCloseTo(3, 6);
		// The end has the final cost, and it wins.
		const [ended] = payloads(logged, "SessionEnded");
		expect(deriveSteps(foldRun(logged))[0]?.cost.usd).toBe(
			ended?.costUsd as number,
		);
		const [started] = payloads(logged, "StepStarted");
		const transcript = await readTranscriptFile(
			started?.transcriptPath as string,
		);
		expect(transcript.some((e) => e.event.type === "usage")).toBe(false);
	});

	test("thinking and a subagent's work go to the transcript; the subagent's text is not the output", async () => {
		const harness = fakeHarness({
			...reportingScript("pass"),
			steps: [
				{ type: "thinking", text: "Plan the work." },
				{ type: "text", text: "Working." },
				{
					type: "event",
					event: {
						type: "text",
						messageId: "sub-1",
						delta: "The subagent says this.",
						parentToolCallId: "task-1",
					},
				},
				{ type: "report", outcome: "pass", summary: "Done." },
			],
		});
		const { h } = await walk(sandbox, flowOf([agent("worker")]), { harness });
		const logged = await h.events();
		expect(payloads(logged, "StepEnded")[0]?.outputs).toMatchObject({
			output: "Working.",
		});
		const [started] = payloads(logged, "StepStarted");
		const transcript = await readTranscriptFile(
			started?.transcriptPath as string,
		);
		const types = transcript.map((e) => e.event.type);
		expect(types).toContain("thinking");
		expect(transcript.map((e) => e.event)).toContainEqual({
			type: "text",
			messageId: "sub-1",
			delta: "The subagent says this.",
			parentToolCallId: "task-1",
		});
	});

	test("a session that fails keeps what it spent so far", async () => {
		const harness = fakeHarness({
			...failingScript(),
			model: "claude-sonnet-4-6",
			steps: [
				{
					type: "usage",
					usage: { inputTokens: 1_000_000, outputTokens: 100_000 },
				},
			],
		});
		const { h } = await walk(sandbox, flowOf([agent("worker")]), { harness });
		const logged = await h.events();
		const [ended] = payloads(logged, "SessionEnded");
		expect(ended?.outcome).toBe("failed");
		expect(ended?.costSource).toBe("estimated");
		expect(ended?.costUsd).toBeCloseTo(4.5, 6);
		expect(deriveSteps(foldRun(logged))[0]?.cost.usd).toBeCloseTo(4.5, 6);
	});

	test("no cost and no price: the cost is missing, and the run warns about it", async () => {
		const harness = fakeHarness({
			...reportingScript("pass"),
			model: "a-model-without-a-price",
			outcome: {
				type: "finished",
				usage: { inputTokens: 1_000, outputTokens: 100 },
			},
		});
		const { h, parked } = await walk(sandbox, flowOf([agent("worker")]), {
			harness,
		});
		// A warning, not a failure: the step passes.
		expect(parked).toEqual([]);
		const logged = await h.events();
		expect(payloads(logged, "SessionEnded")[0]).toMatchObject({
			costUsd: null,
			costSource: null,
		});
		expect(payloads(logged, "RunWarned")).toEqual([
			{
				kind: "cost-unknown",
				message:
					'The cost of this step is not known. Claude Code reported no cost, and Night Shift has no price for "a-model-without-a-price". Spend totals leave it out.',
			},
		]);
		expect(deriveSteps(foldRun(logged))[0]?.cost).toEqual({
			usd: 0,
			estimated: false,
			missing: 1,
			calls: 1,
		});
	});

	test("a passing step: the log, the rows, the transcript and the state are as the engine writes them", async () => {
		const harness = fakeHarness(reportingScript("pass", "Built it"));
		const { h, parked, events, state, next } = await walk(
			sandbox,
			flowOf([agent("worker", { skill: "tdd", effort: "high" })], [], {
				inputs: [{ name: "task" }],
			}),
			{ harness, inputs: { task: "the thing" } },
		);
		expect(parked).toEqual([]);
		expect(next).toEqual([]);
		expect(harness.calls[0]).toMatchObject({
			cwd: sandbox.repoPath,
			prompt: "/tdd Work on worker: the thing",
			model: "sonnet",
			permissionMode: "acceptEdits",
			effort: "high",
			stepReport: true,
		});
		expect(harness.calls[0]?.resumeSessionId).toBeUndefined();

		expect(await h.types()).toEqual([
			"RunStarted",
			"StepStarted",
			"SessionStarted",
			"HarnessSessionAssigned",
			"SessionEnded",
			"StepEnded",
		]);
		const logged = await h.events();
		const [started] = payloads(logged, "StepStarted");
		expect(started).toMatchObject({
			nodeId: "worker",
			nodeType: "agent",
			visit: 1,
			logPath: null,
			scope: null,
		});
		expect(payloads(logged, "SessionStarted")).toEqual([
			{
				prompt: "/tdd Work on worker: the thing",
				resumeSessionId: null,
				harness: "claude-code",
			},
		]);
		expect(payloads(logged, "HarnessSessionAssigned")).toEqual([
			{ harnessSessionId: "fake-session-1", model: "fake-model" },
		]);
		expect(payloads(logged, "SessionEnded")[0]).toMatchObject({
			outcome: "finished",
			error: null,
			costUsd: 0.001,
			costSource: "reported",
		});
		expect(payloads(logged, "StepEnded")).toEqual([
			{
				outcome: "pass",
				outputs: {
					outcome: "pass",
					output: "Working on it.",
					summary: "Built it",
					visit: 1,
					session_id: "fake-session-1",
				},
				error: null,
			},
		]);

		// The state carries the same outputs, the visit and the chosen end.
		const [derived] = deriveSteps(foldRun(logged));
		expect(state.nodes.worker).toEqual(
			payloads(logged, "StepEnded")[0]?.outputs as Record<string, unknown>,
		);
		expect(state.visits).toEqual({ worker: 1 });
		// The log has the step list; the state does not keep it twice.
		expect(derived?.outcome).toBe("pass");
		expect("steps" in state).toBe(false);
		expect(held(state)).toBeNull();
		expect(state.ended).toEqual({
			status: "finished",
			nodeId: "worker",
			outcome: "pass",
			reason: null,
		});

		// The rows and the transcript.
		const [row] = await sandbox.db
			.select()
			.from(step)
			.where(eq(step.runId, h.runId));
		expect(row).toMatchObject({
			id: derived?.id,
			nodeId: "worker",
			nodeType: "agent",
			visit: 1,
			transcriptPath: started?.transcriptPath,
		});
		const sessions = await sandbox.db
			.select()
			.from(agentSession)
			.where(eq(agentSession.runId, h.runId));
		expect(sessions).toHaveLength(1);
		expect(sessions[0]).toMatchObject({
			stepId: derived?.id,
			harnessSessionId: "fake-session-1",
			prompt: "/tdd Work on worker: the thing",
		});
		expect(existsSync(started?.transcriptPath as string)).toBe(true);
		const transcript = await readTranscriptFile(
			started?.transcriptPath as string,
		);
		expect(transcript.map((e) => e.seq)).toEqual(
			transcript.map((_, i) => i + 1),
		);
		expect(transcript[0]?.event.type).toBe("session");
		expect(transcript.at(-1)?.event.type).toBe("finished");

		// The custom stream: the step, every transcript entry, the end.
		expect(events[0]).toEqual({
			type: "step-started",
			stepId: derived?.id as string,
			nodeId: "worker",
			visit: 1,
			reopened: false,
		});
		expect(events.filter((e) => e.type === "transcript")).toHaveLength(
			transcript.length,
		);
		expect(events.at(-1)).toEqual({
			type: "step-ended",
			stepId: derived?.id as string,
			nodeId: "worker",
			visit: 1,
			outcome: "pass",
		});
	});

	test("a failing step takes its retry edge until the max, then parks the run as failed", async () => {
		const harness = fakeHarness(reportingScript("fail", "Nope"));
		const { h, parked, state, next } = await walk(
			sandbox,
			flowOf(
				[agent("worker")],
				[
					{
						id: "retry",
						from: "worker",
						outcome: "fail",
						to: "worker",
						max: 2,
					},
				],
			),
			{ harness },
		);
		expect(harness.calls).toHaveLength(3);
		expect(state.visits).toEqual({ worker: 3 });
		expect(state.traversals).toEqual({ retry: 2 });
		expect(state.ended).toBeNull();
		expect(next).toEqual(["park__worker"]);

		const logged = await h.events();
		const steps = deriveSteps(foldRun(logged));
		expect(steps.map((s) => [s.visit, s.outcome])).toEqual([
			[1, "fail"],
			[2, "fail"],
			[3, "fail"],
		]);
		expect(payloads(logged, "EdgeTaken")).toEqual([
			{
				edgeId: "retry",
				from: "worker",
				to: "worker",
				outcome: "fail",
				scope: null,
			},
			{
				edgeId: "retry",
				from: "worker",
				to: "worker",
				outcome: "fail",
				scope: null,
			},
		]);
		expect(parked).toEqual([
			{
				kind: "parked",
				stepId: steps[2]?.id as string,
				nodeId: "worker",
				status: "failed",
				reason:
					'Node "worker" ended with "fail", but edge "retry" (worker → worker on fail, max 2) reached its max.',
				endReason: "_OTHER",
			},
		]);
		expect(held(state)).toMatchObject({
			kind: "parked",
			stepId: steps[2]?.id,
			nodeId: "worker",
			visit: 3,
			harnessSessionId: "fake-session-3",
			status: "failed",
		});
	});

	test("an outcome without an edge parks the run as failed, with today's reason", async () => {
		const harness = fakeHarness(reportingScript("needs-input", "Which?"));
		const { parked } = await walk(sandbox, flowOf([agent("worker")]), {
			harness,
		});
		expect(parked[0]).toMatchObject({
			kind: "parked",
			status: "failed",
			reason:
				'Node "worker" ended with "needs-input" and no edge leaves it on that outcome.',
		});
	});

	test("a step report with a spec: own outcomes and an output schema", async () => {
		const spec = {
			outcomes: [{ name: "ship", description: "Ready" }, { name: "hold" }],
			output: {
				type: "object",
				required: ["n"],
				properties: { n: { type: "number" } },
			},
		};
		const node = () => agent("worker", spec);

		const good = fakeHarness(reportingScript("ship", "Shipped", { n: 1 }));
		const { state, parked } = await walk(
			sandbox,
			flowOf({ start: "worker", nodes: [node()], edges: [] }),
			{ harness: good },
		);
		expect(good.calls[0]?.stepReport).toEqual(spec);
		expect(parked).toEqual([]);
		// An own outcome with no edge is a chosen end, with the walk's reason.
		expect(state.ended).toEqual({
			status: "finished",
			nodeId: "worker",
			outcome: "ship",
			reason: 'Ended at node "worker" with "ship".',
		});
		expect(state.nodes.worker).toMatchObject({
			outcome: "ship",
			summary: "Shipped",
			data: { n: 1 },
		});

		const bad = fakeHarness(reportingScript("ship", "Shipped", { n: "x" }));
		const { h: h2, ...second } = await walk(
			sandbox,
			flowOf({ start: "worker", nodes: [node()], edges: [] }),
			{ harness: bad },
		);
		expect(second.parked[0]).toMatchObject({
			kind: "parked",
			status: "failed",
		});
		expect((second.parked[0] as { reason: string }).reason).toContain(
			"does not match the output schema",
		);
		const [ended] = payloads(await h2.events(), "StepEnded");
		expect(ended).toMatchObject({ outcome: "error" });

		// The object sent as JSON text counts as the object.
		const asText = fakeHarness(
			reportingScript("ship", "Shipped", JSON.stringify({ n: 2 })),
		);
		const fourth = await walk(
			sandbox,
			flowOf({ start: "worker", nodes: [node()], edges: [] }),
			{ harness: asText },
		);
		expect(fourth.parked).toEqual([]);
		expect(fourth.state.nodes.worker).toMatchObject({ data: { n: 2 } });

		const silent = fakeHarness({ steps: [], outcome: { type: "finished" } });
		const third = await walk(
			sandbox,
			flowOf({ start: "worker", nodes: [node()], edges: [] }),
			{ harness: silent },
		);
		expect((third.parked[0] as { reason: string }).reason).toBe(
			'Node "worker" failed: The agent finished with no step report. This node needs one of its outcomes: ship, hold.',
		);
	});

	test("data that does not match an inferred schema warns, and the step goes on", async () => {
		const output = {
			type: "object",
			required: ["n"],
			properties: { n: { type: "number" } },
		};
		const harness = fakeHarness(reportingScript("pass", "Done", { n: "x" }));
		const { h, parked, state } = await walk(
			sandbox,
			flowOf([agent("worker", { output, outputInferred: true })]),
			{ harness },
		);
		expect(parked).toEqual([]);
		expect(state.nodes.worker).toMatchObject({
			outcome: "pass",
			data: { n: "x" },
		});
		const [warned] = payloads(await h.events(), "RunWarned");
		expect(warned).toMatchObject({ kind: "shape" });
		expect(warned?.message).toStartWith(
			"The agent's data does not match the output schema: data/n must be number.",
		);
	});

	test("a usage limit parks the run at the wait node; a wake on a new compile over the same saver continues the same step and session", async () => {
		const resetAt = now() + 60 * MINUTE;
		const harness = fakeHarness((_input: AgentSessionInput, call: number) =>
			call === 0
				? usageLimitScript(resetAt)
				: reportingScript("pass", "After the wait"),
		);
		const h = await startRun(sandbox, flowOf([agent("worker")]), { harness });
		const before = now();
		const first = await drive(h, { inputs: {} });
		const after = now();
		expect(first.next).toEqual(["wait__worker"]);
		const [stepRow] = deriveSteps(foldRun(await h.events()));
		const stepId = stepRow?.id as string;
		expect(first.parked).toEqual([
			{
				kind: "wait",
				stepId,
				nodeId: "worker",
				reason: "usage-limit",
				until: resetAt + MINUTE,
				message:
					"Usage limit: You've hit your limit. The step continues a minute after the reset.",
			},
		]);
		expect(held(first.state)).toEqual({
			kind: "wait",
			stepId,
			nodeId: "worker",
			visit: 1,
			reason: "usage-limit",
			until: resetAt + MINUTE,
			message:
				"Usage limit: You've hit your limit. The step continues a minute after the reset.",
			streak: { count: 1, since: expect.any(Number) },
			session: {
				harnessSessionId: "fake-session-1",
			},
		});
		expect(first.state.ended).toBeNull();
		expect(await h.types()).toEqual([
			"RunStarted",
			"StepStarted",
			"SessionStarted",
			"HarnessSessionAssigned",
			"SessionEnded",
			"WaitStarted",
		]);
		const [wait] = payloads(await h.events(), "WaitStarted");
		expect(wait).toMatchObject({
			reason: "usage-limit",
			until: resetAt + MINUTE,
		});
		expect(wait?.since).toBeGreaterThanOrEqual(before);
		expect(wait?.since).toBeLessThanOrEqual(after);
		expect(payloads(await h.events(), "SessionEnded")[0]).toMatchObject({
			outcome: "failed",
			errorKind: "usage-limit",
			resetAt,
		});
		// The step is open in the log, and its transcript says it waits.
		expect(stepRow?.endedAt).toBeNull();
		const transcript = await readTranscriptFile(
			stepRow?.transcriptPath as string,
		);
		expect(transcript.at(-1)?.event).toEqual({
			type: "wait",
			reason: "usage-limit",
			until: resetAt + MINUTE,
			message: wait?.message as string,
		});

		// The runner's wake: WaitEnded, then the resume value on a new compile.
		await h.log.append({
			type: "WaitEnded",
			runId: h.runId,
			stepId,
			payload: { early: false },
		});
		const second = await resume(h, { kind: "wake", early: false }, h.graph());
		expect(second.parked).toEqual([]);
		expect(second.state.ended?.status).toBe("finished");
		expect(held(second.state)).toBeNull();
		expect(second.state.visits).toEqual({ worker: 1 });
		expect(harness.calls).toHaveLength(2);
		expect(harness.calls[1]?.resumeSessionId).toBe("fake-session-1");
		expect(harness.calls[1]?.prompt).toBe(DEFAULT_RESUME_PROMPT);
		expect(second.events[0]).toMatchObject({
			type: "step-started",
			stepId,
			reopened: true,
		});

		expect(await h.types()).toEqual([
			"RunStarted",
			"StepStarted",
			"SessionStarted",
			"HarnessSessionAssigned",
			"SessionEnded",
			"WaitStarted",
			"WaitEnded",
			"SessionStarted",
			"HarnessSessionAssigned",
			"SessionEnded",
			"StepEnded",
		]);
		const logged = await h.events();
		expect(payloads(logged, "SessionStarted")[1]).toEqual({
			prompt: DEFAULT_RESUME_PROMPT,
			resumeSessionId: "fake-session-1",
			harness: "claude-code",
		});
		const [worker] = deriveSteps(foldRun(logged));
		expect(deriveSteps(foldRun(logged))).toHaveLength(1);
		expect(worker?.outcome).toBe("pass");
		expect(worker?.sessions.map((s) => s.ending?.outcome)).toEqual([
			"failed",
			"finished",
		]);
	});

	test("a new session learns its CLI tools after the prompt; the log and a continued session do not", async () => {
		const harness = fakeHarness((_input: AgentSessionInput, call: number) =>
			call === 0 ? usageLimitScript() : reportingScript("pass"),
		);
		const h = await startRun(
			sandbox,
			flowOf([agent("worker", { clis: ["acli"] })]),
			{ harness },
		);
		const asked: string[][] = [];
		h.local.cliTools = {
			...cliToolsOf([]),
			guides: async (names) => {
				asked.push([...names]);
				return names.map((name) => ({
					name,
					description: "Jira issues",
					help: "Usage: acli <command>",
				}));
			},
		};
		await drive(h, { inputs: {} });
		expect(asked).toEqual([["acli"]]);
		const first = harness.calls[0]?.prompt ?? "";
		expect(first.startsWith("Work on worker: \n\n## CLI tools")).toBe(true);
		expect(first).toContain("### acli\n\nJira issues");
		expect(first).toContain("```text\nUsage: acli <command>\n```");
		expect(
			payloads(await h.events(), "SessionStarted").map((p) => p.prompt),
		).toEqual(["Work on worker: "]);

		await h.log.append({
			type: "WaitEnded",
			runId: h.runId,
			stepId: deriveSteps(foldRun(await h.events()))[0]?.id as string,
			payload: { early: true, by: "person", prompt: "Go on." },
		});
		await resume(h, { kind: "wake", early: true });
		expect(harness.calls[1]?.prompt).toBe("Go on.");
		expect(asked).toHaveLength(1);
	});

	test("plan mode runs no command: the session gets no CLI tools", async () => {
		const harness = fakeHarness(() => reportingScript("pass"));
		const h = await startRun(
			sandbox,
			flowOf([agent("worker", { clis: ["acli"], permissionMode: "plan" })]),
			{ harness },
		);
		h.local.cliTools = {
			...cliToolsOf([]),
			guides: async () => {
				throw new Error("not asked in plan mode");
			},
		};
		await drive(h, { inputs: {} });
		expect(harness.calls[0]?.prompt).toBe("Work on worker: ");
	});

	test("a stop that lands between the wake and the node's entry ends the continued step stopped, with its session; a resume reopens it", async () => {
		const harness = fakeHarness((_input: AgentSessionInput, call: number) =>
			call === 0 ? usageLimitScript() : reportingScript("pass"),
		);
		const options: { harness: AgentHarness; signal?: AbortSignal } = {
			harness,
		};
		const h = await startRun(sandbox, flowOf([agent("worker")]), options);
		const first = await drive(h, { inputs: {} });
		expect(first.next).toEqual(["wait__worker"]);
		const stepId = deriveSteps(foldRun(await h.events()))[0]?.id as string;

		// The runner's wake appended WaitEnded; a person pressed Stop in the
		// moment before the Agent node's entry. The step is in the log, so it
		// must end there, not stay open under a stopped run.
		await h.log.append({
			type: "WaitEnded",
			runId: h.runId,
			stepId,
			payload: { early: false },
		});
		const stopped = new AbortController();
		stopped.abort();
		options.signal = stopped.signal;
		const second = await resume(h, { kind: "wake", early: false });
		expect(second.parked).toEqual([
			{
				kind: "parked",
				stepId,
				nodeId: "worker",
				status: "stopped",
				reason: null,
				endReason: "stopped_by_person",
			},
		]);
		expect(held(second.state)).toMatchObject({
			kind: "parked",
			stepId,
			visit: 1,
			harnessSessionId: "fake-session-1",
		});
		// No harness call: the session was aborted as it was recorded.
		expect(harness.calls).toHaveLength(1);
		expect((await h.types()).slice(-3)).toEqual([
			"SessionStarted",
			"SessionEnded",
			"StepEnded",
		]);
		const logged = await h.events();
		expect(payloads(logged, "SessionEnded")[1]).toMatchObject({
			outcome: "stopped",
			errorKind: "aborted",
		});
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "stopped",
			error: null,
		});
		expect(deriveSteps(foldRun(logged))).toHaveLength(1);
		expect(deriveSteps(foldRun(logged))[0]?.outcome).toBe("stopped");

		// The person resumes: the same step and harness session go on.
		options.signal = new AbortController().signal;
		await h.log.append({
			type: "RunResumed",
			runId: h.runId,
			payload: { nodeId: "worker", stepId, prompt: "go on", by: "person" },
		});
		const third = await resume(h, { kind: "resume" });
		expect(third.parked).toEqual([]);
		expect(third.state.ended?.status).toBe("finished");
		expect(harness.calls).toHaveLength(2);
		expect(harness.calls[1]).toMatchObject({
			prompt: "go on",
			resumeSessionId: "fake-session-1",
		});
		const after = deriveSteps(foldRun(await h.events()));
		expect(after).toHaveLength(1);
		expect(after[0]).toMatchObject({ id: stepId, visit: 1, outcome: "pass" });
		expect(await h.types()).toContain("StepReopened");
	});

	test("a parked failure resumed with a prompt reopens the step in a new session of the same harness session", async () => {
		const harness = fakeHarness((_input: AgentSessionInput, call: number) =>
			call === 0 ? failingScript("boom") : reportingScript("pass", "Fixed"),
		);
		const { h, ...first } = await walk(sandbox, flowOf([agent("worker")]), {
			harness,
		});
		const [stepRow] = deriveSteps(foldRun(await h.events()));
		const stepId = stepRow?.id as string;
		expect(first.next).toEqual(["park__worker"]);
		expect(first.parked).toEqual([
			{
				kind: "parked",
				stepId,
				nodeId: "worker",
				status: "failed",
				reason: 'Node "worker" failed: boom',
				endReason: "_OTHER",
			},
		]);
		expect(payloads(await h.events(), "SessionEnded")[0]).toMatchObject({
			outcome: "failed",
			error: "boom",
			errorKind: "harness",
		});
		expect(payloads(await h.events(), "StepEnded")[0]).toMatchObject({
			outcome: "error",
			error: "boom",
		});

		// The engine appends RunResumed, then resumes the thread with the prompt.
		await h.log.append({
			type: "RunResumed",
			runId: h.runId,
			payload: {
				nodeId: "worker",
				stepId,
				prompt: "Also add tests",
				scope: null,
				by: "person",
			},
		});
		const second = await resume(h, { kind: "resume" });
		expect(second.parked).toEqual([]);
		expect(second.state.ended?.status).toBe("finished");
		expect(second.state.visits).toEqual({ worker: 1 });
		expect(harness.calls).toHaveLength(2);
		expect(harness.calls[1]?.resumeSessionId).toBe("fake-session-1");
		expect(harness.calls[1]?.prompt).toBe("Also add tests");

		expect(await h.types()).toEqual([
			"RunStarted",
			"StepStarted",
			"SessionStarted",
			"HarnessSessionAssigned",
			"SessionEnded",
			"StepEnded",
			"RunResumed",
			"StepReopened",
			"SessionStarted",
			"HarnessSessionAssigned",
			"SessionEnded",
			"StepEnded",
		]);
		const logged = await h.events();
		expect(payloads(logged, "StepReopened")).toEqual([
			// Every Agent step has the run policy's idle limit.
			{ prompt: "Also add tests", idleMs: 15 * MINUTE },
		]);
		expect(logged.find((e) => e.type === "StepReopened")?.stepId).toBe(stepId);
		expect(payloads(logged, "SessionStarted")[1]).toEqual({
			prompt: "Also add tests",
			resumeSessionId: "fake-session-1",
			harness: "claude-code",
		});
		const steps = deriveSteps(foldRun(logged));
		expect(steps).toHaveLength(1);
		expect(steps[0]?.outcome).toBe("pass");
		expect(steps[0]?.sessions.map((s) => s.ending?.outcome)).toEqual([
			"failed",
			"finished",
		]);
		expect(payloads(logged, "StepEnded")[1]).toMatchObject({
			outcome: "pass",
			outputs: { summary: "Fixed", session_id: "fake-session-1", visit: 1 },
		});
	});

	test("a resume the harness cannot go on with starts a new session with the node's prompt", async () => {
		// The first session fails before its first turn; Claude Code then has
		// no conversation for its id, and the resume fails at once too.
		const noTurn = (message: string) => ({
			steps: [],
			outcome: { type: "error" as const, kind: "harness" as const, message },
		});
		const harness = fakeHarness((_input: AgentSessionInput, call: number) =>
			call === 0
				? noTurn("withSandbox is not defined")
				: call === 1
					? noTurn("No conversation found with session ID: fake-session-1")
					: reportingScript("pass", "Fixed"),
		);
		const { h } = await walk(sandbox, flowOf([agent("worker")]), { harness });
		const [stepRow] = deriveSteps(foldRun(await h.events()));
		await h.log.append({
			type: "RunResumed",
			runId: h.runId,
			payload: {
				nodeId: "worker",
				stepId: stepRow?.id as string,
				prompt: "Also add tests",
				scope: null,
				by: "person",
			},
		});
		const second = await resume(h, { kind: "resume" });
		expect(second.state.ended?.status).toBe("finished");
		const own = harness.calls[0]?.prompt ?? "";
		expect(
			harness.calls.map((c) => [c.prompt, c.resumeSessionId ?? null]),
		).toEqual([
			[own, null],
			["Also add tests", "fake-session-1"],
			[`${own}\n\nAlso add tests`, null],
		]);
		const steps = deriveSteps(foldRun(await h.events()));
		expect(steps).toHaveLength(1);
		expect(steps[0]?.outcome).toBe("pass");
		expect(steps[0]?.sessions.map((s) => s.ending?.outcome)).toEqual([
			"failed",
			"failed",
			"finished",
		]);
	});

	test("a resume that fails after a turn does not start over", async () => {
		const harness = fakeHarness((_input: AgentSessionInput, call: number) =>
			call === 0 ? failingScript("boom") : failingScript("boom again"),
		);
		const { h } = await walk(sandbox, flowOf([agent("worker")]), { harness });
		const [stepRow] = deriveSteps(foldRun(await h.events()));
		await h.log.append({
			type: "RunResumed",
			runId: h.runId,
			payload: {
				nodeId: "worker",
				stepId: stepRow?.id as string,
				prompt: null,
				scope: null,
				by: "person",
			},
		});
		await resume(h, { kind: "resume" });
		expect(harness.calls.map((c) => c.resumeSessionId ?? null)).toEqual([
			null,
			"fake-session-1",
		]);
	});

	test("a parked step without a harness session resumes as a new visit", async () => {
		const harness = fakeHarness(reportingScript("pass"));
		const h = await startRun(sandbox, flowOf([agent("worker")]), { harness });
		h.local.harnesses = {};
		const first = await drive(h, { inputs: {} });
		expect(first.parked[0]).toMatchObject({
			kind: "parked",
			status: "failed",
			reason:
				'Node "worker" failed: No Claude Code harness is added. Add it under Agents.',
		});
		h.local.harnesses = { "claude-code": harness };
		const second = await resume(h, { kind: "resume" });
		expect(second.state.ended?.status).toBe("finished");
		expect(harness.calls[0]?.resumeSessionId).toBeUndefined();
		expect(deriveSteps(foldRun(await h.events())).map((s) => s.visit)).toEqual([
			1, 2,
		]);
		expect(await h.types()).not.toContain("StepReopened");
	});

	test("session: resume continues the node's last harness session on its next visit", async () => {
		const harness = fakeHarness((_input: AgentSessionInput, call: number) =>
			call === 0 ? reportingScript("fail") : reportingScript("pass"),
		);
		const { h, state } = await walk(
			sandbox,
			flowOf(
				[agent("worker", { session: "resume" })],
				[
					{
						id: "again",
						from: "worker",
						outcome: "fail",
						to: "worker",
						max: 1,
					},
				],
			),
			{ harness },
		);
		expect(state.ended?.status).toBe("finished");
		expect(
			harness.calls.map((c) => [c.prompt, c.resumeSessionId ?? null]),
		).toEqual([
			["Work on worker: ", null],
			["Work on worker: ", "fake-session-1"],
		]);
		expect(deriveSteps(foldRun(await h.events())).map((s) => s.visit)).toEqual([
			1, 2,
		]);
	});

	test("a stop while the session runs ends the step stopped and parks the run", async () => {
		const controller = new AbortController();
		const harness = fakeHarness({
			steps: [
				{ type: "text", text: "working" },
				{ type: "wait", ms: 10_000 },
			],
		});
		const h = await startRun(sandbox, flowOf([agent("worker")]), {
			harness,
			signal: controller.signal,
		});
		setTimeout(() => controller.abort(), 100);
		const { parked, state } = await drive(h, { inputs: {} });
		expect(parked).toEqual([
			{
				kind: "parked",
				stepId: held(state)?.stepId as string,
				nodeId: "worker",
				status: "stopped",
				reason: null,
				endReason: "stopped_by_person",
			},
		]);
		const logged = await h.events();
		expect(payloads(logged, "SessionEnded")[0]).toMatchObject({
			outcome: "stopped",
			errorKind: "aborted",
		});
		expect(payloads(logged, "StepEnded")[0]).toMatchObject({
			outcome: "stopped",
			error: null,
		});
	});

	test("a stop while the session is recorded ends the step after the session's cleanup: the knowledge view is gone", async () => {
		const { knowledge, folder } = testKnowledge(sandbox);
		await mkdir(join(folder("project-1"), "books"), { recursive: true });
		await writeFile(join(folder("project-1"), "books", "a.md"), "# A\n");
		const order: string[] = [];
		const stop = new AbortController();
		/** The step ended its session: it logged `SessionEnded`. */
		const sessionEnded = Promise.withResolvers<void>();
		let view: string | undefined;
		const harness = fakeHarness(reportingScript("pass"));
		const h = await startRun(
			sandbox,
			flowOf([agent("reader", { knowledge: ["./books/"] })]),
			{
				harness,
				signal: stop.signal,
				knowledge: {
					...knowledge,
					async forSession(request, at) {
						const known = await knowledge.forSession(request, at);
						view = known.contribution.env?.NS_KNOWLEDGE;
						// The stop comes before the step has recorded its session.
						stop.abort();
						return {
							...known,
							async done() {
								// A cleanup that takes a while: until the step logged its
								// end, or for some turns of the event loop.
								await Promise.race([sessionEnded.promise, turns(50)]);
								await known.done();
								order.push("cleanup");
							},
						};
					},
				},
			},
		);
		const append = h.log.append.bind(h.log);
		h.log.append = async (input, writes) => {
			const appended = await append(input, writes);
			if (input.type === "SessionEnded") {
				order.push("SessionEnded");
				sessionEnded.resolve();
			}
			return appended;
		};
		await drive(h, { inputs: {} });
		expect(harness.calls).toEqual([]);
		expect(order).toEqual(["cleanup", "SessionEnded"]);
		expect(view).toBeString();
		expect(existsSync(view as string)).toBe(false);
		expect(payloads(await h.events(), "SessionEnded")[0]).toMatchObject({
			outcome: "stopped",
			errorKind: "aborted",
		});
	});

	test("after a daemon death, the node re-runs and continues the step the log has, with the resume's prompt", async () => {
		const harness = fakeHarness(reportingScript("pass", "Recovered"));
		const h = await startRun(sandbox, flowOf([agent("worker")]), { harness });
		// The last daemon started the step and its session, then died before
		// the node committed; recovery closed both as interrupted, and the
		// engine appended RunResumed with the daemon's prompt before invoke(null).
		const stepId = "dead-step";
		await sandbox.db.insert(step).values({
			id: stepId,
			spaceId: sandbox.spaceId,
			runId: h.runId,
			nodeId: "worker",
			nodeType: "agent",
			visit: 1,
			transcriptPath: `${sandbox.dataDir}/transcripts/${h.runId}/${stepId}.ndjson`,
		});
		await h.log.append({
			type: "StepStarted",
			runId: h.runId,
			stepId,
			payload: {
				nodeId: "worker",
				nodeType: "agent",
				visit: 1,
				transcriptPath: `${sandbox.dataDir}/transcripts/${h.runId}/${stepId}.ndjson`,
				logPath: null,
				scope: null,
			},
		});
		await h.log.append({
			type: "SessionStarted",
			runId: h.runId,
			stepId,
			sessionId: "dead-session",
			payload: {
				prompt: "Work on worker: ",
				resumeSessionId: null,
				harness: "claude-code",
			},
		});
		await h.log.append({
			type: "HarnessSessionAssigned",
			runId: h.runId,
			stepId,
			sessionId: "dead-session",
			payload: { harnessSessionId: "harness-0", model: null },
		});
		const interrupted = {
			error: "Night Shift stopped while this ran.",
			errorKind: null,
			usage: null,
			costUsd: null,
			resetAt: null,
		};
		await h.log.append({
			type: "SessionEnded",
			runId: h.runId,
			stepId,
			sessionId: "dead-session",
			payload: { outcome: "interrupted", ...interrupted },
		});
		await h.log.append({
			type: "StepEnded",
			runId: h.runId,
			stepId,
			payload: {
				outcome: "interrupted",
				outputs: { outcome: "interrupted", visit: 1 },
				error: interrupted.error,
			},
		});
		await h.log.append({
			type: "RunResumed",
			runId: h.runId,
			payload: {
				nodeId: "worker",
				stepId,
				prompt: "Night Shift stopped while you worked on this. Continue.",
				scope: null,
				by: "daemon",
				reason: "Night Shift restarted.",
			},
		});

		const { state, parked } = await drive(h, { inputs: {} });
		expect(parked).toEqual([]);
		expect(state.ended?.status).toBe("finished");
		expect(state.visits).toEqual({ worker: 1 });
		expect(harness.calls).toHaveLength(1);
		expect(harness.calls[0]?.resumeSessionId).toBe("harness-0");
		expect(harness.calls[0]?.prompt).toBe(
			"Night Shift stopped while you worked on this. Continue.",
		);
		const logged = await h.events();
		expect(logged.slice(-5).map((e) => e.type)).toEqual([
			"StepReopened",
			"SessionStarted",
			"HarnessSessionAssigned",
			"SessionEnded",
			"StepEnded",
		]);
		expect(logged.find((e) => e.type === "StepReopened")?.stepId).toBe(stepId);
		expect(deriveSteps(foldRun(logged))).toHaveLength(1);
		expect(deriveSteps(foldRun(logged))[0]?.outcome).toBe("pass");
	});
});

describe("an Agent that asks a person", () => {
	/** Asks first, then passes with the answer. */
	const asking = () =>
		fakeHarness((_input, call) =>
			call === 0
				? reportingScript("needs-input", "Which database should I use?")
				: reportingScript("pass", "Built it on Postgres."),
		);
	const askFlow = (extra: Record<string, unknown> = {}) =>
		flowOf([agent("worker", { ask: "person", ...extra })]);

	test("needs-input opens a Gate on the open step; the answer reopens it and the session goes on with the note", async () => {
		const harness = asking();
		const { h, ...first } = await walk(sandbox, askFlow(), {
			harness,
			inputs: { task: "x" },
		});
		const [own] = deriveSteps(foldRun(await h.events()));
		const stepId = own?.id as string;
		const question = "Which database should I use?\n\nWorking on it.";
		expect(first.next).toEqual(["ask__worker"]);
		expect(first.parked).toEqual([
			{
				kind: "gate",
				stepId,
				nodeId: "worker",
				question,
				choices: [...ASK_CHOICES],
			},
		]);
		// The agent may report needs-input, and learns where its questions go.
		expect(harness.calls[0]?.stepReport).toEqual({
			outcomes: [
				{ name: "pass", description: "The task is done." },
				{ name: "fail", description: "The task is not done." },
				{
					name: "needs-input",
					description:
						"You need a person to answer before you can go on. Put your questions in your final message.",
				},
			],
			ask: { outcome: "needs-input", choices: ["answer", "stop"] },
		});
		const asked = await h.events();
		expect(own).toMatchObject({ endedAt: null, outcome: null });
		expect(payloads(asked, "GateOpened")).toEqual([
			{ question, choices: [...ASK_CHOICES] },
		]);
		expect(foldRun(asked).gate).toMatchObject({
			stepId,
			nodeId: "worker",
		});
		expect(payloads(asked, "StepEnded")).toEqual([]);

		const second = await resume(
			h,
			{ kind: "gate", choice: "answer", note: "Use Postgres." },
			h.graph(),
		);
		expect(second.parked).toEqual([]);
		expect(second.state.ended?.nodeId).toBe("worker");
		expect(harness.calls[1]).toMatchObject({
			prompt: "Use Postgres.",
			resumeSessionId: "fake-session-1",
		});
		const after = await h.events();
		expect(deriveSteps(foldRun(after))).toHaveLength(1);
		expect(payloads(after, "StepReopened")).toEqual([
			// Every Agent step has the run policy's idle limit.
			{ prompt: "Use Postgres.", idleMs: 15 * MINUTE },
		]);
		expect(foldRun(after).gate).toBeNull();
		expect(payloads(after, "StepEnded")).toEqual([
			{
				outcome: "pass",
				outputs: expect.objectContaining({
					outcome: "pass",
					summary: "Built it on Postgres.",
					note: "Use Postgres.",
				}),
				error: null,
			},
		]);
		const transcript = await readTranscriptFile(own?.transcriptPath as string);
		expect(
			transcript
				.map((e) => e.event)
				.filter((e) => e.type === "gate-open" || e.type === "gate-resolved"),
		).toEqual([
			{ type: "gate-open", question, choices: [...ASK_CHOICES] },
			{ type: "gate-resolved", choice: "answer", note: "Use Postgres." },
		]);
	});

	test("stop ends the step fail with what the agent said and the note", async () => {
		const harness = asking();
		const { h } = await walk(sandbox, askFlow(), {
			harness,
			inputs: { task: "x" },
		});
		const second = await resume(
			h,
			{ kind: "gate", choice: "stop", note: "Not now." },
			h.graph(),
		);
		expect(harness.calls).toHaveLength(1);
		expect(second.parked[0]).toMatchObject({
			kind: "parked",
			status: "failed",
		});
		expect(payloads(await h.events(), "StepEnded")).toEqual([
			{
				outcome: "fail",
				outputs: expect.objectContaining({
					outcome: "fail",
					summary: "Which database should I use?",
					note: "Not now.",
				}),
				error: null,
			},
		]);
	});

	test("with own outcomes the agent may report needs-input too", async () => {
		const harness = asking();
		const first = await walk(
			sandbox,
			askFlow({ outcomes: [{ name: "built" }, { name: "needs-input" }] }),
			{ harness, inputs: { task: "x" } },
		);
		expect(first.next).toEqual(["ask__worker"]);
		expect(harness.calls[0]?.stepReport).toEqual({
			outcomes: [
				{ name: "built" },
				{
					name: "needs-input",
					description:
						"You need a person to answer before you can go on. Put your questions in your final message.",
				},
			],
			ask: { outcome: "needs-input", choices: ["answer", "stop"] },
		});
	});

	test("a person resumes a run stopped at the Gate: the session goes on with the resume's prompt", async () => {
		const harness = asking();
		const { h } = await walk(sandbox, askFlow(), {
			harness,
			inputs: { task: "x" },
		});
		const [own] = deriveSteps(foldRun(await h.events()));
		const stepId = own?.id as string;
		// What the runner and the engine append for a stop and a resume.
		await h.log.append({ type: "StopRequested", runId: h.runId, payload: {} });
		await h.log.append({
			type: "StepEnded",
			runId: h.runId,
			stepId,
			payload: {
				outcome: "stopped",
				outputs: { outcome: "stopped", visit: 1 },
				error: null,
			},
		});
		await h.log.append({
			type: "RunEnded",
			runId: h.runId,
			payload: {
				status: "stopped",
				reason: null,
				endReason: "stopped_by_person",
			},
		});
		await h.log.append({
			type: "RunResumed",
			runId: h.runId,
			payload: {
				nodeId: "worker",
				stepId,
				prompt: "Pick one yourself.",
				by: "person",
			},
		});
		const second = await resume(h, { kind: "reopen" }, h.graph());
		expect(second.state.ended?.nodeId).toBe("worker");
		expect(harness.calls[1]).toMatchObject({
			prompt: "Pick one yourself.",
			resumeSessionId: "fake-session-1",
		});
		expect(payloads(await h.events(), "StepReopened")).toEqual([
			// Every Agent step has the run policy's idle limit.
			{ prompt: "Pick one yourself.", idleMs: 15 * MINUTE },
		]);
	});
});
