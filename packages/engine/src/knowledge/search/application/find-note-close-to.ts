import { hashOf, NOTES_BATCH } from "../domain/close-notes";
import type { MeaningModel, SearchIndex } from "./ports";

export type FindNoteCloseToPorts = {
	index: Pick<
		SearchIndex,
		"open" | "isOpen" | "healing" | "noteVectors" | "writeNoteVectors"
	>;
	meaning: MeaningModel;
	meaningOn(projectId: string): Promise<boolean>;
};

export type FindNoteCloseTo = {
	projectId: string;
	text: string;
	among: readonly { id: string; text: string }[];
};

export type CloseTo = { id: string; similarity: number };

const EMBED_TIMEOUT_MS = 10_000;

function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
	if (a.length !== b.length) return 0;
	let dot = 0;
	let left = 0;
	let right = 0;
	for (let i = 0; i < a.length; i++) {
		const x = a[i] as number;
		const y = b[i] as number;
		dot += x * y;
		left += x * x;
		right += y * y;
	}
	return dot / (Math.sqrt(left) * Math.sqrt(right) || 1);
}

export const findNoteCloseTo =
	(ports: FindNoteCloseToPorts) =>
	async ({
		projectId,
		text,
		among,
	}: FindNoteCloseTo): Promise<CloseTo | null> => {
		const model = ports.meaning.current();
		const line = model?.closeNotesAt;
		if (!model || line === undefined || among.length === 0) return null;
		try {
			if (!(await ports.meaningOn(projectId))) return null;
			if ((await model.ready()) !== "ready") return null;
			return await ports.index.healing(async () => {
				await ports.index.open();
				const vectors = ports.index.noteVectors(projectId, model.model);
				const missing = new Map<string, string>();
				for (const note of [{ text }, ...among]) {
					const hash = hashOf(note.text);
					if (!vectors.has(hash) && missing.size < NOTES_BATCH) {
						missing.set(hash, note.text);
					}
				}
				const made = new Map<string, readonly number[]>();
				if (missing.size > 0) {
					const embedded = await Promise.race([
						model.embeddings.embedDocuments([...missing.values()]),
						new Promise<null>((resolve) => {
							const timer = setTimeout(() => resolve(null), EMBED_TIMEOUT_MS);
							(timer as { unref?: () => void }).unref?.();
						}),
					]);
					if (embedded === null) return null;
					[...missing.keys()].forEach((hash, at) => {
						made.set(hash, embedded[at] ?? []);
					});
					if (
						ports.meaning.current()?.model === model.model &&
						ports.index.isOpen()
					) {
						ports.index.writeNoteVectors(
							projectId,
							model.model,
							[...made].map(([hash, vector]) => ({ hash, vector })),
						);
					}
				}
				const vectorOf = (words: string) => {
					const hash = hashOf(words);
					return made.get(hash) ?? vectors.get(hash) ?? null;
				};
				const own = vectorOf(text);
				if (!own) return null;
				let best: CloseTo | null = null;
				for (const note of among) {
					const other = vectorOf(note.text);
					if (!other) continue;
					const similarity = Math.min(
						1,
						Math.round(cosine(own, other) * 1000) / 1000,
					);
					if (similarity >= line && similarity > (best?.similarity ?? 0)) {
						best = { id: note.id, similarity };
					}
				}
				return best;
			});
		} catch (error) {
			console.warn("A new note could not be compared now:", error);
			return null;
		}
	};
