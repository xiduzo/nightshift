import type { KnowledgeMeaningStatus } from "../domain/meaning";
import { readinessOf, type VectorStates } from "../domain/vector-states";
import type { MeaningModel, SearchIndex } from "./ports";
import type { KnowledgeRefresh } from "./refresh-search-index";

export type ReadMeaningStatusPorts = {
	index: Pick<SearchIndex, "healing" | "sectionCount" | "vectorsFor">;
	meaning: MeaningModel;
	meaningOn(projectId: string): Promise<boolean>;
	refresh(request: { projectId: string }): Promise<KnowledgeRefresh>;
	states: Pick<VectorStates, "heardReady" | "stateOf">;
	prepare(request: { projectId: string }): void;
};

export type ReadMeaningStatus = { projectId: string };

export const readMeaningStatus =
	(ports: ReadMeaningStatusPorts) =>
	async ({ projectId }: ReadMeaningStatus): Promise<KnowledgeMeaningStatus> => {
		const { index, states } = ports;
		const meaning = ports.meaning.current();
		if (!meaning) {
			return {
				state: "off",
				model: null,
				done: 0,
				total: 0,
				where: null,
				percent: null,
			};
		}
		const where = meaning.where ?? null;
		if (!(await ports.meaningOn(projectId))) {
			return {
				state: "turned-off",
				model: meaning.model,
				done: 0,
				total: 0,
				where,
				percent: null,
			};
		}
		const ready = await readinessOf(meaning, states, console.info);
		if (ready !== "ready") {
			return {
				state: ready,
				model: meaning.model,
				done: 0,
				total: 0,
				where,
				percent: ready === "downloading" ? (meaning.downloaded?.() ?? 0) : null,
			};
		}
		return index.healing(async () => {
			await ports.refresh({ projectId });
			const total = index.sectionCount(projectId);
			const vectors = index.vectorsFor(projectId, meaning);
			if (states.stateOf(projectId) === "ready") {
				return {
					state: "on",
					model: meaning.model,
					done: total,
					total,
					where,
					percent: null,
				};
			}
			ports.prepare({ projectId });
			return {
				state: states.stateOf(projectId) === "failed" ? "failed" : "preparing",
				model: meaning.model,
				done: Math.min(vectors.count(), total),
				total,
				where,
				percent: null,
			};
		});
	};
