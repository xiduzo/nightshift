import type { FolderSnapshot } from "../../../folder-snapshot";
import type { DescribedSource } from "../domain/describe";
import type { WrittenIndex } from "../domain/index-text";
import type { ListedDocument } from "../domain/listing";
import type { KnowledgeFile } from "../domain/paths";
import type { KnowledgeText, ReadFrom } from "../domain/text";

export type KnowledgeFolders = {
	folder(projectId: string): string;
	ensure(projectId: string): Promise<string>;
	known(): Promise<string[]>;
	scan(projectId: string): Promise<FolderSnapshot>;
	read(
		projectId: string,
		path: string,
		maxBytes: number,
		from?: ReadFrom,
	): Promise<KnowledgeText | null>;
};

export type FolderIndex = {
	written(dir: string): Promise<WrittenIndex | null>;
	source(dir: string, path: string): Promise<DescribedSource>;
	head(
		dir: string,
		path: string,
		bytes: number,
	): Promise<{ text: string; size: number } | null>;
	write(dir: string, text: string): Promise<void>;
};

export type ViewCopies = {
	make(): Promise<string>;
	copy(source: string, view: string, file: KnowledgeFile): Promise<boolean>;
	scan(view: string): Promise<FolderSnapshot>;
	remove(view: string): Promise<void>;
};

export type ContentTexts = {
	text(
		path: string,
		content: Uint8Array,
		maxBytes: number,
		from?: ReadFrom,
	): Promise<KnowledgeText | null>;
};

export type Wait = {
	wait(ms: number): Promise<void>;
};

/** @filledBy engine/knowledge */
export type KnowledgeEntries = {
	open(projectId: string): Promise<ListedDocument>;
};

/** @filledBy engine/knowledge */
export type SpaceStatus = {
	spaceOf(projectId: string): Promise<string | null>;
	isShared(spaceId: string): Promise<boolean>;
};

/** @filledBy engine/archive */
export type ContentArchive = {
	read(ref: {
		kind: "content";
		spaceId: string;
		sha256: string;
	}): Promise<Uint8Array | null>;
};

/** @filledBy engine/knowledge */
export type WaitingNotes = {
	count(request: { projectId: string }): Promise<number>;
};

/** @filledBy engine/knowledge */
export type FolderSync = {
	reconcileUnlessHeld(projectId: string): Promise<unknown>;
};
