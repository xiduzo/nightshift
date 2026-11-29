import { describe, expect, test } from "bun:test";
import { FLOW_VERSION, type Flow, flowSchema } from "@nightshift/flows";
import { parseInstant } from "@nightshift/time";
import {
	evidenceSteps,
	learningEvidence,
	MAX_EVIDENCE_CHARS,
} from "./evidence";
import {
	failedAt,
	type LearningRun,
	type LearningStep,
	learningSignals,
} from "./signals";

const flow: Flow = flowSchema.parse({
	version: FLOW_VERSION,
	inputs: [],
	start: "build",
	nodes: [
		{
			id: "build",
			type: "command",
			label: "Build it",
			position: { x: 0, y: 0 },
			command: "make",
		},
		{
			id: "approve",
			type: "decision",
			label: "Approve",
			position: { x: 0, y: 0 },
			prompt: "Ship it?",
			options: [{ name: "yes" }, { name: "no" }],
			by: "person",
		},
	],
	edges: [],
});

let at = 0;
function step(
	id: string,
	nodeId: string,
	outcome: string | null,
	extra: Partial<LearningStep> = {},
): LearningStep {
	at += 10;
	return {
		id,
		nodeId,
		nodeType: nodeId === "approve" ? "decision" : "command",
		visit: 1,
		startedAt: at,
		endedAt: outcome === null ? null : at + 5,
		outcome,
		outputs: {},
		error: null,
		scope: null,
		gate: null,
		...extra,
	};
}

function run(
	id: string,
	steps: LearningStep[],
	extra: Partial<LearningRun> = {},
): LearningRun {
	return {
		id,
		flowName: "release",
		status: "finished",
		reason: null,
		flow,
		calledFlows: {},
		steps,
		neededYou: [],
		...extra,
	};
}

/** A Gate step a person answered, with what they wrote. */
function answered(id: string, choice: string, note: string) {
	const gate = step(id, "approve", choice, {
		outputs: { outcome: choice, note, visit: 1 },
		gate: { question: "Ship it?" },
	});
	return {
		gate,
		act: { reason: "gate", at: gate.startedAt + 1, nodeId: "approve" },
	};
}

