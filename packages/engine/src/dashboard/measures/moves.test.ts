import { describe, expect, test } from "bun:test";
import type { RunDetail } from "../../read";
import { NO_METRICS } from "../adapters/out/in-memory-neighbours";
import { nextMoves } from "./domain/moves";
import type { RunMoveFacts } from "./domain/moves-across";

type Step = RunDetail["steps"][number];
type Edge = RunDetail["flow"]["edges"][number];

let next = 0;
let clock = 1_000_000;

function step(
	nodeId: string,
	outcome: string | null,
	more: Partial<Step> = {},
): Step {
	clock += 60_000;
	return {
		id: `step-${clock}`,
		nodeId,
		nodeType: "agent",
		visit: 1,
		startedAt: clock - 60_000,
		endedAt: clock,
		outcome,
		outputs: {},
		error: null,
		scope: null,
		items: [],
		sessions: [],
		costUsd: 0,
		costEstimated: false,
		costMissing: 0,
		costCalls: 0,
		device: null,
		gate: null,
		...more,
	} as Step;
}

function gate(
	nodeId: string,
	answer: string | null,
	more: { note?: string; deadline?: boolean; waitMs?: number } = {},
): { step: Step; asked: RunDetail["gates"][number] } {
	const openedAt = clock;
	const closedAt = openedAt + (more.waitMs ?? 60_000);
	const asked = step(nodeId, answer, { nodeType: "decision" });
	clock = closedAt;
	return {
		step: {
			...asked,
			startedAt: openedAt,
			endedAt: answer === null ? null : closedAt,
			outputs: more.note ? { note: more.note } : {},
			gate: {
				question: "Go on?",
				choices: [],
				openedAt,
				deadline: more.deadline ? { at: clock + 1, choose: "go" } : null,
			},
		} as Step,
		asked: {
			openedAt,
			closedAt: answer === null ? null : closedAt,
			answeredBy: answer === null ? null : "person",
		},
	};
}

function run(
	steps: (Step | ReturnType<typeof gate>)[],
	more: Partial<RunDetail> & { edges?: Edge[] } = {},
): RunDetail {
	next += 1;
	const { edges = [], ...fields } = more;
	return {
		id: `run-${next}`,
		flowName: "night",
		status: "finished",
		result: "done",
		endReason: "finished",
		metrics: NO_METRICS,
		createdAt: clock,
		trigger: { kind: "manual" },
		warnings: [],
		resumes: [],
		flow: { edges } as unknown as RunDetail["flow"],
		steps: steps.map((s) => ("step" in s ? s.step : s)),
		gates: steps.flatMap((s) => ("asked" in s ? [s.asked] : [])),
		...fields,
	} as RunDetail;
}

const edge = (
	from: string,
	outcome: string,
	to: string,
	max?: number,
): Edge => ({
	id: `${from}-${outcome}`,
	from,
	outcome,
	to,
	...(max ? { max } : {}),
});

describe("where runs stop", () => {
	test("an outcome no path leaves stops runs: draw where it goes", () => {
		const runs = [1, 2].map(() =>
			run([step("branch", "failed")], {
				status: "failed",
				edges: [edge("branch", "ready", "build")],
			}),
		);
		expect(nextMoves(runs)[0]).toMatchObject({
			kind: "edge",
			nodeId: "branch",
			outcome: "failed",
			runs: 2,
			runId: runs[1]?.id,
		});
		expect(nextMoves(runs).some((move) => move.kind === "endsRuns")).toBe(
			false,
		);
	});

	test("an End node that ends a run as failed is the flow's own choice", () => {
		const moves = nextMoves([
			run(
				[
					step("branch", "failed"),
					step("give_up", "failed", { nodeType: "end" }),
				],
				{
					status: "failed",
					edges: [edge("branch", "failed", "give_up")],
				},
			),
		]);
		expect(moves.some((move) => move.kind === "edge")).toBe(false);
	});

	test("an outcome whose paths all reached their max: a loop ran out of rounds", () => {
		const moves = nextMoves([
			run([step("slide", "capture")], {
				status: "failed",
				edges: [edge("slide", "capture", "place", 4)],
			}),
		]);
		expect(moves[0]).toMatchObject({ kind: "loopLimit", nodeId: "slide" });
	});

	test("a usage limit or a failed hand-off is the setup, not the flow", () => {
		const moves = nextMoves([
			run([step("spec", null)], {
				status: "failed",
				endReason: "agent.usage_limit",
			}),
			run([step("spec", "error", { handOffFailed: "receive" })], {
				status: "failed",
				endReason: "_OTHER",
			}),
		]);
		expect(moves.map((move) => move.kind === "setup" && move.cause)).toEqual(
			expect.arrayContaining(["usageLimit", "handoff"]),
		);
	});

	test("a hand-off fails on either side: both count, by the fact and not by the words", () => {
		const failed = { status: "failed", endReason: "_OTHER" } as const;
		const moves = nextMoves([
			run(
				[
					step("spec", "error", {
						handOffFailed: "send",
						error:
							"The run's work on laptop cannot move to host. It has changes that are not committed.",
					}),
				],
				failed,
			),
			run([step("spec", "error", { handOffFailed: "receive" })], failed),
			run(
				[
					step("spec", "error", {
						error: "host could not take the run's work from laptop.",
					}),
				],
				failed,
			),
		]);
		expect(moves).toContainEqual(
			expect.objectContaining({ kind: "setup", cause: "handoff", runs: 2 }),
		);
	});

	test("a guard that stopped runs", () => {
		const moves = nextMoves([
			run([step("fix", null)], {
				status: "failed",
				endReason: "guard.looping",
			}),
		]);
		expect(moves[0]).toMatchObject({
			kind: "guard",
			guard: "looping",
			runs: 1,
		});
	});
});

