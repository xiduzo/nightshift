import { createHash } from "node:crypto";

export type NoteToCompare = { id: string; text: string; kept: boolean };

export type CloseNote = {
	id: string;
	note: string;
	kept: boolean;
	similarity: number;
};

const MAX_PER_NOTE = 3;
export const NOTES_BATCH = 16;

export type Hashed = NoteToCompare & { hash: string };

export function hashOf(text: string): string {
	return createHash("sha256").update(text).digest("hex");
}

export function compare(
	notes: readonly Hashed[],
	vectors: ReadonlyMap<string, Float32Array>,
	line: number,
): CloseNote[][] {
	const close: CloseNote[][] = notes.map(() => []);
	const norms = new Map<string, number>();
	for (const [hash, vector] of vectors) {
		let sum = 0;
		for (const x of vector) sum += x * x;
		norms.set(hash, Math.sqrt(sum) || 1);
	}
	for (const [i, a] of notes.entries()) {
		const left = vectors.get(a.hash);
		if (!left) continue;
		const leftNorm = norms.get(a.hash) as number;
		for (let j = i + 1; j < notes.length; j++) {
			const b = notes[j] as Hashed;
			if (a.kept && b.kept) continue;
			const right = vectors.get(b.hash);
			if (!right || right.length !== left.length) continue;
			let dot = 0;
			for (let d = 0; d < left.length; d++) {
				dot += (left[d] as number) * (right[d] as number);
			}
			const similarity = Math.min(
				1,
				Math.round((dot / (leftNorm * (norms.get(b.hash) as number))) * 1000) /
					1000,
			);
			if (similarity < line) continue;
			if (!a.kept) {
				close[i]?.push({ id: b.id, note: b.text, kept: b.kept, similarity });
			}
			if (!b.kept) {
				close[j]?.push({ id: a.id, note: a.text, kept: a.kept, similarity });
			}
		}
	}
	return close.map((list) => {
		const seen = new Set<string>();
		return list
			.sort(
				(x, y) =>
					y.similarity - x.similarity ||
					x.id.localeCompare(y.id) ||
					x.note.localeCompare(y.note),
			)
			.filter(({ id, note, kept }) => {
				const key = JSON.stringify([id, note, kept]);
				if (seen.has(key)) return false;
				seen.add(key);
				return true;
			})
			.slice(0, MAX_PER_NOTE);
	});
}

type NoteProject = {
	known: { key: string; close: CloseNote[][]; missing: boolean } | null;
	wanted: { notes: readonly Hashed[]; onPrepared: () => void } | null;
	queued: boolean;
	failedAt: number | null;
};

export type NoteStates = ReturnType<typeof createNoteStates>;

export function createNoteStates() {
	const projects = new Map<string, NoteProject>();
	let queue: Promise<void> = Promise.resolve();
	return {
		projectOf(projectId: string): NoteProject {
			let project = projects.get(projectId);
			if (!project) {
				project = { known: null, wanted: null, queued: false, failedAt: null };
				projects.set(projectId, project);
			}
			return project;
		},
		enqueue(work: () => Promise<void>): void {
			queue = queue.then(work);
		},
		vectorsGone(): void {
			for (const project of projects.values()) project.known = null;
		},
	};
}
