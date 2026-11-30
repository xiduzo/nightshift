import { measuredModel, queryFor } from "./embedding-model";

export type KnowledgeMeaningReady =
	| "ready"
	| "no-ollama"
	| "no-model"
	| "downloading";

export type MeaningEmbeddings = {
	embedDocuments(texts: string[]): Promise<number[][]>;
	embedQuery(text: string): Promise<number[]>;
};

export type KnowledgeMeaning = {
	model: string;
	embeddings: MeaningEmbeddings;
	query(text: string): string;
	ready(): Promise<KnowledgeMeaningReady>;
	where?: string | null;
	downloaded?(): number | null;
	floor?: number;
	closeAt?: number;
	closeNotesAt?: number;
};

type MeaningEmbedder = Pick<
	KnowledgeMeaning,
	"model" | "embeddings" | "ready" | "where" | "downloaded"
>;

export function measuredMeaning(
	embedder: MeaningEmbedder | null,
): KnowledgeMeaning | null {
	if (!embedder) return null;
	const { model } = embedder;
	const measured = measuredModel(model);
	const floor = measured?.floor;
	const closeAt = measured?.closeAt;
	const closeNotesAt = measured?.closeNotesAt;
	return {
		...embedder,
		query: (text) => queryFor(model, text),
		...(floor !== undefined ? { floor } : {}),
		...(closeAt !== undefined ? { closeAt } : {}),
		...(closeNotesAt !== undefined ? { closeNotesAt } : {}),
	};
}

export type KnowledgeMeaningStatus = {
	state:
		| "off"
		| "turned-off"
		| Exclude<KnowledgeMeaningReady, "ready">
		| "preparing"
		| "failed"
		| "on";
	model: string | null;
	done: number;
	total: number;
	where: string | null;
	percent: number | null;
};

export function leftOn(
	read?: (projectId: string) => Promise<boolean>,
): (projectId: string) => Promise<boolean> {
	return (projectId) =>
		read ? read(projectId).catch(() => true) : Promise.resolve(true);
}
