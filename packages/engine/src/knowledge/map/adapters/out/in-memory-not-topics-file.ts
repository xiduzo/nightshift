import type { NotTopicsFile } from "../../application/ports";

export function inMemoryNotTopicsFile() {
	const twin = {
		files: new Map<string, string>(),
		writes: [] as { projectId: string; text: string }[],
		async read(projectId: string) {
			return twin.files.get(projectId) ?? null;
		},
		async write(projectId: string, text: string) {
			twin.writes.push({ projectId, text });
			twin.files.set(projectId, text);
		},
	};
	return twin satisfies NotTopicsFile;
}

export type InMemoryNotTopicsFile = ReturnType<typeof inMemoryNotTopicsFile>;
