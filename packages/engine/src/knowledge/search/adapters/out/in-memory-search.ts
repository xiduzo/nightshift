import { inMemoryKnowledgeFolders } from "../../../files/adapters/out/in-memory-knowledge-folders";
import { inMemoryFolderChanges } from "../../../sync/adapters/out/in-memory-folder-changes";
import { inMemorySync } from "../../../sync/adapters/out/in-memory-sync";
import { findCloseNotes } from "../../application/find-close-notes";
import { findNoteCloseTo } from "../../application/find-note-close-to";
import { prepareVectors } from "../../application/prepare-vectors";
import { readIndexForMap } from "../../application/read-index-for-map";
import { readMapStamp } from "../../application/read-map-stamp";
import { refreshSearchIndex } from "../../application/refresh-search-index";
import { searchKnowledge } from "../../application/search-knowledge";
import { createNoteStates } from "../../domain/close-notes";
import { createVectorStates } from "../../domain/vector-states";
import type { KnowledgeSearch } from "../../wire";
import { inMemorySearchPorts } from "./in-memory-neighbours";

export function inMemorySearch(
	sync = inMemorySync(),
	folders = inMemoryKnowledgeFolders(sync.copy.folders),
) {
	const ports = { ...inMemorySearchPorts(), folders };
	const { index, meaning } = ports;
	const clock = sync.now;
	const states = createVectorStates();
	const meaningOn = async (projectId: string) =>
		(await sync.documents.open(projectId)).meaningOn();
	const refresh = refreshSearchIndex({
		folders,
		texts: ports.fileTexts,
		splitter: ports.sectionSplitter,
		index,
		changes: inMemoryFolderChanges(sync.copy.folders),
		refreshing: new Map(),
		current: new Map(),
		watchFrom: Number.POSITIVE_INFINITY,
		states,
		prepare: prepareVectors({
			index,
			indexing: ports.vectorIndexing,
			meaning,
			meaningOn,
			states,
			clock,
		}),
		clock,
	});
	const reads = { index, meaning, meaningOn, refresh };
	const search = searchKnowledge({
		...reads,
		states,
		queries: { failed: false },
	});
	const stamp = readMapStamp(reads);
	const forMap = readIndexForMap(reads);
	const among = findCloseNotes({
		index,
		meaning,
		meaningOn,
		notes: createNoteStates(),
		clock,
	});
	const closeTo = findNoteCloseTo({ index, meaning, meaningOn });
	const bound = {
		refresh: (projectId, snapshot) =>
			refresh({ projectId, ...(snapshot ? { snapshot } : {}) }),
		search: (projectId, text, options = {}) =>
			search({ projectId, text, ...options }),
		closeNotes: {
			among: (projectId, read) => among({ projectId, ...read }),
			closeTo: (projectId, text, others) =>
				closeTo({ projectId, text, among: others }),
		},
		mapStamp: (projectId) => stamp({ projectId }),
		forMap: (projectId, limits) => forMap({ projectId, limits }),
	} satisfies Partial<KnowledgeSearch>;
	return {
		...ports,
		...bound,
		put(projectId: string, path: string, text: string, changedAt = 1) {
			folders.put(projectId, path, text, changedAt);
			ports.fileTexts.put(folders.folder(projectId), path, text);
		},
	};
}
