import type { KnowledgeMeaningStatus } from "./meaning";
import type { KnowledgeSearchMode } from "./ranking";

export const EVALUATION = {
	k: 5,
	depth: 20,
	ndcgK: 10,
	minQuestions: 20,
	minGainPoints: 10,
} as const;

export type EvaluatedQuestion = { query: string; answers: string[] };

type KnowledgeModeResult = {
	found: number;
	recall: number;
	mrr: number;
	allFound: number;
	ndcg: number;
};

export type KnowledgeEvaluationRow = {
	query: string;
	answers: string[];
	ranks: Record<KnowledgeSearchMode, number | null>;
};

type KnowledgeEvaluationAdvice =
	| "too-few"
	| "keep"
	| "turn-off"
	| "unavailable";

export type KnowledgeEvaluation = {
	at: number;
	questions: number;
	k: number;
	minQuestions: number;
	minGainPoints: number;
	meaning: KnowledgeMeaningStatus;
	modes: Record<KnowledgeSearchMode, KnowledgeModeResult | null>;
	rows: KnowledgeEvaluationRow[];
	advice: KnowledgeEvaluationAdvice;
};

export const MODES: readonly KnowledgeSearchMode[] = [
	"words",
	"meaning",
	"both",
];

export const measuredModes = (meaning: KnowledgeMeaningStatus) =>
	MODES.filter((mode) => mode === "words" || meaning.state === "on");

export const answerRanks = (
	answers: readonly string[],
	paths: readonly string[],
): number[] =>
	[...new Set(answers)]
		.map((answer) => paths.indexOf(answer) + 1)
		.filter((rank) => rank > 0);

export function modeResult(
	mode: KnowledgeSearchMode,
	measured: readonly KnowledgeSearchMode[],
	rows: readonly KnowledgeEvaluationRow[],
	ranksOf: Record<KnowledgeSearchMode, number[][]>,
): KnowledgeModeResult | null {
	if (!measured.includes(mode)) return null;
	const found = rows.filter((row) => {
		const rank = row.ranks[mode];
		return rank !== null && rank <= EVALUATION.k;
	}).length;
	const mrr =
		rows.reduce(
			(sum, row) => sum + 1 / (row.ranks[mode] ?? Number.POSITIVE_INFINITY),
			0,
		) / Math.max(rows.length, 1);
	const allFound = rows.filter(
		(row, i) =>
			(ranksOf[mode][i] ?? []).filter((rank) => rank <= EVALUATION.k).length ===
			new Set(row.answers).size,
	).length;
	const ndcg =
		rows.reduce(
			(sum, row, i) =>
				sum + ndcgOf(ranksOf[mode][i] ?? [], new Set(row.answers).size),
			0,
		) / Math.max(rows.length, 1);
	return {
		found,
		recall: rows.length === 0 ? 0 : found / rows.length,
		mrr,
		allFound,
		ndcg,
	};
}

function ndcgOf(ranks: readonly number[], answers: number): number {
	const gain = (rank: number) => 1 / Math.log2(rank + 1);
	const dcg = ranks
		.filter((rank) => rank <= EVALUATION.ndcgK)
		.reduce((sum, rank) => sum + gain(rank), 0);
	let ideal = 0;
	for (let rank = 1; rank <= Math.min(answers, EVALUATION.ndcgK); rank++) {
		ideal += gain(rank);
	}
	return ideal === 0 ? 0 : dcg / ideal;
}

export function adviceOf(
	questions: number,
	words: KnowledgeModeResult | null,
	both: KnowledgeModeResult | null,
): KnowledgeEvaluationAdvice {
	if (!words || !both) return "unavailable";
	if (questions < EVALUATION.minQuestions) return "too-few";
	const gain = (both.recall - words.recall) * 100;
	return gain >= EVALUATION.minGainPoints ? "keep" : "turn-off";
}
