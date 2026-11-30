import type { MeaningModel, SearchIndex } from "./ports";
import type { KnowledgeRefresh } from "./refresh-search-index";

export type ReadMapStampPorts = {
	index: Pick<SearchIndex, "healing" | "mapStamp">;
	meaning: MeaningModel;
	meaningOn(projectId: string): Promise<boolean>;
	refresh(request: { projectId: string }): Promise<KnowledgeRefresh>;
};

export type ReadMapStamp = { projectId: string };

export const readMapStamp =
	(ports: ReadMapStampPorts) =>
	async ({ projectId }: ReadMapStamp): Promise<string> => {
		const meaning = ports.meaning.current();
		const closeAt = meaning?.closeAt ?? null;
		const on = closeAt !== null && (await ports.meaningOn(projectId));
		return ports.index.healing(async () => {
			await ports.refresh({ projectId });
			return JSON.stringify([
				closeAt,
				on ? meaning?.model : null,
				ports.index.mapStamp(projectId),
			]);
		});
	};
