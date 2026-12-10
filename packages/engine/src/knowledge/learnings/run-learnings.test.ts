import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fakeHarness } from "@nightshift/agents/testing";
import {
	type CommandNode,
	type DecisionNode,
	FLOW_VERSION,
	type Flow,
	type FlowEdge,
	PROPOSED_LEARNINGS_DIR,
} from "@nightshift/flows";
import { NIGHT_SHIFT } from "../../contract";
import type { Engine } from "../../engine";
import type { RunLog } from "../../log/run-log/run-log";
import { transcriptLines } from "../../read/transcript-lines";
import { testKnowledge } from "../../testing/knowledge";
import { testRunLog } from "../../testing/run-log";
import { createTestEngine } from "../../testing/test-engine";
import {
	createSandbox,
	expectRunLogsInSync,
	type Sandbox,
	waitFor,
	withDevice,
} from "../../testing/test-support";
import type { AskLearner } from "./application/ports";

let sandbox: Sandbox;
let runLogs: RunLog[];
let stops: (() => void)[];
beforeEach(async () => {
	sandbox = await createSandbox();
	runLogs = [];
	stops = [];
});
afterEach(async () => {
	for (const stop of stops) stop();
	try {
		await expectRunLogsInSync(sandbox.db, runLogs);
	} finally {
		await sandbox.cleanup();
	}
});

function command(id: string, cmd: string): CommandNode {
	return {
		id,
		type: "command",
		position: { x: 0, y: 0 },
		command: cmd,
		stdout: "text",
	};
}

const approve: DecisionNode = {
	id: "approve",
	type: "decision",
	label: "Approve the release",
	position: { x: 0, y: 0 },
	prompt: "Ship it?",
	options: [{ name: "yes" }, { name: "no" }],
	by: "person",
	decider: "typesafe",
};

function flowOf(nodes: Flow["nodes"], edges: FlowEdge[] = []): Flow {
	return {
		version: FLOW_VERSION,
		inputs: [],
		outputs: [],
		start: nodes[0]?.id ?? "",
		nodes,
		edges,
	};
}

function setup(
	answer: string[],
	flows: Record<string, { json: unknown }> = {},
) {
	const runLog = testRunLog(sandbox.db, {
		walkerId: sandbox.deviceId,
		dataDir: sandbox.dataDir,
	});
	runLogs.push(runLog);
	const engine: Engine = createTestEngine(
		withDevice({
			db: sandbox.db,
			harnesses: { "claude-code": fakeHarness() },
			deviceId: sandbox.deviceId,
			dataDir: sandbox.dataDir,
		}),
		{ runLog },
	);
	const knowledge = testKnowledge(sandbox, {
		flows: { flows: async () => flows },
	});
	stops.push(() => knowledge.close());
	const asked: Parameters<AskLearner>[0][] = [];
	const learnings = knowledge.knowledge.followRuns({
		runs: engine,
		learn: async (input) => {
			asked.push(input);
			return answer.map((text) => ({ text }));
		},
		lines: transcriptLines,
		compareNotes: engine.dashboard.readNoteEffects,
	});
	stops.push(learnings.follow());
	return { engine, knowledge, learnings, asked };
}

async function ended(
	engine: Engine,
	runId: string,
	status = "finished",
): Promise<void> {
	await waitFor(
		async () =>
			(await engine.space(sandbox.spaceId, NIGHT_SHIFT).getRun(runId))
				.status === status,
		{ label: `status ${status}` },
	);
}