describe("learningSignals", () => {
	test("a run where every step held has none", () => {
		expect(
			learningSignals(run("r1", [step("s1", "build", "pass")]), []),
		).toEqual([]);
	});

	test("a failed step that a later try fixed", () => {
		const signals = learningSignals(
			run("r1", [
				step("s1", "build", "fail", { error: "No space left." }),
				step("s2", "build", "pass", { visit: 2 }),
			]),
			[],
		);
		expect(signals).toEqual([
			{ kind: "fixed", nodeId: "build", failedStepId: "s1", fixedStepId: "s2" },
		]);
	});

	test("a failure that no try fixed is no fix", () => {
		const signals = learningSignals(
			run("r1", [step("s1", "build", "fail"), step("s2", "build", "stopped")], {
				status: "failed",
			}),
			[],
		);
		expect(signals).toEqual([]);
	});

	test("a person's answer to a Gate with a reason", () => {
		const { gate, act } = answered("s2", "no", "Never release on a Friday.");
		const signals = learningSignals(
			run("r1", [step("s1", "build", "pass"), gate], { neededYou: [act] }),
			[],
		);
		expect(signals).toEqual([
			{
				kind: "gate-reason",
				nodeId: "approve",
				stepId: "s2",
				choice: "no",
				note: "Never release on a Friday.",
			},
		]);
	});

	test("an answer with no reason, and a deadline's note, are none", () => {
		const { gate, act } = answered("s1", "yes", "");
		expect(
			learningSignals(run("r1", [gate], { neededYou: [act] }), []),
		).toEqual([]);
		// The deadline chose: no person stepped in, whatever the note says.
		const late = step("s2", "approve", "yes", {
			outputs: {
				note: 'Nobody answered by the deadline, so Night Shift chose "yes".',
			},
			gate: { question: "Ship it?" },
		});
		expect(learningSignals(run("r2", [late]), [])).toEqual([]);
	});

	test("an agent that needed input, and an answer after the tries ran out", () => {
		const agent = step("s1", "write", "needs-input", { nodeType: "agent" });
		const fallback = step("s2", "approve", "yes", {
			gate: { question: "Ship it?" },
		});
		const signals = learningSignals(
			run("r1", [agent, fallback], {
				neededYou: [
					{
						reason: "gate",
						at: fallback.startedAt + 1,
						nodeId: "approve",
						planned: false,
					},
				],
			}),
			[],
		);
		expect(signals).toEqual([
			{ kind: "asked", nodeId: "write", stepId: "s1" },
			{ kind: "asked", nodeId: "approve", stepId: "s2" },
		]);
	});

	test("the same failure as the run before", () => {
		const before = run("r0", [step("p1", "build", "fail")], {
			status: "failed",
		});
		const now = run("r1", [step("s1", "build", "fail")], { status: "failed" });
		expect(learningSignals(now, [before])).toEqual([
			{
				kind: "same-failure",
				nodeId: "build",
				stepId: "s1",
				previousRunId: "r0",
				previousStepId: "p1",
			},
		]);
	});

	test("a failure of the run before that this run passed", () => {
		const before = run("r0", [step("p1", "build", "error")], {
			status: "failed",
		});
		const now = run("r1", [step("s1", "build", "pass")]);
		expect(learningSignals(now, [before])).toEqual([
			{
				kind: "fixed-since",
				nodeId: "build",
				previousRunId: "r0",
				previousStepId: "p1",
				fixedStepId: "s1",
			},
		]);
	});

	test("a run before that held is no signal", () => {
		const before = run("r0", [step("p1", "build", "pass")]);
		expect(
			learningSignals(run("r1", [step("s1", "build", "pass")]), [before]),
		).toEqual([]);
	});

	test("a test run has none", () => {
		const fixed = [step("s1", "build", "fail"), step("s2", "build", "pass")];
		expect(
			learningSignals(
				run("r1", fixed, { test: { pinned: [], skipped: [] } }),
				[],
			),
		).toEqual([]);
	});

	/** A run that failed at `nodeId`, or held. */
	const ended = (id: string, nodeId: string | null) =>
		nodeId === null
			? run(id, [step(`${id}-s`, "build", "pass")])
			: run(id, [step(`${id}-s`, nodeId, "fail")], { status: "failed" });

	test("a node that failed in 3 of the last 5 runs is a repeated failure, and in 2 it is not", () => {
		const now = ended("r5", "build");
		const three = [
			ended("r4", null),
			ended("r3", "build"),
			ended("r2", null),
			ended("r1", "build"),
		];
		expect(learningSignals(now, three)).toEqual([
			{
				kind: "repeated-failure",
				nodeId: "build",
				stepId: "r5-s",
				times: 3,
				of: 5,
			},
		]);
		// The sixth run back is not one of the last 5.
		const two = [
			ended("r4", null),
			ended("r3", "build"),
			ended("r2", null),
			ended("r1", null),
			ended("r0", "build"),
		];
		expect(learningSignals(now, two)).toEqual([]);
		// A run that held is no repeated failure, whatever the runs before did.
		expect(
			learningSignals(ended("r5", null), three).map((signal) => signal.kind),
		).toEqual([]);
	});

	/** A run in which a person chose `choice` at the Gate, with no reason. */
	const chose = (id: string, choice: string) => {
		const { gate, act } = answered(`${id}-g`, choice, "");
		return run(id, [gate], { neededYou: [act] });
	};

	test("the same answer of a person at a Gate 4 times is a signal, and 3 times is not", () => {
		const yes = (count: number) =>
			Array.from({ length: count }, (_, index) => chose(`e${index}`, "yes"));
		expect(learningSignals(chose("r9", "yes"), yes(3))).toEqual([
			{
				kind: "same-answer",
				nodeId: "approve",
				stepId: "r9-g",
				choice: "yes",
				times: 4,
				of: 4,
			},
		]);
		expect(learningSignals(chose("r9", "yes"), yes(2))).toEqual([]);
		// 4 of 5 is a pattern. 3 of 4 is not.
		expect(
			learningSignals(chose("r9", "no"), yes(4)).map((signal) =>
				signal.kind === "same-answer" ? [signal.times, signal.of] : null,
			),
		).toEqual([[4, 5]]);
		expect(learningSignals(chose("r9", "no"), yes(3))).toEqual([]);
	});

	test("an answer of a deadline does not count, and a run with no answer of a person asks nothing", () => {
		const late = (id: string) =>
			run(id, [
				step(`${id}-g`, "approve", "yes", { gate: { question: "Ship it?" } }),
			]);
		const before = [late("e1"), late("e2"), late("e3"), chose("e4", "yes")];
		expect(learningSignals(chose("r9", "yes"), before)).toEqual([]);
		const people = ["e1", "e2", "e3", "e4"].map((id) => chose(id, "yes"));
		expect(learningSignals(late("r9"), people)).toEqual([]);
	});

	test("the run failed at its last failed step, not the Subflow around it", () => {
		const inner = step("s2", "build", "fail", {
			scope: { parentStepId: "s1", itemId: null },
		});
		const outer = step("s1", "call", "fail");
		expect(failedAt(run("r1", [outer, inner]))?.id).toBe("s2");
	});
});

