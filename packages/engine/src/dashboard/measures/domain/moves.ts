import { PATTERN_RUNS, sameAnswer } from "../../../run-status";
import type { RunDetailIn } from "./runs";

type StepSummary = RunDetailIn["steps"][number];

import type { FlowMove, MoveGuard, MoveSetupCause } from "./changes-types";
import {
	acrossMoves,
	type RunMoveFacts,
	type WeightedMove,
} from "./moves-across";

export const MOVE_RUNS = PATTERN_RUNS;

const WAIT_SHARE = 0.4;
const LOOP_ROUNDS = 1.5;
const UNSURE_SHARE = 0.5;
const LATE_MS = 15 * 60_000;
const MIN_RUNS = 5;

const SETUP_ENDS = {
	"agent.usage_limit": "usageLimit",
	"agent.network": "network",
	"agent.signed_out": "signedOut",
} as const;

const GUARD_ENDS: Record<string, MoveGuard> = {
	"guard.budget": "budget",
	"guard.turns": "turns",
	"guard.looping": "looping",
	"guard.max_steps": "max_steps",
};

type Weighted = WeightedMove;

function topLevel(run: RunDetailIn): StepSummary[] {
	return run.steps.filter((step) => step.scope === null);
}

function median(values: readonly number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function bump(map: Map<string, number>, key: string) {
	map.set(key, (map.get(key) ?? 0) + 1);
}

class Tally {
	readonly counts = new Map<string, { n: number; runId: string }>();
	add(key: string, runId: string) {
		const entry = this.counts.get(key) ?? { n: 0, runId };
		entry.n++;
		entry.runId = runId;
		this.counts.set(key, entry);
	}
}

function endMoves(runs: readonly RunDetailIn[]): Weighted[] {
	const edges = new Tally();
	const limits = new Tally();
	const setup = new Tally();
	const guards = new Tally();
	for (const run of runs) {
		const setupEnd =
			SETUP_ENDS[run.endReason as keyof typeof SETUP_ENDS] ??
			(run.steps.some((step) => step.handOffFailed !== undefined)
				? "handoff"
				: undefined);
		if (setupEnd) {
			setup.add(setupEnd, run.id);
			continue;
		}
		const guard = run.endReason ? GUARD_ENDS[run.endReason] : undefined;
		if (guard) guards.add(guard, run.id);
		if (run.status !== "failed") continue;
		const last = topLevel(run).at(-1);
		if (!last?.outcome || last.error || last.nodeType === "end") continue;
		const leaving = run.flow.edges.filter(
			(edge) => edge.from === last.nodeId && edge.outcome === last.outcome,
		);
		const key = `${last.nodeId}\n${last.outcome}`;
		if (leaving.length === 0) edges.add(key, run.id);
		else if (leaving.every((edge) => edge.max !== undefined)) {
			limits.add(key, run.id);
		}
	}
	const out: Weighted[] = [];
	for (const [key, { n, runId }] of edges.counts) {
		const [nodeId = "", outcome = ""] = key.split("\n");
		out.push({
			weight: 90 + n,
			move: { kind: "edge", nodeId, outcome, runs: n, runId },
		});
	}
	for (const [key, { n, runId }] of limits.counts) {
		const [nodeId = "", outcome = ""] = key.split("\n");
		out.push({
			weight: 70 + n,
			move: { kind: "loopLimit", nodeId, outcome, runs: n, runId },
		});
	}
	for (const [cause, { n, runId }] of setup.counts) {
		out.push({
			weight: 80 + n,
			move: {
				kind: "setup",
				cause: cause as MoveSetupCause,
				runs: n,
				runId,
			},
		});
	}
	for (const [guard, { n, runId }] of guards.counts) {
		out.push({
			weight: 62 + n,
			move: { kind: "guard", guard: guard as MoveGuard, runs: n, runId },
		});
	}
	return out;
}

type GateTally = {
	nodeId: string;
	asked: number;
	answers: Map<string, number>;
	notes: string[];
	waited: number;
	deadline: boolean;
	step: string | null;
	runId: string;
};

function gateTallies(runs: readonly RunDetailIn[]): GateTally[] {
	const gates = new Map<string, GateTally>();
	for (const run of runs) {
		const steps = topLevel(run);
		steps.forEach((step, index) => {
			if (!step.gate) return;
			const gate: GateTally = gates.get(step.nodeId) ?? {
				nodeId: step.nodeId,
				asked: 0,
				answers: new Map(),
				notes: [],
				waited: 0,
				deadline: false,
				step: null,
				runId: run.id,
			};
			gate.asked++;
			gate.runId = run.id;
			gate.deadline ||= step.gate.deadline !== null;
			const by = run.gates.find(
				(asked) => asked.openedAt === step.gate?.openedAt,
			)?.answeredBy;
			const closedAt = step.endedAt ?? run.endedAt;
			if (closedAt !== null) gate.waited += closedAt - step.gate.openedAt;
			if (step.outcome && by === "person") {
				bump(gate.answers, step.outcome);
				const note = step.outputs.note;
				if (typeof note === "string" && note.trim()) gate.notes.push(note);
			}
			const judged = steps
				.slice(0, index)
				.reverse()
				.find((before) => before.nodeType === "agent");
			if (judged) gate.step = judged.nodeId;
			gates.set(step.nodeId, gate);
		});
	}
	return [...gates.values()];
}

function gateMoves(runs: readonly RunDetailIn[]): Weighted[] {
	const out: Weighted[] = [];
	const gates = gateTallies(runs);
	for (const gate of gates) {
		const same = sameAnswer(gate.answers);
		if (same) {
			out.push({
				weight: 75 + same.times,
				move: {
					kind: "sameAnswer",
					nodeId: gate.nodeId,
					...same,
					deadline: gate.deadline,
					runId: gate.runId,
				},
			});
		} else if (gate.notes.length >= 2) {
			out.push({
				weight: 65 + gate.notes.length,
				move: {
					kind: "notes",
					nodeId: gate.nodeId,
					step: gate.step,
					notes: gate.notes.length,
					lastNote: gate.notes.at(-1) ?? "",
					runId: gate.runId,
				},
			});
		}
	}

	let wall = 0;
	let wait = 0;
	let agent = 0;
	for (const run of runs) {
		wall += run.metrics.wallMs ?? 0;
		wait += run.metrics.gateWaitMs;
		agent += run.metrics.agentMs;
	}
	if (wall > 0 && wait / wall >= WAIT_SHARE) {
		const longest = [...gates].sort((a, b) => b.waited - a.waited)[0];
		const named = longest && longest.waited * 2 >= wait ? longest : null;
		out.push({
			weight: 50,
			move: {
				kind: "wait",
				nodeId: named?.nodeId ?? null,
				share: wait / wall,
				waitMs: named ? named.waited / named.asked : wait / runs.length,
				workMs: agent,
				runId: named?.runId ?? runs.at(-1)?.id ?? "",
			},
		});
	}
	return out;
}

function stepMoves(runs: readonly RunDetailIn[]): Weighted[] {
	type StepTally = {
		nodeType: string;
		runs: number;
		visits: number;
		failed: number;
		endedHere: number;
		costUsd: number;
		backFrom: Map<string, number>;
		runId: string;
	};
	const steps = new Map<string, StepTally>();
	const stalled = new Tally();
	for (const run of runs) {
		const walked = topLevel(run);
		const firstAt = new Map<string, number>();
		walked.forEach((step, index) => {
			if (!firstAt.has(step.nodeId)) firstAt.set(step.nodeId, index);
		});
		const seen = new Set<string>();
		walked.forEach((step, index) => {
			const tally: StepTally = steps.get(step.nodeId) ?? {
				nodeType: step.nodeType,
				runs: 0,
				visits: 0,
				failed: 0,
				endedHere: 0,
				costUsd: 0,
				backFrom: new Map(),
				runId: run.id,
			};
			if (!seen.has(step.nodeId)) tally.runs++;
			seen.add(step.nodeId);
			tally.visits++;
			tally.costUsd += step.costUsd;
			tally.runId = run.id;
			if (step.error) tally.failed++;
			const before = walked[index - 1];
			if (
				step.visit > 1 &&
				before &&
				!before.gate &&
				(before.nodeId === step.nodeId ||
					(firstAt.get(before.nodeId) ?? 0) > (firstAt.get(step.nodeId) ?? 0))
			) {
				bump(tally.backFrom, `${before.nodeId}\n${before.outcome ?? ""}`);
			}
			steps.set(step.nodeId, tally);
		});
		const last = walked.at(-1);
		if (last && run.status !== "finished") {
			const tally = steps.get(last.nodeId);
			if (tally) tally.endedHere++;
		}
		const stalledNodes = new Set(
			run.warnings
				.filter((warning) => warning.kind === "stalled" && warning.nodeId)
				.map((warning) => warning.nodeId as string),
		);
		for (const nodeId of stalledNodes) stalled.add(nodeId, run.id);
	}

	const out: Weighted[] = [];
	for (const [nodeId, tally] of steps) {
		if (tally.nodeType === "end" || tally.runs < 3) continue;
		const rounds = tally.visits / tally.runs;
		const back = [...tally.backFrom].sort((a, b) => b[1] - a[1])[0];
		if (rounds >= LOOP_ROUNDS && back) {
			const [key, times] = back;
			const [from = "", outcome = ""] = key.split("\n");
			out.push({
				weight: 45 + tally.visits - tally.runs,
				move: {
					kind: "loop",
					nodeId,
					from,
					outcome,
					times,
					rounds,
					extraUsd:
						(tally.costUsd / tally.visits) * (tally.visits - tally.runs),
					runId: tally.runId,
				},
			});
		}
		const broke = Math.max(tally.failed, tally.endedHere);
		if (
			tally.nodeType !== "decision" &&
			broke >= 2 &&
			broke * 5 >= tally.runs
		) {
			out.push({
				weight: 58 + broke,
				move: {
					kind: "endsRuns",
					nodeId,
					runs: broke,
					of: tally.runs,
					agent: tally.nodeType === "agent",
					runId: tally.runId,
				},
			});
		}
	}
	for (const [nodeId, { n, runId }] of stalled.counts) {
		if (n < 2) continue;
		out.push({
			weight: 40 + n,
			move: { kind: "stalled", nodeId, runs: n, runId },
		});
	}
	return out;
}

function deciderMoves(runs: readonly RunDetailIn[]): Weighted[] {
	const models = new Map<
		string,
		{ picked: number; unsure: number; tier: string | null; runId: string }
	>();
	for (const run of runs) {
		for (const row of run.metrics.ladder ?? []) {
			if (row.ladder !== "choice" || row.by !== "model") continue;
			const tally = models.get(row.nodeId) ?? {
				picked: 0,
				unsure: 0,
				tier: row.tier,
				runId: run.id,
			};
			tally.picked += row.picked ?? 0;
			tally.unsure += row.unsure ?? 0;
			tally.runId = run.id;
			models.set(row.nodeId, tally);
		}
	}
	const out: Weighted[] = [];
	for (const [nodeId, tally] of models) {
		if (tally.picked < 3 || tally.unsure / tally.picked < UNSURE_SHARE) {
			continue;
		}
		out.push({
			weight: 60 + tally.unsure,
			move: { kind: "unsure", nodeId, ...tally },
		});
	}
	return out;
}

function runMoves(runs: readonly RunDetailIn[]): Weighted[] {
	const out: Weighted[] = [];
	const newest = runs.at(-1)?.id ?? "";
	const late: number[] = [];
	let scheduled = 0;
	let lateRun = newest;
	let rated = 0;
	let useful = 0;
	let nothing = 0;
	for (const run of runs) {
		if (run.trigger.kind === "schedule") {
			scheduled++;
			const by = run.createdAt - run.trigger.at;
			if (by > LATE_MS) {
				late.push(by);
				lateRun = run.id;
			}
		}
		const answer = (run.metrics.scores ?? [])
			.filter((score) => score.score === "useful")
			.at(-1);
		if (answer) {
			rated++;
			if (answer.value > 0) useful++;
		}
		if (run.result === "nothing-to-do") nothing++;
	}
	if (late.length >= 2) {
		out.push({
			weight: 33,
			move: {
				kind: "late",
				late: late.length,
				scheduled,
				usualMs: median(late),
				runId: lateRun,
			},
		});
	}
	if (runs.length >= MIN_RUNS && rated * 10 < runs.length * 3) {
		out.push({
			weight: 35,
			move: { kind: "rate", rated, useful, runs: runs.length, runId: newest },
		});
	}
	if (runs.length >= MIN_RUNS && nothing * 2 >= runs.length) {
		out.push({
			weight: 28,
			move: { kind: "nothing", nothing, runs: runs.length, runId: newest },
		});
	}
	return out;
}

export function nextMoves(
	runs: readonly RunDetailIn[],
	across: readonly RunMoveFacts[] = [],
): FlowMove[] {
	if (runs.length === 0 && across.length === 0) return [];
	const ends = endMoves(runs);
	const explained = new Set(
		ends.flatMap(({ move }) =>
			move.kind === "edge" || move.kind === "loopLimit" ? [move.nodeId] : [],
		),
	);
	const wider = acrossMoves(across);
	const unanswered = new Set(
		wider.flatMap(({ move }) =>
			move.kind === "noAnswer" ? [move.nodeId] : [],
		),
	);
	return [
		...ends,
		...gateMoves(runs).filter(
			({ move }) =>
				!(
					move.kind === "wait" &&
					(move.nodeId === null
						? unanswered.size > 0
						: unanswered.has(move.nodeId))
				),
		),
		...stepMoves(runs).filter(
			({ move }) => !(move.kind === "endsRuns" && explained.has(move.nodeId)),
		),
		...deciderMoves(runs),
		...runMoves(runs),
		...wider,
	]
		.sort((a, b) => b.weight - a.weight)
		.map((weighted) => weighted.move);
}
