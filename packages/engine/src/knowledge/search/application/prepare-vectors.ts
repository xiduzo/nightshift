import { readinessOf, type VectorStates } from "../domain/vector-states";
import type { MeaningModel, SearchIndex, VectorIndexing } from "./ports";

export type PrepareVectorsPorts = {
	index: Pick<
		SearchIndex,
		| "isOpen"
		| "opening"
		| "vectorsFor"
		| "sectionsToEmbed"
		| "markEmbedded"
		| "vectorModel"
		| "resetVectors"
	>;
	indexing: VectorIndexing;
	meaning: MeaningModel;
	meaningOn(projectId: string): Promise<boolean>;
	states: VectorStates;
	clock: () => number;
};

export type PrepareVectors = { projectId: string };

export const prepareVectors = (ports: PrepareVectorsPorts) => {
	const { index, states, clock } = ports;

	function request({ projectId }: PrepareVectors): void {
		if (!ports.meaning.current() || !index.isOpen()) return;
		if (!states.mayQueue(projectId, clock())) return;
		states.move(projectId, "queued", clock());
		states.enqueue(() => prepare(projectId));
	}

	async function prepare(projectId: string): Promise<void> {
		const model = ports.meaning.current();
		if (
			!model ||
			!index.isOpen() ||
			!(await ports.meaningOn(projectId)) ||
			(await readinessOf(model, states, console.info)) !== "ready" ||
			!index.isOpen()
		) {
			states.move(projectId, "idle", clock());
			return;
		}
		const project = states.projectOf(projectId);
		const opening = index.opening();
		try {
			index.vectorsFor(projectId, model);
			project.behind = false;
			states.move(projectId, "preparing", clock());
			const change = index.sectionsToEmbed(projectId);
			await ports.indexing.index(projectId, model, change);
			const nowModel = index.vectorModel();
			if (nowModel !== null && nowModel !== model.model) {
				index.resetVectors(nowModel);
			} else {
				index.markEmbedded(projectId, change);
			}
		} catch (error) {
			if (!index.isOpen() || index.opening() !== opening) {
				states.move(projectId, "idle", clock());
				return;
			}
			project.failedAt = clock();
			console.warn(
				"Knowledge search could not prepare its search by meaning:",
				error,
			);
			states.move(projectId, "failed", clock(), error);
			return;
		}
		if (project.behind) {
			states.move(projectId, "idle", clock());
			request({ projectId });
			return;
		}
		states.move(projectId, "ready", clock());
		index
			.vectorsFor(projectId, model)
			.warm()
			.catch((error: unknown) =>
				console.warn("Knowledge search could not read its vectors:", error),
			);
	}

	return request;
};
