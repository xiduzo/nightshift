import {
	keptLearningPath,
	type LearningScope,
	learningScopeAt,
	PROJECT_SCOPE,
	parseLearningNotes,
	retiredLearningPath,
} from "@nightshift/flows";

/**
 * The notes in the files of `learnings/accepted/` and `learnings/retired/`,
 * as the Space's document lists the files and this computer has their
 * content. It takes what it reads as functions (the use case's ports).
 */

/** Kept files each read takes, at most: the newest. */
const MAX_KEPT_FILES = 500;

/** One note of a kept or a retired file, as this computer has it. */
export type FiledNote = {
	/** Its file, by its path in the knowledge folder. */
	file: string;
	/** Epoch ms: when that file last changed. */
	changedAt: number;
	/** The scope the folder of its file gives it. */
	scope: LearningScope;
	note: ReturnType<typeof parseLearningNotes>[number];
};

type ContentRef = { kind: "content"; spaceId: string; sha256: string };

/** What the read of the document and the content asks. */
export type FiledReads = {
	status: { spaceOf(projectId: string): Promise<string | null> };
	documents: {
		open(projectId: string): Promise<{
			entries(): ReadonlyMap<string, { sha256: string; changedAt: number }>;
		}>;
	};
	archive: { here: { read(ref: ContentRef): Promise<Uint8Array | null> } };
};

/**
 * The notes of the files in one folder of the learnings, of every scope,
 * as this computer has them: the Host is not asked. `accepted`: what
 * people kept. `retired`: what a person retired (ADR 48). The newest
 * `MAX_KEPT_FILES` files, in the order of their paths.
 */
export async function filedNotes(
	reads: FiledReads,
	projectId: string,
	folder: "accepted" | "retired",
): Promise<FiledNote[]> {
	const { status, documents, archive } = reads;
	const spaceId = await status.spaceOf(projectId);
	if (spaceId === null) return [];
	// A retired file has the path of the kept file it came from, under its own folder.
	const keptPath = (path: string) =>
		folder === "accepted"
			? retiredLearningPath(path) && path
			: keptLearningPath(path);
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
			// A retired file has the scope of the kept file it came from.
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
