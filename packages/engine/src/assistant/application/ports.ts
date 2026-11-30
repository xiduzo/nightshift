import type {
	KeptAnswerCost,
	SentAnswerCost,
	ServedAnswerCost,
} from "../domain/answer-costs";

export type AnswerCostStore = {
	add(cost: KeptAnswerCost): Promise<void>;
	list(spaceId: string, since?: number): Promise<KeptAnswerCost[]>;
};

export type AnswerCostShare = {
	unsent(spaces: readonly string[], limit: number): Promise<SentAnswerCost[]>;
	sent(keys: readonly string[], now: number): Promise<void>;
	cursors(spaces: readonly string[]): Promise<Record<string, number>>;
	ingest(rows: readonly ServedAnswerCost[], now: number): Promise<void>;
	take(
		rows: readonly SentAnswerCost[],
		from: { deviceId: string; personId: string },
	): Promise<string[]>;
	after(input: {
		spaces: readonly string[];
		cursors: Readonly<Record<string, number>>;
		selfId: string;
		limit: number;
	}): Promise<ServedAnswerCost[]>;
};
