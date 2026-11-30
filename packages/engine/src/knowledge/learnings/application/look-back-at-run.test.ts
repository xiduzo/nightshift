import { describe, expect, test } from "bun:test";
import type {
	Flow,
	LearningMode,
	LearningScope,
	ProposedNote,
} from "@nightshift/flows";
import { type KnowledgeUseEvent, noteId } from "../../../contract";
import { inMemorySync } from "../../sync/adapters/out/in-memory-sync";
import {
	inMemoryCompareNotes,
	inMemoryLearner,
	inMemoryRunsToLearnFrom,
} from "../adapters/out/in-memory-neighbours";
import { createLookQueue, type EndedRun } from "../domain/look-back";
import type { LearnedNote } from "../domain/scope";
import type { LearningStep } from "../domain/signals";
import { lookBackAtRun } from "./look-back-at-run";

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

const EFFECT = {
	before: { runs: 10, finished: 5 },
	after: { runs: 10, finished: 8 },
	verdict: "better",
	flowChanged: true,
};

function before(
	runs: Awaited<ReturnType<typeof setup>>["runs"],
	id: string,
	createdAt: number,
	steps: LearningStep[],
	extra: Partial<EndedRun> = {},
) {
	const ended = {
		...run(steps),
		id,
		createdAt,
		endedAt: createdAt + 1,
		...extra,
	};
	runs.runs.set(id, ended);
	runs.recent.push({
		id,
		flowName: ended.flowName,
		createdAt,
		endedAt: createdAt + 1,
	});
}

async function setup(answer: LearnedNote[]) {
	const given = new Map<string, string[]>();
	const runs = inMemoryRunsToLearnFrom();
	const learner = inMemoryLearner(answer);
	const proposed: {
		projectId: string;
		runId: string;
		notes: readonly ProposedNote[];
		readOutside: boolean;
	}[] = [];
	const sync = inMemorySync();
	const on = new Map<string, boolean>();
	const modes = new Map<string, LearningMode>();
	const comparison = inMemoryCompareNotes(EFFECT);
	const noted = {
		waiting: [] as LearningScope[],
		kept: [] as { id: string; text: string; scope: LearningScope }[],
	};
	const filedChanges: KnowledgeUseEvent["use"][] = [];
	const logged: { runId: string; use: KnowledgeUseEvent["use"] }[] = [];
	const outside = { knowledge: false };
	const lookBack = lookBackAtRun({
		runs,
		learn: learner.learn,
		lines: (entries) => entries.map(() => "a line"),
		timeoutMs: 60_000,
		queue: createLookQueue(),
		learningMode: async ({ projectId }) =>
			modes.get(projectId) ?? ((on.get(projectId) ?? true) ? "ask" : "off"),
		known: async () => ({
			waiting: ["Known."],
			waitingScopes: [{ kind: "project" as const }, ...noted.waiting],
			kept: [...KEPT, ...noted.kept],
		}),
		noteUses: async (_projectId, { runId }) => [
			{ notes: given.get(runId) ?? [] },
		],
		noteMoments: async () => [
			{ id: VPN, text: "The build needs the VPN.", flow: "nightly", at: 5 },
			{ id: VPN, text: "The build needs the VPN.", flow: "weekly", at: 6 },
			{ id: BUN, text: "Use bun.", flow: "nightly", at: 7 },
		],
		compareNotes: comparison.compare,
		holds: sync.reconciler,
		file: async ({ projectId, step, notes, readOutside }) => {
			sync.holds.push("file");
			proposed.push({ projectId, runId: step.runId, notes, readOutside });
			return {
				trial: [],
				proposed: [...notes],
				changes: filedChanges.splice(0),
			};
		},
		outsideKnowledge: async () => outside.knowledge,
		note: async (runId, event) => {
			logged.push({ runId, use: event.use });
		},
	});
	return {
		runs,
		learner,
		proposed,
		holds: sync.holds,
		on,
		modes,
		lookBack,
		filedChanges,
		logged,
		outside,
		given,
		compared: comparison.asked,
		noted,
	};
}

