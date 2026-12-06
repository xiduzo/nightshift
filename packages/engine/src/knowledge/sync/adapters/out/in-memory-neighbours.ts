import type { FolderSnapshot } from "../../../../folder-snapshot";
import type {
	ContentArchive,
	MeasureNotes,
	ReconcileListener,
	SpaceHosts,
} from "../../application/ports";
import type { ContentRef } from "../../domain/entry";
import { createKnowledgeFolderLocks } from "../../domain/folder-locks";
import { type KnowledgeReconciled, WATCH_FROM_FILES } from "../../domain/merge";
import { inMemoryFolderChanges } from "./in-memory-folder-changes";
import { inMemoryKnowledgeDocuments } from "./in-memory-knowledge-documents";
import { inMemoryWorkingCopy } from "./in-memory-working-copy";

export function inMemoryContentArchive() {
	const key = (ref: ContentRef) => `${ref.spaceId}/${ref.sha256}`;
	const here = new Map<string, { content: Uint8Array; keptAt: number }>();
	const host = new Map<string, Uint8Array>();
	const twin = {
		calls: [] as string[],
		down: false,
		failWith: new Error("The network connection was lost.") as unknown,
		host,
		keepHere(ref: ContentRef, content: Uint8Array, keptAt = 0) {
			here.set(key(ref), { content, keptAt });
		},
		hasHere: (ref: ContentRef) => here.has(key(ref)),
		here: {
			async read(ref: ContentRef) {
				return here.get(key(ref))?.content ?? null;
			},
			async write(file: { ref: ContentRef; content: Uint8Array }) {
				here.set(key(file.ref), { content: file.content, keptAt: 0 });
			},
			async drop(ref: ContentRef, options: { keptBefore: number }) {
				const kept = here.get(key(ref));
				if (!kept || kept.keptAt >= options.keptBefore) return false;
				here.delete(key(ref));
				return true;
			},
			async contents() {
				return [...here].map(([at, { keptAt }]) => {
					const [spaceId = "", sha256 = ""] = at.split("/");
					return { spaceId, sha256, keptAt };
				});
			},
		},
		async read(ref: ContentRef) {
			twin.calls.push(`get ${ref.sha256}`);
			const local = here.get(key(ref));
			if (local) return local.content;
			if (twin.down) throw twin.failWith;
			const content = host.get(key(ref)) ?? null;
			if (content) here.set(key(ref), { content, keptAt: 0 });
			return content;
		},
		async put(file: { ref: ContentRef; content: Uint8Array }) {
			twin.calls.push(`put ${file.ref.sha256}`);
			here.set(key(file.ref), { content: file.content, keptAt: 0 });
			if (twin.down) throw twin.failWith;
			host.set(key(file.ref), file.content);
		},
	};
	return twin satisfies ContentArchive;
}

export function inMemorySpaceHosts() {
	const twin = {
		waits: [] as { spaceId: string; timeoutMs: number }[],
		kept: new Set<string>(),
		async inStep(
			spaceId: string,
			_names: readonly string[],
			options: { timeoutMs: number },
		) {
			twin.waits.push({ spaceId, timeoutMs: options.timeoutMs });
		},
		async keeps(spaceId: string) {
			return twin.kept.has(spaceId);
		},
	};
	return twin satisfies Required<SpaceHosts>;
}

export function inMemoryReconcileListener() {
	const twin = {
		heard: [] as KnowledgeReconciled[],
		async reconciled(change: KnowledgeReconciled) {
			twin.heard.push(change);
		},
	};
	return twin satisfies ReconcileListener;
}

export function inMemoryMeasureNotes() {
	const twin = {
		notes: [] as { projectId: string; bytes: number }[],
		note(moment: { projectId: string; bytes: number }) {
			twin.notes.push({ projectId: moment.projectId, bytes: moment.bytes });
		},
	};
	return twin satisfies MeasureNotes;
}

export function inMemorySyncPorts() {
	let clock = 1_000_000;
	const copy = inMemoryWorkingCopy();
	return {
		copy,
		changes: inMemoryFolderChanges(copy.folders),
		seen: new Map<string, FolderSnapshot>(),
		watchFrom: WATCH_FROM_FILES,
		documents: inMemoryKnowledgeDocuments(),
		archive: inMemoryContentArchive(),
		hosts: inMemorySpaceHosts(),
		listener: inMemoryReconcileListener(),
		notes: inMemoryMeasureNotes(),
		now: () => clock,
		setNow(at: number) {
			clock = at;
		},
		locks: createKnowledgeFolderLocks(),
		pending: new Set<string>(),
		deviceId: "laptop",
		localOnlyBytes: 10 * 1024 * 1024,
	};
}
