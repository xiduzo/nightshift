import type { VectorIndexing } from "../../application/ports";

export function inMemoryVectorIndexing() {
	const vectors = new Map<string, Map<string, Set<string>>>();
	let failure: unknown = null;
	let embedded = 0;
	const twin = {
		calls: [] as { projectId: string; model: string; ids: string[] }[],
		failNext(error: unknown) {
			failure = error;
		},
		embedded: () => embedded,
		count: (projectId: string) =>
			[...(vectors.get(projectId)?.values() ?? [])].reduce(
				(sum, ids) => sum + ids.size,
				0,
			),
		async index(
			...[projectId, model, change]: Parameters<VectorIndexing["index"]>
		) {
			const ids = change.sections.map((section) => section.section_id);
			twin.calls.push({ projectId, model: model.model, ids });
			if (failure !== null) {
				const error = failure;
				failure = null;
				throw error;
			}
			const had = new Set(
				[...(vectors.get(projectId)?.values() ?? [])].flatMap((kept) => [
					...kept,
				]),
			);
			embedded += new Set(ids.filter((id) => !had.has(id))).size;
			const byPath = change.whole
				? new Map<string, Set<string>>()
				: (vectors.get(projectId) ?? new Map<string, Set<string>>());
			for (const file of change.files) byPath.delete(file.path);
			for (const path of change.gone) byPath.delete(path);
			for (const section of change.sections) {
				const kept = byPath.get(section.path) ?? new Set<string>();
				kept.add(section.section_id);
				byPath.set(section.path, kept);
			}
			vectors.set(projectId, byPath);
		},
	};
	return twin satisfies VectorIndexing;
}

export type InMemoryVectorIndexing = ReturnType<typeof inMemoryVectorIndexing>;
