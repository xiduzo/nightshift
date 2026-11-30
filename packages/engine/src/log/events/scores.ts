import type { JsonValue } from "@nightshift/flows";
import { isRecord } from "@nightshift/flows";

import type { EnginePayloads } from "./events";
import type { ScoreName } from "./run";

export type AnsweredBy = "person" | "deadline";

export type RunScore = {
	score: string;
	value: number;
	label: string | null;
	stepId: string | null;
	at: number;
	by: AnsweredBy | null;
};

export function answeredBy(
	payload: EnginePayloads["Scored"],
): AnsweredBy | null {
	return payload.score === "gate_decision" ? (payload.by ?? null) : null;
}

export function runScore(e: {
	stepId: string | null;
	at: number;
	payload: EnginePayloads["Scored"];
}): RunScore {
	return {
		score: e.payload.score,
		value: e.payload.value,
		label: e.payload.label,
		stepId: e.stepId,
		at: e.at,
		by: answeredBy(e.payload),
	};
}

const OWN_SCORES: ReadonlySet<string> = new Set<ScoreName>([
	"gate_decision",
	"useful",
	"pr_merged",
	"pr_closed",
	"reverted_within_7d",
]);

const FLOW_SCORE_NAME = /^[A-Za-z0-9_-]{1,64}$/;

export type FlowScore = { score: string; value: number };

export function flowScores(data: JsonValue | undefined): {
	scores: FlowScore[];
	refused: string[];
} {
	if (!isRecord(data)) {
		return { scores: [], refused: [] };
	}
	const raw = data.scores;
	if (raw === undefined) return { scores: [], refused: [] };
	if (!isRecord(raw)) {
		return {
			scores: [],
			refused: [
				'The step wrote "scores" that is not an object. Write names with numbers, such as {"scores": {"replicated": 1}}.',
			],
		};
	}
	const scores: FlowScore[] = [];
	const refused: string[] = [];
	for (const [score, value] of Object.entries(raw)) {
		if (OWN_SCORES.has(score)) {
			refused.push(
				`The step wrote the score "${score}". Night Shift keeps that name for itself. Choose another name.`,
			);
		} else if (!FLOW_SCORE_NAME.test(score)) {
			refused.push(
				`The step wrote the score "${score.slice(0, 80)}". Use letters, digits, _ and -, at most 64 characters.`,
			);
		} else if (
			typeof value !== "number" ||
			!Number.isFinite(value) ||
			value < 0
		) {
			refused.push(
				`The step wrote the score "${score}" without a number of 0 or more. Write a number, such as 1.`,
			);
		} else {
			scores.push({ score, value });
		}
	}
	return { scores, refused };
}
