import {
	ACCEPTED_LEARNINGS_DIR,
	acceptedLearningDir,
	formatPersonNote,
	type LearningScope,
	learningPreface,
	learningScopeAt,
	PROJECT_SCOPE,
	parseLearningNotes,
	parseLearnings,
	proposedLearningAt,
	proposedLearningOf,
	sameLearningScope,
} from "@nightshift/flows";
import {
	type KeptNote,
	learningGone,
	learningUnavailable,
	proposedPath,
	type WaitingLearning,
} from "./waiting";

/**
 * The reads several use cases share: the proposed learnings the document
 * lists, the notes kept, and one proposed file by its name. Each takes
 * what it reads as functions (the use case's ports), so the order of the
 * reads is here once.
 */

/** Kept files each read compares with, at most: the newest. */
export const MAX_KEPT_FILES = 500;

type ContentRef = { kind: "content"; spaceId: string; sha256: string };

/** What the reads of the document and the content ask. */
export type ListedReads = {
	status: {
		spaceOf(projectId: string): Promise<string | null>;
	};
	documents: {
		open(projectId: string): Promise<{
			entries(): ReadonlyMap<string, { sha256: string; changedAt: number }>;
		}>;
	};
	archive: {
		here: { read(ref: ContentRef): Promise<Uint8Array | null> };
		read(ref: ContentRef): Promise<Uint8Array | null>;
	};
};

/** A proposed learning the document lists. `notes` is null when its content cannot be read now. */
export type ListedLearning = Omit<WaitingLearning, "notes" | "nearTo"> & {
	notes: string[] | null;
};

/** The notes of a proposed file's text, and the scope each is proposed for. */
function proposedNotes(text: string): {
	notes: string[];
	scopes: LearningScope[];
} {
	const notes = parseLearningNotes(text);
	return {
		notes: notes.map((note) => note.text),
		scopes: notes.map((note) => note.scope),
	};
}

/**
 * The proposed learnings the document lists, in its order. Notes are null
 * when the content cannot be read now. A Host that fails once is not asked
 * again in this read, so many files do not each wait for it. `onlyHere`:
 * the Host is not asked at all.
 */
export async function listedLearnings(
	reads: ListedReads,
	projectId: string,
	options: { onlyHere?: boolean } = {},
): Promise<ListedLearning[]> {
	const { status, documents, archive } = reads;
	const spaceId = await status.spaceOf(projectId);
	if (spaceId === null) return [];
	const entries = (await documents.open(projectId)).entries();
	const learnings: ListedLearning[] = [];
	let onlyHere = options.onlyHere ?? false;
	for (const [path, entry] of entries) {
		const learning = proposedLearningAt(path);
		if (!learning) continue;
		const ref = { kind: "content" as const, spaceId, sha256: entry.sha256 };
		const content = await (onlyHere
			? archive.here.read(ref)
			: archive.read(ref)
		).catch(() => {
			onlyHere = true;
			return null;
		});
		learnings.push({
			...learning,
			...(content
				? proposedNotes(new TextDecoder().decode(content))
				: { notes: null, scopes: [] }),
			proposedAt: entry.changedAt,
		});
	}
	return learnings;
}

/** The notes kept in the project, of every scope, as this computer has them: the Host is not asked. */
export async function keptNotes(
	reads: Pick<ListedReads, "documents"> & {
		status: Pick<ListedReads["status"], "spaceOf">;
		archive: Pick<ListedReads["archive"], "here">;
	},
	projectId: string,
): Promise<KeptNote[]> {
	const { status, documents, archive } = reads;
	const spaceId = await status.spaceOf(projectId);
	if (spaceId === null) return [];
	const prefix = `${ACCEPTED_LEARNINGS_DIR}/`;
	const kept = [...(await documents.open(projectId)).entries()]
		.filter(([path]) => path.startsWith(prefix) && path.endsWith(".md"))
		.sort(([, a], [, b]) => b.changedAt - a.changedAt)
		.slice(0, MAX_KEPT_FILES);
	const notes = await Promise.all(
		kept.map(async ([path, entry]) => {
			const content = await archive.here
				.read({ kind: "content", spaceId, sha256: entry.sha256 })
				.catch(() => null);
			if (!content) return [];
			const scope = learningScopeAt(path) ?? PROJECT_SCOPE;
			return parseLearnings(new TextDecoder().decode(content)).map(
				(text): KeptNote => ({
					id: path.slice(prefix.length),
					text,
					kept: true,
					scope,
				}),
			);
		}),
	);
	return notes.flat();
}

