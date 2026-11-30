import type { VectorIndexing } from "../../application/ports";

export function inMemoryVectorIndexing() {
	const vectors = new Map<string, Set<string>>();
	let failure: unknown = null;
	const twin = {
		calls: [] as { projectId: string; model: string; ids: string[] }[],
		failNext(error: unknown) {
			failure = error;
		},
		count: (projectId: string) => vectors.get(projectId)?.size ?? 0,
		async index(
			...[projectId, model, sections]: Parameters<VectorIndexing["index"]>
		) {
			const ids = sections.map((section) => section.section_id);
			twin.calls.push({ projectId, model: model.model, ids });
			if (failure !== null) {
				const error = failure;
				failure = null;
				throw error;
			}
			vectors.set(projectId, new Set(ids));
		},
	};
	return twin satisfies VectorIndexing;
}

export type InMemoryVectorIndexing = ReturnType<typeof inMemoryVectorIndexing>;
