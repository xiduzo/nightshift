import type { QuestionSetFile } from "../../application/ports";

export function inMemoryQuestionSetFile() {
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
	return twin satisfies QuestionSetFile;
}

export type InMemoryQuestionSetFile = ReturnType<
	typeof inMemoryQuestionSetFile
>;