describe("learningEvidence", () => {
	const { gate, act } = answered("s3", "no", "Never release on a Friday.");
	const fixedRun = run(
		"r1",
		[
			step("s1", "build", "fail", { error: "No space left on device." }),
			step("s2", "build", "pass", {
				visit: 2,
				outputs: { log_tail: "Cleaned the cache, then built." },
			}),
			gate,
		],
		{ neededYou: [act] },
	);
	const signals = learningSignals(fixedRun, []);

	test("holds the run, why it is worth a look, what failed, what worked and the answer", () => {
		const evidence = learningEvidence({
			run: fixedRun,
			earlier: [],
			signals,
			transcripts: new Map([["s1", ["$ make", "No space left on device."]]]),
			known: ["Builds run on the big runner."],
			kept: [
				{
					id: "0123456789abcdef",
					text: "The cache fills the disk.",
					scope: { kind: "flow", flow: "release" },
					given: true,
				},
				{
					id: "fedcba9876543210",
					text: "Use bun.",
					scope: { kind: "project" },
					given: false,
				},
			],
		});
		expect(evidence).toContain("Flow: release. Status: finished.");
		expect(evidence).toContain(
			"The step Build it (build) failed, and a later try of it worked.",
		);
		expect(evidence).toContain(
			'The person chose "no" and wrote: "Never release on a Friday."',
		);
		expect(evidence).toContain("Error: No space left on device.");
		expect(evidence).toContain("$ make");
		expect(evidence).toContain("It reported: Cleaned the cache, then built.");
		expect(evidence).toContain("- Builds run on the big runner.");
		// The kept notes have their ids, and the ones this run's agents got say so.
		expect(evidence).toContain(
			"- 0123456789abcdef (given to this run): [flow release] The cache fills the disk.",
		);
		expect(evidence).toContain("- fedcba9876543210: Use bun.");
	});

	test("stays within its size, however long the transcripts and the learnings", () => {
		const evidence = learningEvidence({
			run: fixedRun,
			earlier: [],
			signals,
			transcripts: new Map([["s1", Array(5_000).fill("x".repeat(200))]]),
			known: Array(2_000).fill("A learning the project already has."),
			kept: Array(2_000).fill({
				id: "0123456789abcdef",
				text: "A note a person kept.",
				scope: { kind: "project" },
				given: false,
			}),
		});
		expect(evidence.length).toBeLessThanOrEqual(MAX_EVIDENCE_CHARS);
		expect(evidence).toContain("more");
	});

	test("lists the last 5 runs before it in one line each, within its size", () => {
		const before = (index: number) => {
			const { gate, act } = answered(`g${index}`, "no", "y".repeat(5_000));
			return {
				...run(
					`e${index}`,
					[
						step(`f${index}`, "build", "fail", { error: "x".repeat(5_000) }),
						gate,
					],
					{ status: "failed", neededYou: [act] },
				),
				createdAt: parseInstant("2026-11-20T03:17:00Z") - index * 86_400_000,
			};
		};
		const earlier = Array.from({ length: 30 }, (_, index) => before(index));
		const evidence = learningEvidence({
			run: fixedRun,
			earlier,
			signals,
			transcripts: new Map([["s1", Array(5_000).fill("x".repeat(200))]]),
			known: [],
			kept: [],
		});
		const history = evidence
			.split("## The runs of this flow before it, newest first")[1]
			?.split("\n## ")[0]
			?.trim()
			.split("\n");
		expect(history).toHaveLength(5);
		expect(history?.[0]).toStartWith(
			"- 2026-11-20 03:17 UTC: failed. Failed at Build it (build): xxx",
		);
		expect(history?.[4]).toStartWith("- 2026-11-16 03:17 UTC: failed.");
		for (const line of history ?? [])
			expect(line.length).toBeLessThanOrEqual(400);
		expect(evidence.length).toBeLessThanOrEqual(MAX_EVIDENCE_CHARS);
		// A short line says who answered what.
		const short = learningEvidence({
			run: fixedRun,
			earlier: [{ ...run("e1", [gate], { neededYou: [act] }), createdAt: 0 }],
			signals,
			transcripts: new Map(),
			known: [],
			kept: [],
		});
		expect(short).toContain(
			'- 1970-01-01 00:00 UTC: finished. A person chose "no" at Approve (approve) and wrote: "Never release on a Friday.".',
		);
	});

	test("a kept note the run got says how the runs of the flow went before and since it", () => {
		const measure = (runs: number, finished: number) => ({
			runs,
			finished,
			unplanned: 0,
			waitMs: 0,
			workMs: null,
			costUsd: null,
			merged: 0,
			closed: 0,
			useful: 0,
			rated: 0,
		});
		const trends = {
			finished: "better",
			unplanned: "same",
			waitMs: "same",
			workMs: "same",
			costUsd: "same",
		} as const;
		const note = (id: string, effect: object) => ({
			id,
			text: "The cache fills the disk.",
			scope: { kind: "project" } as const,
			given: true,
			effect: { flow: "release", since: 1, trends, ...effect } as never,
		});
		const evidence = learningEvidence({
			run: fixedRun,
			earlier: [],
			signals,
			transcripts: new Map(),
			known: [],
			kept: [
				note("0123456789abcdef", {
					before: measure(10, 5),
					after: measure(10, 8),
					verdict: "better",
					flowChanged: true,
				}),
				note("fedcba9876543210", {
					before: measure(10, 5),
					after: measure(2, 2),
					verdict: "few",
					flowChanged: false,
				}),
			],
		});
		expect(evidence).toContain(
			"- 0123456789abcdef (given to this run; since this note 8 of 10 runs of this flow finished, before 5 of 10, and the flow changed too): The cache fills the disk.",
		);
		expect(evidence).toContain(
			"- fedcba9876543210 (given to this run; too few runs of this flow to compare: 2 since this note, 10 before): The cache",
		);
	});

	test("reads the transcripts of the steps that went wrong, of both runs", () => {
		const before = run("r0", [step("p1", "build", "fail")]);
		const now = run("r1", [step("s1", "build", "fail")]);
		expect(evidenceSteps(learningSignals(now, [before]))).toEqual({
			run: ["s1"],
			previous: ["p1"],
		});
		expect(evidenceSteps(signals)).toEqual({ run: ["s1"], previous: [] });
	});
});
