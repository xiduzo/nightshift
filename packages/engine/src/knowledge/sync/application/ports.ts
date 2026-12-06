import type { FolderSnapshot } from "../../../folder-snapshot";
import type { ContentRef, KnowledgeDocument } from "../domain/entry";
import type { KnowledgeReconciled } from "../domain/merge";

export type WorkingCopy = {
	folder(projectId: string): string;
	known(): Promise<string[]>;
	ensure(projectId: string): Promise<void>;
	exists(projectId: string): Promise<boolean>;
	scan(projectId: string): Promise<FolderSnapshot>;
	read(projectId: string, path: string): Promise<Uint8Array | null>;
	write(
		projectId: string,
		path: string,
		content: Uint8Array,
	): Promise<{ size: number; mtimeMs: number } | null>;
	inFolder(projectId: string, path: string): Promise<boolean>;
	remove(projectId: string, path: string): Promise<void>;
	readState(projectId: string): Promise<string | null>;
	writeState(projectId: string, text: string): Promise<void>;
	move(from: string, to: string): Promise<void>;
};

export type FolderChanges = {
	watch(projectId: string): void;
	mark(projectId: string): boolean;
	unchanged(projectId: string): Promise<boolean>;
	stop(projectId: string): void;
};

export type KnowledgeDocuments = {
	open(projectId: string): Promise<KnowledgeDocument>;
	remove(projectId: string): Promise<void>;
	sizes(): Promise<{ projectId: string; bytes: number }[]>;
};

export type ProjectSpaces = {
	spaceOf(projectId: string): Promise<string | null>;
	isShared(spaceId: string): Promise<boolean>;
	projectsIn(spaceId: string): Promise<string[]>;
};

/** @filledBy engine/archive */
export type ContentArchive = {
	here: {
		read(ref: ContentRef): Promise<Uint8Array | null>;
		write(file: { ref: ContentRef; content: Uint8Array }): Promise<void>;
		drop(ref: ContentRef, options: { keptBefore: number }): Promise<boolean>;
		contents(): Promise<{ spaceId: string; sha256: string; keptAt: number }[]>;
	};
	read(ref: ContentRef): Promise<Uint8Array | null>;
	put(file: { ref: ContentRef; content: Uint8Array }): Promise<void>;
};

/** @filledBy devices */
export type SpaceHosts = {
	inStep?(
		spaceId: string,
		names: readonly string[],
		options: { timeoutMs: number },
	): Promise<unknown>;
	keeps?(spaceId: string): Promise<boolean>;
};

/** @filledBy engine/knowledge */
export type ReconcileListener = {
	reconciled?(change: KnowledgeReconciled): Promise<void>;
};

/** @filledBy engine/usage */
export type MeasureNotes = {
	note(moment: {
		kind: "knowledge-document-measured";
		projectId: string;
		bytes: number;
	}): void;
};