describe("lookBackAtRun", () => {
	test("a run with a signal gives the Learner its evidence, and proposes what it learned in the run's own file", async () => {
		const { runs, learner, proposed, holds, lookBack } = await setup([
			{ text: "Run make first." },
		]);
		runs.runs.set("run-1", run([step("s1", "fail"), step("s2", "pass")]));
		runs.transcripts.set("run-1:s1", []);
		const found = await lookBack({ spaceId: "s1", runId: "run-1" });
		expect(holds).toEqual(["hold p1", "file", "done p1"]);
		expect(found.signals.map((signal) => signal.kind)).toEqual(["fixed"]);
		const notes = [
			{
				text: "Run make first.",
				scope: { kind: "flow", flow: "nightly" } as const,
			},
		];
		expect(found.notes).toEqual(notes);
		expect(learner.asked).toHaveLength(1);
		expect(learner.asked[0]?.evidence).toContain("- Known.");
		expect(proposed).toEqual([
			{ projectId: "p1", runId: "run-1", notes, readOutside: false },
		]);
	});

	test("in the mode auto, it says whether a step of the run read text from outside", async () => {
		const { runs, proposed, modes, lookBack } = await setup([
			{ text: "Run make first." },
		]);
		modes.set("p1", "auto");
		runs.runs.set("run-1", run([step("s1", "fail"), step("s2", "pass")]));
		const at = { seq: 1, stepId: "s1", sessionId: null, at: 1 };
		runs.transcripts.set("run-1:s1", [
			{ ...at, event: { type: "command-start", command: "make" } },
		]);
		runs.transcripts.set("run-1:s2", []);
		await lookBack({ spaceId: "s1", runId: "run-1" });
		expect(proposed[0]?.readOutside).toBe(false);
		runs.transcripts.set("run-1:s2", [
			{ ...at, event: { type: "command-start", command: "curl example.org" } },
		]);
		await lookBack({ spaceId: "s1", runId: "run-1" });
		expect(proposed[1]?.readOutside).toBe(true);
		runs.transcripts.delete("run-1:s2");
		await lookBack({ spaceId: "s1", runId: "run-1" });
		expect(proposed[2]?.readOutside).toBe(true);
	});

	test("a read of a knowledge file is a read from outside in a project with a source from outside", async () => {
		const { runs, proposed, modes, outside, lookBack } = await setup([
			{ text: "Run make first." },
		]);
		modes.set("p1", "auto");
		runs.runs.set("run-1", run([step("s1", "fail"), step("s2", "pass")]));
		const at = { seq: 1, stepId: "s1", sessionId: null, at: 1 };
		runs.transcripts.set("run-1:s1", [
			{
				...at,
				event: {
					type: "tool-end",
					toolCallId: "t1",
					name: "mcp__tanstack__read_knowledge",
					input: { path: "web/a.md" },
				},
			},
		]);
		runs.transcripts.set("run-1:s2", []);
		await lookBack({ spaceId: "s1", runId: "run-1" });
		expect(proposed[0]?.readOutside).toBe(false);
		outside.knowledge = true;
		await lookBack({ spaceId: "s1", runId: "run-1" });
		expect(proposed[1]?.readOutside).toBe(true);
	});

	test("it logs on the run what Night Shift did with the notes without a person", async () => {
		const { runs, filedChanges, logged, lookBack } = await setup([
			{ text: "Run make first." },
		]);
		runs.runs.set("run-1", run([step("s1", "fail"), step("s2", "pass")]));
		runs.transcripts.set("run-1:s1", []);
		const wrong: KnowledgeUseEvent["use"] = {
			kind: "judged",
			helped: [],
			wrong: [VPN],
		};
		filedChanges.push(wrong);
		await lookBack({ spaceId: "s1", runId: "run-1" });
		expect(logged).toEqual([{ runId: "run-1", use: wrong }]);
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
			`- ${VPN} (given to this run; since this note 8 of 10 runs of this flow finished, before 5 of 10, and the flow changed too): [flow nightly] The build needs the VPN.`,
		);
		expect(evidence).toContain(`- ${BUN}: Use bun.`);
	});

	test("only the notes the run got are compared, and only in the flow of the run", async () => {
		const { runs, lookBack, given, compared } = await setup([]);
		runs.runs.set("run-1", run([step("s1", "fail"), step("s2", "pass")]));
		given.set("run-1", [VPN]);
		await lookBack({ spaceId: "s1", runId: "run-1" });
		expect(compared).toEqual([
			{
				spaceId: "s1",
				projectId: "p1",
				moments: [
					{ id: VPN, text: "The build needs the VPN.", flow: "nightly", at: 5 },
				],
			},
		]);
	});

	test("a run that failed where 3 of the last 5 runs failed is looked at, with the runs before it in the evidence", async () => {
		const { runs, learner, lookBack } = await setup([]);
		runs.runs.set("run-1", {
			...run([step("s2", "fail")]),
			status: "failed",
		});
		before(runs, "run-a", 9, [step("s1", "pass")]);
		before(runs, "run-b", 8, [step("s2", "fail")], { status: "failed" });
		before(runs, "run-c", 7, [step("s2", "fail")], { status: "failed" });
		runs.recent.push(
			{ id: "run-t", flowName: "nightly", createdAt: 6, endedAt: 7, test: {} },
			{ id: "run-w", flowName: "weekly", createdAt: 5, endedAt: 6 },
		);
		const found = await lookBack({ spaceId: "s1", runId: "run-1" });
		expect(found.signals).toEqual([
			{
				kind: "repeated-failure",
				nodeId: "build",
				stepId: "s2",
				times: 3,
				of: 4,
			},
		]);
		const evidence = learner.asked[0]?.evidence ?? "";
		expect(evidence).toContain(
			"- build failed in 3 of the last 4 runs of this flow, this run included.",
		);
		expect(evidence).toContain(
			"## The runs of this flow before it, newest first\n\n- 1970-01-01 00:00 UTC: finished.\n- 1970-01-01 00:00 UTC: failed. Failed at build.\n- 1970-01-01 00:00 UTC: failed. Failed at build.\n",
		);
	});

	test("a run with runs before it and no signal calls no model", async () => {
		const { runs, learner, proposed, lookBack } = await setup([
			{ text: "No." },
		]);
		runs.runs.set("run-1", run([step("s1", "pass")]));
		before(runs, "run-a", 9, [step("s1", "pass")]);
		before(runs, "run-b", 8, [step("s2", "fail")], { status: "failed" });
		before(runs, "run-c", 7, [step("s1", "pass")]);
		expect(await lookBack({ spaceId: "s1", runId: "run-1" })).toEqual({
			signals: [],
			notes: [],
		});
		expect(learner.asked).toEqual([]);
		expect(proposed).toEqual([]);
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

	describe("a node that fails run after run", () => {
		const BUILD = { kind: "node", flow: "nightly", node: "build" } as const;
		async function after(history: string) {
			const made = await setup([]);
			made.runs.runs.set("run-1", {
				...run([step("s2", "fail")]),
				status: "failed",
			});
			for (const [index, how] of [...history].entries()) {
				before(
					made.runs,
					`earlier-${index}`,
					9 - index,
					[step("s2", how === "F" ? "fail" : "pass")],
					{ status: how === "F" ? "failed" : "finished" },
				);
			}
			const look = async () =>
				(await made.lookBack({ spaceId: "s1", runId: "run-1" })).signals.map(
					(signal) => signal.kind,
				);
			return { ...made, look };
		}

		test("asks the Learner in the run that makes it 3 of the last 5", async () => {
			const { look, learner } = await after("FFP");
			expect(await look()).toEqual(["same-failure", "repeated-failure"]);
			expect(learner.asked).toHaveLength(1);
		});

		test("asks nothing more for the next run that fails there, also when the Learner proposed no note", async () => {
			const { look, learner, proposed } = await after("FFFP");
			expect(await look()).toEqual([]);
			expect(learner.asked).toEqual([]);
			expect(proposed).toEqual([]);
		});

		test("asks nothing more after a run between them that passed, while 3 of the last 5 still failed", async () => {
			const { look, learner } = await after("PFFF");
			expect(await look()).toEqual([]);
			expect(learner.asked).toEqual([]);
		});

		test("asks again when the node held for a while and then fails 3 times", async () => {
			const { look, learner } = await after("FFPPP");
			expect(await look()).toEqual(["same-failure", "repeated-failure"]);
			expect(learner.asked).toHaveLength(1);
		});

		test("is held back by a note for that node, kept or waiting, and no model is called", async () => {
			const waits = await after("FFP");
			waits.noted.waiting.push(BUILD);
			expect(await waits.look()).toEqual([]);
			expect(waits.learner.asked).toEqual([]);

			const kept = await after("FFP");
			kept.noted.kept.push({ id: noteId("VPN."), text: "VPN.", scope: BUILD });
			expect(await kept.look()).toEqual([]);
			expect(kept.learner.asked).toEqual([]);
		});

		test("a note for the flow, or for another node, holds nothing back", async () => {
			const { look, noted } = await after("FFP");
			noted.waiting.push(
				{ kind: "flow", flow: "nightly" },
				{ kind: "node", flow: "nightly", node: "deploy" },
				{ kind: "node", flow: "weekly", node: "build" },
			);
			expect(await look()).toEqual(["same-failure", "repeated-failure"]);
		});

		test("a failure that came back once still asks: only the pattern is held back", async () => {
			const { look, learner } = await after("FPP");
			expect(await look()).toEqual(["same-failure"]);
			expect(learner.asked).toHaveLength(1);
		});

		test("every other signal of the run still asks", async () => {
			const { look, learner, runs } = await after("FFFP");
			runs.runs.set("run-1", {
				...run([
					{ ...step("s0", "needs-input"), nodeId: "plan", startedAt: 0 },
					step("s2", "fail"),
				]),
				status: "failed",
			});
			expect(await look()).toEqual(["asked"]);
			expect(learner.asked).toHaveLength(1);
		});
	});

	describe("the same answer of a person at a Gate", () => {
		const GATE = { kind: "node", flow: "nightly", node: "approve" } as const;
		const chose = (): EndedRun => {
			const gate: LearningStep = {
				...step("g1", "yes"),
				nodeId: "approve",
				nodeType: "decision",
				gate: { question: "Ship it?" },
			};
			return {
				...run([gate]),
				neededYou: [
					{ reason: "gate", at: gate.startedAt + 1, nodeId: "approve" },
				],
			};
		};
		async function pattern() {
			const made = await setup([]);
			made.runs.runs.set("run-1", chose());
			for (const [index, id] of ["run-a", "run-b", "run-c"].entries()) {
				const earlier = chose();
				before(made.runs, id, 9 - index, [...earlier.steps], {
					neededYou: earlier.neededYou ?? [],
				});
			}
			const look = async () =>
				(await made.lookBack({ spaceId: "s1", runId: "run-1" })).signals.map(
					(signal) => signal.kind,
				);
			return { ...made, look };
		}

		test("asks the Learner while the project has no note for that Gate", async () => {
			const { look, learner } = await pattern();
			expect(await look()).toEqual(["same-answer"]);
			expect(learner.asked).toHaveLength(1);
		});

		test("is held back by a note that waits for that Gate, and no model is called", async () => {
			const { look, learner, proposed, noted } = await pattern();
			noted.waiting.push(GATE);
			expect(await look()).toEqual([]);
			expect(learner.asked).toEqual([]);
			expect(proposed).toEqual([]);
		});

		test("is held back by a kept note for that Gate, and comes back when the note is retired", async () => {
			const { look, learner, noted } = await pattern();
			noted.kept.push({ id: noteId("Yes."), text: "Yes.", scope: GATE });
			expect(await look()).toEqual([]);
			expect(learner.asked).toEqual([]);
			noted.kept.length = 0;
			expect(await look()).toEqual(["same-answer"]);
			expect(learner.asked).toHaveLength(1);
		});

		test("asks nothing more for the next run with the pattern, also when the Learner proposed no note", async () => {
			const { look, learner, runs } = await pattern();
			const earlier = chose();
			before(runs, "run-d", 5, [...earlier.steps], {
				neededYou: earlier.neededYou ?? [],
			});
			expect(await look()).toEqual([]);
			expect(learner.asked).toEqual([]);
		});

		test("a note for the flow, or for another node, holds nothing back", async () => {
			const { look, noted } = await pattern();
			noted.waiting.push(
				{ kind: "flow", flow: "nightly" },
				{ kind: "node", flow: "nightly", node: "build" },
				{ kind: "node", flow: "weekly", node: "approve" },
			);
			expect(await look()).toEqual(["same-answer"]);
		});
	});
});