/**
 * Adds a note a person decided on to the file of that name in the folder
 * of its scope under `learnings/accepted/`, with who decided and when
 * (`at`). `preface`: the lines before the notes of the file it came from,
 * for a new file.
 */
export async function acceptNote(
	folder: {
		has(path: string): Promise<boolean>;
		append(path: string, text: string): Promise<void>;
	},
	name: string,
	note: string,
	mark: {
		how: "told" | "kept";
		by: { name: string };
		at: number;
		scope: LearningScope;
	},
	preface?: string,
): Promise<void> {
	const path = `${acceptedLearningDir(mark.scope)}/${name}`;
	const isNew = !(await folder.has(path));
	const text = formatPersonNote(
		note,
		{ how: mark.how, by: mark.by.name, at: mark.at },
		{ isNew, ...(preface ? { preface } : {}) },
	);
	await folder.append(path, text);
}

/**
 * A proposed file of this folder by its name, as `read` gives it. Refuses
 * a name that is no proposed learning, one that no longer waits, and one
 * whose content did not reach this folder. The caller holds the folder.
 */
export async function proposedFile<T>(
	id: string,
	read: (path: string) => Promise<T | null>,
	listed: () => Promise<ReadonlyMap<string, unknown>>,
): Promise<{ path: string; content: T }> {
	if (!proposedLearningOf(id)) throw learningGone();
	const path = proposedPath(id);
	const content = await read(path);
	if (content !== null) return { path, content };
	// Listed in the Space, but its content did not reach this folder.
	if (!(await listed()).has(path)) throw learningGone();
	throw learningUnavailable();
}

/**
 * What a whole proposed file adds to `learnings/accepted/` when a person
 * keeps it: for each scope, the notes to add to the file of that name in
 * the scope's folder. `scope`: where the person keeps them all. Absent:
 * each note where it is proposed.
 *
 * `whole`: the file goes as it is, with every line of it, to the project.
 * That is a file with no line of a scope, kept for the project: what a
 * Command wrote there stays. Else only the notes go, under the lines
 * before the first note when the file is new (`head`).
 */
export function keptFileParts(
	text: string,
	scope?: LearningScope,
):
	| { whole: true; scopes: [LearningScope] }
	| {
			whole: false;
			head: string;
			scopes: LearningScope[];
			notesOf(scope: LearningScope): string;
	  } {
	const notes = parseLearningNotes(text).map((note) => ({
		text: note.text,
		proposed: note.scope,
		scope: scope ?? note.scope,
	}));
	const moved = notes.some(
		(note) => note.proposed.kind !== "project" || note.scope.kind !== "project",
	);
	if (!moved) return { whole: true, scopes: [PROJECT_SCOPE] };
	const scopes: LearningScope[] = [];
	for (const note of notes) {
		if (!scopes.some((known) => sameLearningScope(known, note.scope))) {
			scopes.push(note.scope);
		}
	}
	const preface = learningPreface(text);
	return {
		whole: false,
		head: preface ? `${preface}\n\n` : "",
		scopes,
		notesOf: (of) =>
			notes
				.filter((note) => sameLearningScope(note.scope, of))
				.map((note) => `- ${note.text}\n`)
				.join(""),
	};
}
