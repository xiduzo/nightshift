type EmbeddingModel = {
	name: string;
	instruct: string | null;
	floor: number;
	closeAt: number;
	closeNotesAt: number;
	measuredOn: string;
};

const QWEN3: EmbeddingModel = {
	name: "qwen3-embedding:0.6b",
	instruct:
		"Instruct: Given a question, retrieve passages of project documentation that answer it\nQuery:",
	floor: 0.5,
	closeAt: 0.6,
	closeNotesAt: 0.78,
	measuredOn:
		"This repository's docs/, 42 files, 1 153 sections, 2026-10-31: docs/research/knowledge-vectors.md §3.4. Checked with the heading path, 55 files, 1 413 sections, 2026-11-04: docs/knowledge.md. The line for close files on the same docs, 2026-11-04: docs/knowledge.md, The Map. The line for close notes, on written notes of no real project, 2026-11-05: docs/knowledge.md, Close notes",
};

export const DEFAULT_EMBEDDING_MODEL = QWEN3.name;

const MEASURED: readonly EmbeddingModel[] = [QWEN3];

export const measuredModel = (name: string) =>
	MEASURED.find((model) => model.name === name);

export function queryFor(name: string, text: string): string {
	const family = (model: string) => model.split(":")[0];
	const instruct = MEASURED.find(
		(model) => family(model.name) === family(name),
	)?.instruct;
	return instruct ? `${instruct}${text}` : text;
}
