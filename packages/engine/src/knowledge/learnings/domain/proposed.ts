import {
	acceptedLearningDir,
	formatPersonNote,
	type LearningScope,
	learningPreface,
	type NoteChange,
	PROJECT_SCOPE,
	parseLearningNotes,
	proposedLearningAt,
	proposedLearningOf,
	sameLearningScope,
} from "@nightshift/flows";
import {
	learningGone,
	learningUnavailable,
	proposedPath,
	type WaitingLearning,
} from "./waiting";

type ContentRef = { kind: "content"; spaceId: string; sha256: string };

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

export type ListedLearning = Omit<WaitingLearning, "notes" | "nearTo"> & {
	notes: string[] | null;
};

function proposedNotes(
	text: string,
): Pick<WaitingLearning, "notes" | "scopes" | "changes" | "waits"> {
	const notes = parseLearningNotes(text);
	return {
		notes: notes.map((note) => note.text),
		scopes: notes.map((note) => note.scope),
		changes: notes.map((note) => note.change && { ...note.change, note: null }),
		...(notes.some((note) => note.waits !== null)
			? { waits: notes.map((note) => note.waits) }
			: {}),
	};
}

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
				: { notes: null, scopes: [], changes: [] }),
			proposedAt: entry.changedAt,
		});
	}
	return learnings;
}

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

export async function proposedFile<T>(
	id: string,
	read: (path: string) => Promise<T | null>,
	listed: () => Promise<ReadonlyMap<string, unknown>>,
): Promise<{ path: string; content: T }> {
	if (!proposedLearningOf(id)) throw learningGone();
	const path = proposedPath(id);
	const content = await read(path);
	if (content !== null) return { path, content };
	if (!(await listed()).has(path)) throw learningGone();
	throw learningUnavailable();
}

export function keptFileParts(
	text: string,
	scope?: LearningScope,
):
	| { whole: true; scopes: [LearningScope]; changes: NoteChange[] }
	| {
			whole: false;
			head: string;
			scopes: LearningScope[];
			changes: NoteChange[];
			notesOf(scope: LearningScope): string;
	  } {
	const parsed = parseLearningNotes(text);
	const changes = parsed.flatMap((note) => (note.change ? [note.change] : []));
	const notes = parsed
		.filter((note) => note.change?.kind !== "retires")
		.map((note) => ({
			text: note.text,
			proposed: note.scope,
			scope: scope ?? note.scope,
		}));
	const moved =
		changes.length > 0 ||
		parsed.some((note) => note.waits !== null) ||
		notes.some(
			(note) =>
				note.proposed.kind !== "project" || note.scope.kind !== "project",
		);
	if (!moved) return { whole: true, scopes: [PROJECT_SCOPE], changes };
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
		changes,
		notesOf: (of) =>
			notes
				.filter((note) => sameLearningScope(note.scope, of))
				.map((note) => `- ${note.text}\n`)
				.join(""),
	};
}
