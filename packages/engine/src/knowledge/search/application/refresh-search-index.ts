import type { FolderSnapshot } from "../../../folder-snapshot";
import type { IndexedFileWrite } from "../../../search-index";
import {
	cutText,
	describeFile,
	isText,
	type KnowledgeFolders,
} from "../../files";
import type { FolderChanges } from "../../sync";
import { type CurrentIndex, mayBeCurrent } from "../domain/current-index";
import { indexedSections, type SectionPage } from "../domain/sections";
import type { VectorStates } from "../domain/vector-states";
import type { FileTexts, SearchIndex, SectionSplitter } from "./ports";

export type RefreshSearchIndexPorts = {
	folders: Pick<KnowledgeFolders, "scan">;
	texts: FileTexts;
	splitter: SectionSplitter;
	index: Pick<
		SearchIndex,
		"open" | "isOpen" | "opening" | "files" | "removeFiles" | "writeFiles"
	>;
	changes: FolderChanges;
	refreshing: Map<string, Promise<KnowledgeRefresh>>;
	current: Map<string, CurrentIndex>;
	watchFrom: number;
	states: Pick<VectorStates, "sectionsChanged">;
	prepare(request: { projectId: string }): void;
	clock: () => number;
};

export type RefreshSearchIndex = {
	projectId: string;
	snapshot?: FolderSnapshot;
};

export type KnowledgeRefresh = {
	files: number;
	indexed: number;
	removed: number;
};

const MAX_BODY_BYTES = 1024 * 1024;
const BATCH = 64;

export const refreshSearchIndex =
	(ports: RefreshSearchIndexPorts) =>
	(request: RefreshSearchIndex): Promise<KnowledgeRefresh> => {
		const { projectId } = request;
		const running = ports.refreshing.get(projectId);
		if (running) return running;
		const next = update(ports, request)
			.then((result) => {
				ports.prepare({ projectId });
				return result;
			})
			.finally(() => ports.refreshing.delete(projectId));
		ports.refreshing.set(projectId, next);
		return next;
	};

async function update(
	ports: RefreshSearchIndexPorts,
	request: RefreshSearchIndex,
): Promise<KnowledgeRefresh> {
	const { projectId, snapshot: given } = request;
	const { index, changes, current } = ports;
	const kept = current.get(projectId);
	current.delete(projectId);
	if (
		!given &&
		index.isOpen() &&
		mayBeCurrent(kept, index.opening(), ports.clock()) &&
		(await changes.unchanged(projectId))
	) {
		current.set(projectId, kept);
		return { files: kept.files, indexed: 0, removed: 0 };
	}
	const watching = !given && changes.mark(projectId);
	const at = ports.clock();
	const snapshot = given ?? (await ports.folders.scan(projectId));
	const result = await write(ports, projectId, snapshot);
	if (given) return result;
	if (snapshot.files.length < ports.watchFrom) {
		changes.stop(projectId);
	} else if (watching) {
		current.set(projectId, {
			opening: index.opening(),
			at,
			files: result.files,
		});
	} else {
		changes.watch(projectId);
	}
	return result;
}

async function write(
	ports: RefreshSearchIndexPorts,
	projectId: string,
	snapshot: FolderSnapshot,
): Promise<KnowledgeRefresh> {
	const { index, texts } = ports;
	const { dir } = snapshot;
	const isIndexed = (path: string) => isText(path) || texts.isDocument(path);
	const files = snapshot.readable.filter((f) => isIndexed(f.path));
	await index.open();
	const known = index.files(projectId);
	const { changed, gone } = snapshot.changedSince(known, files);
	const changes = [...changed.values()];

	let moved = false;
	if (gone.length > 0) {
		moved = true;
		index.removeFiles(gone);
	}

	for (let at = 0; at < changes.length; at += BATCH) {
		const batch = await Promise.all(
			changes
				.slice(at, at + BATCH)
				.map(async (f): Promise<IndexedFileWrite> => {
					const row = known.get(f.path);
					const sha256 = (await snapshot.sha256(f.path)) ?? "";
					if (row && sha256 !== "" && row.sha256 === sha256) {
						return { file: f, row, same: true };
					}
					let title: string;
					let content: string | SectionPage[];
					if (texts.isDocument(f.path)) {
						const docs = await texts.pages(dir, f.path);
						title = describeFile(f.path, { docs }).title;
						content = docs ? firstPages(docs, MAX_BODY_BYTES) : "";
					} else {
						content = (await texts.start(dir, f.path, MAX_BODY_BYTES)) ?? "";
						title = describeFile(f.path, { text: content }).title;
					}
					const split = await ports.splitter.split(f.path, content);
					const sections = indexedSections(f.path, title, split);
					return { file: f, row, same: false, sha256, title, sections };
				}),
		);
		if (index.writeFiles(projectId, batch)) moved = true;
	}
	if (moved) ports.states.sectionsChanged(projectId, ports.clock());
	return {
		files: files.length,
		indexed: changes.length,
		removed: gone.length,
	};
}

function firstPages(
	docs: readonly SectionPage[],
	bytes: number,
): SectionPage[] {
	const out: SectionPage[] = [];
	let left = bytes;
	for (const doc of docs) {
		if (left <= 0) break;
		const cut = cutText(doc.pageContent, left);
		out.push({ pageContent: cut.text, metadata: doc.metadata });
		left -= Buffer.byteLength(cut.text);
	}
	return out;
}
