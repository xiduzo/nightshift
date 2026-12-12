import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fakeHarness } from "@nightshift/agents/testing";
import {
	type AgentNode,
	type CommandNode,
	type DecisionNode,
	FLOW_VERSION,
	type Flow,
	type FlowNode,
} from "@nightshift/flows";
import { NIGHT_SHIFT } from "../../src/contract";
import type { Engine } from "../../src/engine";
import { seedFlows } from "../../src/testing/seed-flows";
import {
	createSandbox,
	mustGit,
	type Sandbox,
	waitFor,
	withDevice,
} from "../../src/testing/test-support";
import { createEngine } from "../../src/wire";

const SIX = ["one", "two", "three", "four", "five", "six"];

const agent = (id: string, prompt = `Do ${id}`): AgentNode => ({
	id,
	type: "agent",
	position: { x: 0, y: 0 },
	prompt,
	harness: "claude-code",
	model: "sonnet",
	permissionMode: "acceptEdits",
	session: "fresh",
});

const check = (id: string): DecisionNode => ({
	id,
	type: "decision",
	position: { x: 0, y: 0 },
	prompt: "",
	options: [{ name: "pass" }],
	by: "rule",
});

const line = (nodes: FlowNode[]): Flow => ({
	version: FLOW_VERSION,
	inputs: [],
	outputs: [],
	start: nodes[0]?.id ?? "",
	nodes,
	edges: nodes.slice(1).map((node, i) => ({
		id: `e${i}`,
		from: nodes[i]?.id ?? "",
		outcome: "pass",
		to: node.id,
	})),
});

const reports = (summary: string) => ({
	steps: [{ type: "report" as const, outcome: "pass" as const, summary }],
	outcome: {
		type: "finished" as const,
		usage: { inputTokens: 100, outputTokens: 20, costUsd: 0.5 },
	},
	delayMs: 0,
});

const breaks = {
	steps: [{ type: "text" as const, text: "Starting." }],
	outcome: {
		type: "error" as const,
		kind: "harness" as const,
		message: "It broke.",
	},
	delayMs: 0,
};

