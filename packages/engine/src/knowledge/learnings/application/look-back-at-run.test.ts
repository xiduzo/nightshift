import { describe, expect, test } from "bun:test";
import type { Flow } from "@nightshift/flows";
import { noteId } from "../../../contract";
import {
	inMemoryLearner,
	inMemoryRunsToLearnFrom,
} from "../adapters/out/in-memory-neighbours";
import { createLookQueue, type EndedRun } from "../domain/look-back";
import type { LearnedNote } from "../domain/scope";
import type { LearningStep } from "../domain/signals";
import { lookBackAtRun } from "./look-back-at-run";
import type { ProposeFromRun } from "./propose-from-run";

/** The use case lookBackAtRun, on in-memory adapters. Twins of `run-learnings.test.ts`. */

/** The notes people kept in the project: one for the whole project, one for the flow. */
const BUN = noteId("Use bun.");
const VPN = noteId("The build needs the VPN.");
const KEPT = [
	{
		id: BUN,
		text: "Use bun.",
		scope: { kind: "project" } as const,
	},
	{
		id: VPN,
		text: "The build needs the VPN.",
		scope: { kind: "flow", flow: "nightly" } as const,
	},
];

function step(id: string, outcome: string): LearningStep {
	return {
		id,
		nodeId: "build",
		nodeType: "command",
		visit: id === "s1" ? 1 : 2,
		startedAt: id === "s1" ? 1 : 2,
		endedAt: 3,
		outcome,
		outputs: {},
		error: null,
		scope: null,
		gate: null,
	};
}

/** A run that ended: its build failed once, and a later try worked. */
function run(steps: LearningStep[]): EndedRun {
	return {
		id: "run-1",
		projectId: "p1",
		flowName: "nightly",
		status: "finished",
		reason: null,
		flow: { nodes: [] } as unknown as Flow,
		calledFlows: {},
		steps,
		createdAt: 10,
		endedAt: 20,
	};
}

async function setup(answer: LearnedNote[]) {
	/** The notes the sessions of each run got, by the run's id. */
	const given = new Map<string, string[]>();
	const runs = inMemoryRunsToLearnFrom();
	const learner = inMemoryLearner(answer);
	const proposed: ProposeFromRun[] = [];
	const on = new Map<string, boolean>();
	const lookBack = lookBackAtRun({
		runs,
		learn: learner.learn,
		lines: (entries) => entries.map(() => "a line"),
		timeoutMs: 60_000,
		queue: createLookQueue(),
		learnsFromRuns: async ({ projectId }) => on.get(projectId) ?? true,
		known: async () => ({ waiting: ["Known."], kept: KEPT }),
		noteUses: async (_projectId, { runId }) => [
			{ notes: given.get(runId) ?? [] },
		],
		proposeFromRun: async (request) => {
			proposed.push(request);
		},
	});
	return { runs, learner, proposed, on, lookBack, given };
}

describe("lookBackAtRun", () => {
	test("a run with a signal gives the Learner its evidence, and proposes what it learned in the run's own file", async () => {
		const { runs, learner, proposed, lookBack } = await setup([
			{ text: "Run make first." },
		]);
		runs.runs.set("run-1", run([step("s1", "fail"), step("s2", "pass")]));
		runs.transcripts.set("run-1:s1", []);
		const found = await lookBack({ spaceId: "s1", runId: "run-1" });
		expect(found.signals.map((signal) => signal.kind)).toEqual(["fixed"]);
		// A note with no scope is for the flow of the run.
		const notes = [
			{
				text: "Run make first.",
				scope: { kind: "flow", flow: "nightly" } as const,
			},
		];
		expect(found.notes).toEqual(notes);
		expect(learner.asked).toHaveLength(1);
		expect(learner.asked[0]?.evidence).toContain("- Known.");
		expect(proposed).toEqual([{ projectId: "p1", runId: "run-1", notes }]);
	});

	test("each note is proposed for the scope the Learner gives: the project, the flow, or a node of the run", async () => {
		const { runs, proposed, lookBack } = await setup([
			{ text: "Of the project.", scope: "project" },
			{ text: "Of the flow.", scope: "flow" },
			{ text: "Of the node.", scope: "node", node: "build" },
			{ text: "Of a node the run has not.", scope: "node", node: "deploy" },
		]);
		runs.runs.set("run-1", run([step("s1", "fail"), step("s2", "pass")]));
		runs.transcripts.set("run-1:s1", []);
		await lookBack({ spaceId: "s1", runId: "run-1" });
		const flow = { kind: "flow", flow: "nightly" } as const;
		expect(proposed[0]?.notes).toEqual([
			{ text: "Of the project.", scope: { kind: "project" } as const },
			{ text: "Of the flow.", scope: flow },
			{
				text: "Of the node.",
				scope: { kind: "node", flow: "nightly", node: "build" } as const,
			},
			{ text: "Of a node the run has not.", scope: flow },
		]);
	});

	test("a run without a signal writes nothing, and the Learner is not asked", async () => {
		const { runs, learner, proposed, lookBack } = await setup([
			{ text: "No." },
		]);
		runs.runs.set("run-1", run([step("s1", "pass")]));
		expect(await lookBack({ spaceId: "s1", runId: "run-1" })).toEqual({
			signals: [],
			notes: [],
		});
		expect(learner.asked).toEqual([]);
		expect(proposed).toEqual([]);
	});

	test("a project that turned it off gets nothing, whatever the run", async () => {
		const { runs, learner, on, lookBack } = await setup([{ text: "No." }]);
		on.set("p1", false);
		runs.runs.set("run-1", run([step("s1", "fail"), step("s2", "pass")]));
		expect(await lookBack({ spaceId: "s1", runId: "run-1" })).toEqual({
			signals: [],
			notes: [],
		});
		expect(learner.asked).toEqual([]);
	});

	test("the evidence marks the kept notes the agents of this run got, and no note of another run", async () => {
		const { runs, learner, lookBack, given } = await setup([]);
		runs.runs.set("run-1", run([step("s1", "fail"), step("s2", "pass")]));
		given.set("run-1", [VPN]);
		given.set("run-0", [BUN]);
		await lookBack({ spaceId: "s1", runId: "run-1" });
		const evidence = learner.asked[0]?.evidence ?? "";
		expect(evidence).toContain(
			`- ${VPN} (given to this run): [flow nightly] The build needs the VPN.`,
		);
		expect(evidence).toContain(`- ${BUN}: Use bun.`);
	});

	test("a note can replace or retire a kept note, and one that names a note that is gone is dropped", async () => {
		const gone = noteId("Nobody kept this.");
		const { runs, proposed, lookBack } = await setup([
			{
				text: "The build needs the VPN and the proxy.",
				scope: "project",
				change: { kind: "replaces", id: VPN },
			},
			{
				text: "The project moved to pnpm.",
				change: { kind: "retires", id: BUN },
			},
			{ text: "Better.", change: { kind: "replaces", id: gone } },
			{ text: "It is wrong.", change: { kind: "retires", id: gone } },
		]);
		runs.runs.set("run-1", run([step("s1", "fail"), step("s2", "pass")]));
		await lookBack({ spaceId: "s1", runId: "run-1" });
		expect(proposed[0]?.notes).toEqual([
			// It has the scope of the note it replaces, not the one the Learner gave.
			{
				text: "The build needs the VPN and the proxy.",
				scope: { kind: "flow", flow: "nightly" },
				change: { kind: "replaces", id: VPN },
			},
			{
				text: "The project moved to pnpm.",
				change: { kind: "retires", id: BUN },
			},
		]);
	});
});
