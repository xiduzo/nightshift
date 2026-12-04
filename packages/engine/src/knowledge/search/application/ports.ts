import type {
	IndexedFile,
	IndexedFileWrite,
	SectionsToEmbed,
	WordSection,
} from "../../../search-index";
import type { KnowledgeMeaning } from "../domain/meaning";
import type { SectionPage, SplitSection } from "../domain/sections";

export type FileTexts = {
	isDocument(path: string): boolean;
	start(dir: string, path: string, maxBytes: number): Promise<string | null>;
	pages(dir: string, path: string): Promise<SectionPage[] | null>;
};

export type SectionSplitter = {
	split(
		path: string,
		content: string | readonly SectionPage[],
	): Promise<SplitSection[]>;
};

export type VectorIndexing = {
	index(
		projectId: string,
		model: Pick<KnowledgeMeaning, "model" | "embeddings">,
		change: SectionsToEmbed,
	): Promise<void>;
};

export type FolderChanges = {
	watch(projectId: string): void;
	mark(projectId: string): boolean;
	unchanged(projectId: string): Promise<boolean>;
	stop(projectId: string): void;
};

/** @filledBy engine/ollama */
export type MeaningModel = {
	current(): KnowledgeMeaning | null;
};

type VectorHit = { pageContent: string; metadata: Record<string, unknown> };

/** @filledBy engine/search-index */
export type SearchIndex = {
	open(): Promise<void>;
	isOpen(): boolean;
	opening(): number;
	close(): void;
	healing<T>(work: () => Promise<T>): Promise<T>;
	files(projectId: string): Map<string, IndexedFile>;
	removeFiles(rows: readonly IndexedFile[]): void;
	writeFiles(projectId: string, batch: readonly IndexedFileWrite[]): boolean;
	sectionsWithWords(
		projectId: string,
		match: string,
		limit: number,
		folders?: readonly string[],
	): WordSection[];
	fileAt(projectId: string, path: string): { id: number; title: string } | null;
	section(
		fileId: number,
		id: string,
	): {
		heading: string | null;
		line: number;
		page: number | null;
		text: string;
	} | null;
	sectionsToEmbed(projectId: string): SectionsToEmbed;
	markEmbedded(projectId: string, change: SectionsToEmbed): void;
	sectionCount(projectId: string): number;
	sectionTexts(
		projectId: string,
		limits: { maxBytes: number; maxBytesPerFile: number },
	): { read: { path: string; sections: string[] }[]; filesLeftOut: number };
	mapStamp(projectId: string): string;
	storedVectors(
		projectId: string,
		model: string,
		limit: number,
	): { path: string; vector: Float32Array }[];
	noteVectors(projectId: string, model: string): Map<string, Float32Array>;
	noteHashes(projectId: string, model: string): Set<string>;
	writeNoteVectors(
		projectId: string,
		model: string,
		rows: readonly { hash: string; vector: readonly number[] }[],
	): void;
	keepNoteVectors(projectId: string, hashes: readonly string[]): void;
	vectorsFor(
		projectId: string,
		model: Pick<KnowledgeMeaning, "model" | "embeddings">,
	): {
		count(): number;
		similaritySearchVectorWithScore(
			query: number[],
			k: number,
			filter?: (hit: VectorHit) => boolean,
		): Promise<[VectorHit, number][]>;
	};
	vectorModel(): string | null;
	resetVectors(model: string): void;
};