describe("a run that starts again with the newest flow", () => {
	let sandbox: Sandbox;
	let engines: Engine[];
	beforeEach(async () => {
		sandbox = await createSandbox();
		engines = [];
	});
	afterEach(async () => {
		for (const engine of engines) await engine.dispose();
		await sandbox.cleanup();
	});

	function daemon() {
		const harness = fakeHarness((input) =>
			input.prompt.includes("Do five\n") || input.prompt.endsWith("Do five")
				? breaks
				: reports(`Did: ${input.prompt.split("\n")[0]}`),
		);
		const engine = createEngine(
			withDevice({
				db: sandbox.db,
				harnesses: { "claude-code": harness },
				deviceId: sandbox.deviceId,
				dataDir: sandbox.dataDir,
				scheduler: false,
			}),
		);
		engines.push(engine);
		return { space: engine.space(sandbox.spaceId, NIGHT_SHIFT), harness };
	}

	const ended = (space: ReturnType<typeof daemon>["space"], runId: string) =>
		waitFor(async () => {
			const run = await space.getRun(runId);
			return run.status === "running" ? null : run;
		});

	const sixSteps = (five: string) =>
		line([...SIX.slice(0, 4).map(check), agent("five", five), agent("six")]);

	test("of 6 steps where step 5 failed keeps 4 steps and runs 2, after the author changed step 5", async () => {
		const { space, harness } = daemon();
		const { id: projectId } = await space.addProject({
			repoPath: sandbox.repoPath,
		});
		await seedFlows(space, projectId, { night: sixSteps("Do five") });
		const first = await space.startRun({ projectId, flowName: "night" });
		const failed = await ended(space, first.id);
		expect(failed.status).toBe("failed");
		expect(failed.steps.map((s) => [s.nodeId, s.outcome])).toEqual([
			["one", "pass"],
			["two", "pass"],
			["three", "pass"],
			["four", "pass"],
			["five", "error"],
		]);
		expect(harness.calls).toHaveLength(1);

		await seedFlows(space, projectId, { night: sixSteps("Do five well") });
		expect(await space.previewRunAgain(first.id)).toEqual({
			kept: 4,
			resumesAt: ["five"],
			why: '"five" is not the same in the newest flow.',
		});
		const started = await space.startRunAgain(first.id);
		const again = await ended(space, started.id);

		expect(again.status).toBe("finished");
		expect(again.id).not.toBe(first.id);
		expect(again.keptFrom).toEqual({
			runId: first.id,
			endedAt: failed.endedAt as number,
			steps: ["one", "two", "three", "four"],
		});
		expect(
			again.steps.map((s) => [
				s.nodeId,
				s.outcome,
				s.keptFrom?.runId ?? null,
				s.sessions.length,
			]),
		).toEqual([
			["one", "pass", first.id, 0],
			["two", "pass", first.id, 0],
			["three", "pass", first.id, 0],
			["four", "pass", first.id, 0],
			["five", "pass", null, 1],
			["six", "pass", null, 1],
		]);
		expect(again.steps[0]?.keptFrom?.stepId).toBe(failed.steps[0]?.id);
		expect(again.costUsd).toBe(1);
		expect(harness.calls).toHaveLength(3);
		expect((await space.getRun(first.id)).status).toBe("failed");
		expect((await space.getRun(first.id)).steps).toHaveLength(5);
	});

	test("runs a step again that only wrote a file that git ignores, so the new run has the file", async () => {
		await writeFile(join(sandbox.repoPath, ".gitignore"), "*.cache\n");
		await mustGit(sandbox.repoPath, ["add", ".gitignore"]);
		await mustGit(sandbox.repoPath, [
			"-c",
			"user.name=Test",
			"-c",
			"user.email=test@example.com",
			"commit",
			"-q",
			"-m",
			"ignore",
		]);
		const install: CommandNode = {
			id: "install",
			type: "command",
			position: { x: 0, y: 0 },
			command: "echo installed > deps.cache",
			stdout: "text",
		};
		const { space } = daemon();
		const { id: projectId } = await space.addProject({
			repoPath: sandbox.repoPath,
		});
		const flow = line([check("one"), install, agent("five")]);
		await seedFlows(space, projectId, { night: flow });
		const first = await space.startRun({ projectId, flowName: "night" });
		const failed = await ended(space, first.id);
		expect(failed.steps.map((s) => [s.nodeId, s.outcome])).toEqual([
			["one", "pass"],
			["install", "pass"],
			["five", "error"],
		]);

		expect(await space.previewRunAgain(first.id)).toEqual({
			kept: 1,
			resumesAt: ["install"],
			why: '"install" can change the files of the project, so it runs again.',
		});
		const started = await space.startRunAgain(first.id);
		const again = await ended(space, started.id);

		expect(
			again.steps.map((s) => [s.nodeId, s.keptFrom !== undefined]),
		).toEqual([
			["one", true],
			["install", false],
			["five", false],
		]);
		expect(again.worktreePath).not.toBe(failed.worktreePath);
		const written = await stat(join(again.worktreePath, "deps.cache"));
		expect(written.isFile()).toBe(true);
	});

	test("runs a step again that failed, and does not say that no step is left", async () => {
		const rows: FlowNode = {
			id: "rows",
			type: "convert",
			position: { x: 0, y: 0 },
			from: "json",
			to: "markdown-table",
			value: "{not json",
		};
		const { space, harness } = daemon();
		const { id: projectId } = await space.addProject({
			repoPath: sandbox.repoPath,
		});
		const flow = line([check("one"), rows, agent("work")]);
		await seedFlows(space, projectId, { night: flow });
		const first = await space.startRun({ projectId, flowName: "night" });
		const failed = await ended(space, first.id);
		expect(failed.status).toBe("failed");
		expect(failed.steps.map((s) => [s.nodeId, s.outcome])).toEqual([
			["one", "pass"],
			["rows", "fail"],
		]);

		expect(await space.previewRunAgain(first.id)).toEqual({
			kept: 1,
			resumesAt: ["rows"],
			why: '"rows" ended on "fail" in that run, so it runs again.',
		});
		const started = await space.startRunAgain(first.id);
		const again = await ended(space, started.id);

		expect(
			again.steps.map((s) => [s.nodeId, s.outcome, s.keptFrom !== undefined]),
		).toEqual([
			["one", "pass", true],
			["rows", "fail", false],
		]);
		expect(again.steps[1]?.error).toBe(failed.steps[1]?.error ?? null);
		expect(harness.calls).toHaveLength(0);
	});

	test("runs an agent step again that finished and changed no file, and each step after it", async () => {
		const { space, harness } = daemon();
		const { id: projectId } = await space.addProject({
			repoPath: sandbox.repoPath,
		});
		const flow = line([
			check("one"),
			agent("two"),
			check("three"),
			agent("five"),
		]);
		await seedFlows(space, projectId, { night: flow });
		const first = await space.startRun({ projectId, flowName: "night" });
		expect((await ended(space, first.id)).status).toBe("failed");

		const started = await space.startRunAgain(first.id);
		const again = await ended(space, started.id);

		expect(
			again.steps.map((s) => [s.nodeId, s.keptFrom !== undefined]),
		).toEqual([
			["one", true],
			["two", false],
			["three", false],
			["five", false],
		]);
		expect(harness.calls).toHaveLength(4);
	});
});
