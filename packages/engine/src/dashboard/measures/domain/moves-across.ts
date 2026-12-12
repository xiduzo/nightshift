import type { FlowMove } from "./changes-types";

export type AskIn = {
	nodeId: string;
	prompt: string;
	outcome: string;
	usd: number;
};

export type GateEndIn = {
	nodeId: string;
	by: "person" | "deadline" | null;
	deadline: boolean;
};

export type RunMoveFacts = {
	runId: string;
	asks: readonly AskIn[];
	gates: readonly GateEndIn[];
};

export type WeightedMove = { weight: number; move: FlowMove };

const SAME_QUESTIONS = 5;
const SAME_QUESTION_SHARE = 1 / 3;
const NO_ANSWERS = 3;
const NO_ANSWER_SHARE = 1 / 2;
const MOST = 9;

function sameQuestionMoves(runs: readonly RunMoveFacts[]): WeightedMove[] {
	type Tally = {
		asked: number;
		same: number;
		usd: number;
		runId: string;
		last: Map<string, string>;
	};
	const steps = new Map<string, Tally>();
	for (const run of runs) {
		for (const ask of run.asks) {
			const tally: Tally = steps.get(ask.nodeId) ?? {
				asked: 0,
				same: 0,
				usd: 0,
				runId: run.runId,
				last: new Map(),
			};
			tally.asked++;
			if (tally.last.get(ask.prompt) === ask.outcome) {
				tally.same++;
				tally.usd += ask.usd;
				tally.runId = run.runId;
			}
			tally.last.set(ask.prompt, ask.outcome);
			steps.set(ask.nodeId, tally);
		}
	}
	const out: WeightedMove[] = [];
	for (const [nodeId, { asked, same, usd, runId }] of steps) {
		if (same < SAME_QUESTIONS || same < asked * SAME_QUESTION_SHARE) continue;
		out.push({
			weight: 48 + Math.min(same, MOST),
			move: { kind: "sameQuestion", nodeId, same, asked, usd, runId },
		});
	}
	return out;
}

function noAnswerMoves(runs: readonly RunMoveFacts[]): WeightedMove[] {
	type Tally = {
		asked: number;
		byDeadline: number;
		left: number;
		deadline: boolean;
		runId: string;
	};
	const gates = new Map<string, Tally>();
	for (const run of runs) {
		for (const gate of run.gates) {
			const tally: Tally = gates.get(gate.nodeId) ?? {
				asked: 0,
				byDeadline: 0,
				left: 0,
				deadline: false,
				runId: run.runId,
			};
			tally.asked++;
			tally.deadline ||= gate.deadline;
			if (gate.by !== "person") {
				if (gate.by === "deadline") tally.byDeadline++;
				else tally.left++;
				tally.runId = run.runId;
			}
			gates.set(gate.nodeId, tally);
		}
	}
	const out: WeightedMove[] = [];
	for (const [nodeId, tally] of gates) {
		const nobody = tally.byDeadline + tally.left;
		if (nobody < NO_ANSWERS || nobody < tally.asked * NO_ANSWER_SHARE) continue;
		out.push({
			weight: 55 + Math.min(nobody, MOST),
			move: { kind: "noAnswer", nodeId, ...tally },
		});
	}
	return out;
}

export function acrossMoves(runs: readonly RunMoveFacts[]): WeightedMove[] {
	return [...sameQuestionMoves(runs), ...noAnswerMoves(runs)];
}