describe("learnings from runs that ended", () => {
	test("a Gate answered with a reason gives a proposed learning in the run's own file", async () => {
		const { engine, knowledge, learnings, asked } = setup([
			"Release only from Monday to Thursday.",
		]);
		const space = engine.space(sandbox.spaceId, NIGHT_SHIFT);
		const projectId = (await space.addProject({ repoPath: sandbox.repoPath }))
			.id;
		await knowledge.knowledge.setLearningMode(NIGHT_SHIFT, {
			spaceId: sandbox.spaceId,
			projectId,
			mode: "ask",
		});
		const run = await space.startRun({
			projectId,
			flow: flowOf(
				[command("build", "echo built"), approve, command("ship", "true")],
				[
					{ id: "e1", from: "build", outcome: "pass", to: "approve" },
					{ id: "e2", from: "approve", outcome: "no", to: "ship" },
				],
			),
		});
		const open = await waitFor(
			async () => (await space.listGates()).find((g) => g.runId === run.id),
			{ label: "an open gate" },
		);
		await space.act(run.id, {
			kind: "answer",
			stepId: open.stepId,
			choice: "no",
			note: "Never release on a Friday.",
		});
		await ended(engine, run.id);

		const file = join(
			knowledge.folder(projectId),
			...PROPOSED_LEARNINGS_DIR.split("/"),
			`${run.id}.md`,
		);
		const text = await waitFor(
			async () => readFile(file, "utf8").catch(() => null),
			{ label: "the run's learnings" },
		);
		expect(text).toBe(
			`# Learnings of run ${run.id.slice(0, 8)}\n\nWhat Night Shift learned from run ${run.id}.\n\n- Release only from Monday to Thursday.\n`,
		);
		expect(asked).toHaveLength(1);
		expect(asked[0]).toMatchObject({
			spaceId: sandbox.spaceId,
			projectId,
			runId: run.id,
		});
		expect(asked[0]?.evidence).toContain(
			'The person chose "no" and wrote: "Never release on a Friday."',
		);
		expect(asked[0]?.evidence).toContain("Approve the release (approve)");

		const waiting = await waitFor(
			async () => {
				const list = await knowledge.knowledge.learnings(NIGHT_SHIFT, {
					spaceId: "space-1",
					projectIds: [projectId],
				});
				return list.length > 0 ? list : null;
			},
			{ label: "a learning that waits" },
		);
		expect(waiting).toMatchObject([
			{
				id: `${run.id}.md`,
				runId: run.id,
				stepId: null,
				notes: ["Release only from Monday to Thursday."],
			},
		]);
		await learnings.lookBack({ spaceId: sandbox.spaceId, runId: run.id });
		expect(asked[1]?.evidence).toContain(
			"- Release only from Monday to Thursday.",
		);
	});

	test("in the mode auto, the end of a run tidies the notes: a kept note whose flow is gone is retired, and the run's log says so", async () => {
		const { engine, knowledge, learnings } = setup([], {
			nightly: { json: flowOf([command("build", "echo built")]) },
		});
		knowledge.knowledge.connect({
			inStep: async () => {},
			keeps: async () => true,
		});
		const space = engine.space(sandbox.spaceId, NIGHT_SHIFT);
		const projectId = (await space.addProject({ repoPath: sandbox.repoPath }))
			.id;
		const folder = knowledge.folder(projectId);
		const kept = join(folder, "learnings", "accepted", "flows", "gone");
		await mkdir(kept, { recursive: true });
		await writeFile(
			join(kept, "run-0.md"),
			"- The import needs the VPN.\n  Kept by Ada on 2026-01-01.\n",
		);
		const run = await space.startRun({
			projectId,
			flow: flowOf([command("build", "echo built")]),
		});
		await ended(engine, run.id);
		const retired = join(
			folder,
			"learnings",
			"retired",
			"flows",
			"gone",
			"run-0.md",
		);
		const text = await waitFor(
			async () => readFile(retired, "utf8").catch(() => null),
			{ label: "the retired note" },
		);
		expect(text).toContain("  Its flow or its step is gone.\n");
		await learnings.idle();
		const learned = await knowledge.knowledge.learned(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId,
		});
		expect(learned).toMatchObject({ learned: 0, proved: 0, waiting: 0 });
		expect(learned.retired).toMatchObject([
			{
				text: "The import needs the VPN.",
				scope: { kind: "flow", flow: "gone" },
				file: "learnings/retired/flows/gone/run-0.md",
				reason: "stranded",
			},
		]);
		expect(
			(
				await knowledge.knowledge.retiredLearnings(NIGHT_SHIFT, {
					spaceId: "space-1",
					projectId,
				})
			)[0],
		).toMatchObject({
			retiredBy: "Night Shift",
			lastChange: { change: "retired", reason: "stranded", runId: run.id },
		});
		expect(
			await learnings.tidy({ spaceId: sandbox.spaceId, runId: run.id }),
		).toBeNull();
	});
	test("in the mode auto, the first end of a run restores a note that the one-day rule retired, once, with a backup", async () => {
		const { engine, knowledge, learnings } = setup([], {});
		knowledge.knowledge.connect({
			inStep: async () => {},
			keeps: async () => true,
		});
		const space = engine.space(sandbox.spaceId, NIGHT_SHIFT);
		const projectId = (await space.addProject({ repoPath: sandbox.repoPath }))
			.id;
		const folder = knowledge.folder(projectId);
		const was =
			"- Run `make gen` before the tests, because the API types are generated.\n  Kept by Ada on 2026-01-01.\n  Retired by Night Shift on 2026-01-03.\n  No step got it for 30 days.\n";
		await mkdir(join(folder, "learnings", "retired"), { recursive: true });
		await writeFile(join(folder, "learnings", "retired", "run-0.md"), was);
		const run = await space.startRun({
			projectId,
			flow: flowOf([command("build", "echo built")]),
		});
		await ended(engine, run.id);
		const text = await waitFor(
			async () =>
				readFile(
					join(folder, "learnings", "accepted", "run-0.md"),
					"utf8",
				).catch(() => null),
			{ label: "the restored note" },
		);
		expect(text).toEndWith("  Kept by Ada on 2026-01-01.\n");
		await learnings.idle();
		const backups = join(dirname(folder), ".backups", basename(folder));
		const [backup] = await readdir(backups);
		expect(
			await readFile(
				join(backups, backup ?? "", "learnings", "retired", "run-0.md"),
				"utf8",
			),
		).toBe(was);
		expect(
			(
				await knowledge.knowledge.keptLearnings(NIGHT_SHIFT, {
					spaceId: "space-1",
					projectId,
				})
			)[0],
		).toMatchObject({
			lastChange: { change: "restored", reason: "rule-corrected" },
		});
		expect(
			await learnings.correct({ spaceId: sandbox.spaceId, runId: run.id }),
		).toBeNull();
	});
});
