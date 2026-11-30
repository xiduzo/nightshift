import type { MeaningModel, SearchIndex } from "./ports";
import type { KnowledgeRefresh } from "./refresh-search-index";

export type ReadIndexForMapPorts = {
	index: Pick<
		SearchIndex,
		"healing" | "files" | "sectionTexts" | "storedVectors"
	>;
	meaning: MeaningModel;
	meaningOn(projectId: string): Promise<boolean>;
	refresh(request: { projectId: string }): Promise<KnowledgeRefresh>;
};

type MapLimits = {
	maxBytes: number;
	maxBytesPerFile: number;
	maxVectors: number;
};

export type ReadIndexForMap = { projectId: string; limits: MapLimits };

export type IndexForMap = {
	files: string[];
	read: { path: string; sections: string[] }[];
	filesLeftOut: number;
	vectors: { path: string; vector: Float32Array }[];
	closeAt: number | null;
};

export const readIndexForMap =
	(ports: ReadIndexForMapPorts) =>
	async ({ projectId, limits }: ReadIndexForMap): Promise<IndexForMap> => {
		const { index } = ports;
		const meaning = ports.meaning.current();
		const closeAt = meaning?.closeAt ?? null;
		const on = closeAt !== null && (await ports.meaningOn(projectId));
		return index.healing(async () => {
			await ports.refresh({ projectId });
			return {
				files: [...index.files(projectId).keys()],
				...index.sectionTexts(projectId, limits),
				vectors:
					meaning && on
						? index.storedVectors(projectId, meaning.model, limits.maxVectors)
						: [],
				closeAt,
			};
		});
	};