describe("what a person does at a Gate", () => {
	test("the same answer 4 of 5 times or more: let it go on", () => {
		const runs = [1, 2, 3, 4].map(() => run([gate("review", "ready")]));
		expect(nextMoves(runs)[0]).toMatchObject({
			kind: "sameAnswer",
			nodeId: "review",
			choice: "ready",
			times: 4,
			of: 4,
			deadline: false,
		});
	});

	test("answers that vary, with notes: the work before the Gate needs better instructions", () => {
		const runs = [
			run([
				step("slide", "written"),
				gate("review", "change", { note: "add the screenshots" }),
			]),
			run([step("slide", "written"), gate("review", "approve")]),
			run([
				step("slide", "written"),
				gate("review", "change", { note: "too long" }),
			]),
		];
		expect(nextMoves(runs)).toContainEqual(
			expect.objectContaining({
				kind: "notes",
				nodeId: "review",
				step: "slide",
				notes: 2,
				lastNote: "too long",
			}),
		);
	});

	test("runs that waited most of their time: the Gate that waited longest", () => {
		const runs = [1, 2].map(() =>
			run([gate("approve", "go", { waitMs: 3 * 60 * 60_000 })], {
				metrics: {
					wallMs: 4 * 60 * 60_000,
					agentMs: 60 * 60_000,
					gateWaitMs: 3 * 60 * 60_000,
				} as RunDetail["metrics"],
			}),
		);
		expect(nextMoves(runs)).toContainEqual(
			expect.objectContaining({
				kind: "wait",
				nodeId: "approve",
				share: 0.75,
				waitMs: 3 * 60 * 60_000,
			}),
		);
	});
});

describe("steps that loop", () => {
	test("a loop back counts once, at the step it goes back to", () => {
		const walk = () => [
			step("slide", "capture"),
			step("place", "live", { nodeType: "decision" }),
			step("capture", "broken", { nodeType: "command" }),
			step("slide", "capture", { visit: 2 }),
			step("place", "live", { nodeType: "decision", visit: 2 }),
			step("capture", "taken", { nodeType: "command", visit: 2 }),
		];
		const moves = nextMoves([run(walk()), run(walk()), run(walk())]);
		const loops = moves.filter((move) => move.kind === "loop");
		expect(loops).toHaveLength(1);
		expect(loops[0]).toMatchObject({
			nodeId: "slide",
			from: "capture",
			outcome: "broken",
			times: 3,
			rounds: 2,
		});
	});
});

describe("over all the runs", () => {
	test("few rated runs, and most runs with nothing to do", () => {
		const runs = [1, 2, 3, 4, 5].map((i) =>
			run([step("look", "none")], {
				result: i <= 3 ? "nothing-to-do" : "done",
			}),
		);
		const kinds = nextMoves(runs).map((move) => move.kind);
		expect(kinds).toContain("rate");
		expect(kinds).toContain("nothing");
	});

	test("no runs, no moves", () => {
		expect(nextMoves([])).toEqual([]);
	});
});

