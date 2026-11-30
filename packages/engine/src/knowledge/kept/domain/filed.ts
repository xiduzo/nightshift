import {
	type LearningScope,
	type LearningState,
	learningPathIn,
	learningScopeAt,
	PROJECT_SCOPE,
	parseLearningNotes,
} from "@nightshift/flows";

const MAX_KEPT_FILES = 500;

export type FiledNote = {
	file: string;
	changedAt: number;
	scope: LearningScope;
	note: ReturnType<typeof parseLearningNotes>[number];
};

type ContentRef = { kind: "content"; spaceId: string; sha256: string };

export type FiledReads = {
	status: { spaceOf(projectId: string): Promise<string | null> };
	documents: {
		open(projectId: string): Promise<{
			entries(): ReadonlyMap<string, { sha256: string; changedAt: number }>;
		}>;
	};
	archive: { here: { read(ref: ContentRef): Promise<Uint8Array | null> } };
};

export async function filedNotes(
	reads: FiledReads,
	projectId: string,
	folder: LearningState,
): Promise<FiledNote[]> {
	const { status, documents, archive } = reads;
	const spaceId = await status.spaceOf(projectId);
	if (spaceId === null) return [];
	const keptPath = (path: string) =>
		folder === "accepted"
			? learningPathIn(path, "accepted", "retired") && path
			: learningPathIn(path, folder, "accepted");
	const files = [...(await documents.open(projectId)).entries()]
		.filter(([path]) => keptPath(path) !== null)
		.sort(([, a], [, b]) => b.changedAt - a.changedAt)
		.slice(0, MAX_KEPT_FILES)
		.sort(([a], [b]) => (a < b ? -1 : 1));
	const notes = await Promise.all(
		files.map(async ([path, entry]) => {
			const content = await archive.here
				.read({ kind: "content", spaceId, sha256: entry.sha256 })
				.catch(() => null);
			if (!content) return [];
			const scope = learningScopeAt(keptPath(path) ?? "") ?? PROJECT_SCOPE;
			return parseLearningNotes(new TextDecoder().decode(content)).map(
				(note): FiledNote => ({
					file: path,
					changedAt: entry.changedAt,
					scope,
					note,
				}),
			);
		}),
	);
	return notes.flat();
}