describe("what the runs of the whole range show", () => {
	const one = [run([step("build", "pass")])];
	let n = 0;
	const asks = (
		list: readonly (readonly [prompt: string, outcome: string, usd?: number])[],
		nodeId = "triage",
	): RunMoveFacts[] =>
		list.map(([prompt, outcome, usd = 0.5]) => ({
			runId: `across-${++n}`,
			asks: [{ nodeId, prompt, outcome, usd }],
			gates: [],
		}));
	const gates = (
		list: readonly ("person" | "deadline" | null)[],
		deadline = true,
	): RunMoveFacts[] =>
		list.map((by) => ({
			runId: `across-${++n}`,
			asks: [],
			gates: [{ nodeId: "review", by, deadline }],
		}));
	const repeat = <T>(times: number, value: T): T[] =>
		Array.from({ length: times }, () => value);

	test("a step that gets the same question again and gives the same outcome: put what changes into it", () => {
		const across = asks([
			...repeat(7, ["item 1", "not ready"] as const),
			["item 2", "done"],
			["item 3", "done"],
			["item 2", "done"],
			["item 4", "done"],
			["item 5", "done"],
		]);
		const moves = nextMoves(one, across);
		expect(moves).toContainEqual({
			kind: "sameQuestion",
			nodeId: "triage",
			same: 7,
			asked: 12,
			usd: 3.5,
			runId: across[9]?.runId as string,
		});
	});

	test("the same question with another outcome is no repeat", () => {
		const across = asks([
			...repeat(4, ["item 1", "not ready"] as const),
			["item 1", "done"],
			["item 1", "not ready"],
			["item 1", "done"],
			["item 1", "not ready"],
		]);
		expect(nextMoves(one, across)).not.toContainEqual(
			expect.objectContaining({ kind: "sameQuestion" }),
		);
	});

	test("a step that repeats a few times gets no hint", () => {
		const few = asks(repeat(5, ["item 1", "not ready"] as const));
		expect(nextMoves(one, few)).not.toContainEqual(
			expect.objectContaining({ kind: "sameQuestion" }),
		);
	});

	test("repeats that are under a third of the steps get no hint", () => {
		const fresh = Array.from(
			{ length: 14 },
			(_, i) => [`item ${i + 10}`, "done"] as const,
		);
		const across = asks([
			...repeat(6, ["item 1", "not ready"] as const),
			...fresh,
		]);
		expect(nextMoves(one, across)).not.toContainEqual(
			expect.objectContaining({ kind: "sameQuestion" }),
		);
		expect(nextMoves(one, across.slice(0, 15))).toContainEqual(
			expect.objectContaining({ kind: "sameQuestion", same: 5, asked: 15 }),
		);
	});

	test("the question of one step is not the question of another step", () => {
		const across = [
			...asks(repeat(3, ["item 1", "not ready"] as const), "triage"),
			...asks(repeat(3, ["item 1", "not ready"] as const), "check"),
		];
		expect(nextMoves(one, across)).not.toContainEqual(
			expect.objectContaining({ kind: "sameQuestion" }),
		);
	});

	test("a Gate whose deadline answers: nobody answers it", () => {
		const across = gates(repeat(5, "deadline" as const));
		expect(nextMoves(one, across)).toContainEqual({
			kind: "noAnswer",
			nodeId: "review",
			byDeadline: 5,
			left: 0,
			asked: 5,
			deadline: true,
			runId: across[4]?.runId as string,
		});
	});

	test("runs that ended while a Gate waited count with the deadline answers", () => {
		const across = [
			...gates(["person", "deadline", null, "deadline"]),
			...gates(["person"]),
		];
		expect(nextMoves(one, across)).toContainEqual({
			kind: "noAnswer",
			nodeId: "review",
			byDeadline: 2,
			left: 1,
			asked: 5,
			deadline: true,
			runId: across[3]?.runId as string,
		});
		expect(nextMoves(one, gates([null, null, null], false))).toContainEqual(
			expect.objectContaining({
				kind: "noAnswer",
				byDeadline: 0,
				left: 3,
				asked: 3,
				deadline: false,
			}),
		);
	});

	test("a Gate that a person answers most times, or that asked twice, gets no hint", () => {
		const mostly = gates([
			"person",
			"person",
			"person",
			"person",
			"deadline",
			"deadline",
			null,
		]);
		expect(nextMoves(one, mostly)).not.toContainEqual(
			expect.objectContaining({ kind: "noAnswer" }),
		);
		expect(nextMoves(one, gates(["deadline", null]))).not.toContainEqual(
			expect.objectContaining({ kind: "noAnswer" }),
		);
	});

	test("a Gate that nobody answers replaces the hint to give the Gate a deadline", () => {
		const waited = [1, 2].map(() =>
			run([gate("review", "go", { waitMs: 3 * 60 * 60_000 })], {
				metrics: {
					wallMs: 4 * 60 * 60_000,
					agentMs: 60 * 60_000,
					gateWaitMs: 3 * 60 * 60_000,
				} as RunDetail["metrics"],
			}),
		);
		expect(nextMoves(waited).map((move) => move.kind)).toContain("wait");
		const kinds = nextMoves(waited, gates(repeat(5, "deadline" as const))).map(
			(move) => move.kind,
		);
		expect(kinds).toContain("noAnswer");
		expect(kinds).not.toContain("wait");
	});

	test("a run that stops comes before both, and a Gate nobody answers before a repeated question", () => {
		const stopped = [1, 2].map(() =>
			run([step("branch", "failed")], {
				status: "failed",
				edges: [edge("branch", "ready", "build")],
			}),
		);
		const across = [
			...asks(repeat(30, ["item 1", "not ready"] as const)),
			...gates(repeat(30, "deadline" as const)),
		];
		expect(nextMoves(stopped, across).map((move) => move.kind)).toEqual([
			"edge",
			"noAnswer",
			"sameQuestion",
		]);
	});
});
