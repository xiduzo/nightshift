import { now } from "@nightshift/time";
import type { FolderSnapshot } from "../../folder-snapshot";
import { createSearchStore } from "../../search-index";
import type { KnowledgeFolders } from "../files";
import { fsFileTexts } from "./adapters/out/fs-file-texts";
import { fsFolderChanges } from "./adapters/out/fs-folder-changes";
import { langchainSectionSplitter } from "./adapters/out/langchain-section-splitter";
import { langchainVectorIndexing } from "./adapters/out/langchain-vector-indexing";
import { evaluateSearch } from "./application/evaluate-search";
import { findCloseNotes } from "./application/find-close-notes";
import {
	type CloseTo,
	findNoteCloseTo,
} from "./application/find-note-close-to";
import type { MeaningModel } from "./application/ports";
import { prepareVectors } from "./application/prepare-vectors";
import {
	type IndexForMap,
	readIndexForMap,
} from "./application/read-index-for-map";
import { readMapStamp } from "./application/read-map-stamp";
import { readMeaningStatus } from "./application/read-meaning-status";
import {
	type KnowledgeRefresh,
	refreshSearchIndex,
} from "./application/refresh-search-index";
import { searchKnowledge } from "./application/search-knowledge";
import {
	type CloseNote,
	createNoteStates,
	type NoteToCompare,
} from "./domain/close-notes";
import type {
	EvaluatedQuestion,
	KnowledgeEvaluation,
} from "./domain/evaluation";
import {
	type KnowledgeMeaning,
	type KnowledgeMeaningStatus,
	leftOn,
} from "./domain/meaning";
import type { KnowledgeHit, KnowledgeSearchMode } from "./domain/ranking";
import {
	createVectorStates,
	type VectorPreparationEvent,
} from "./domain/vector-states";

export type SearchDeps = {
	dataDir: string;
	folders: Pick<KnowledgeFolders, "scan" | "folder">;
	meaning?: KnowledgeMeaning | (() => KnowledgeMeaning | null);
	meaningOn?: (projectId: string) => Promise<boolean>;
	clock?: () => number;
	onPreparation?: (event: VectorPreparationEvent) => void;
};

export type CloseNotes = {
	among(
		projectId: string,
		read: {
			notes: () => Promise<readonly NoteToCompare[]>;
			onPrepared: () => void;
		},
	): Promise<CloseNote[][] | null>;
	closeTo(
		projectId: string,
		text: string,
		among: readonly { id: string; text: string }[],
	): Promise<CloseTo | null>;
};

export type KnowledgeSearch = {
	refresh(
		projectId: string,
		snapshot?: FolderSnapshot,
	): Promise<KnowledgeRefresh>;
	search(
		projectId: string,
		text: string,
		options?: {
			limit?: number;
			mode?: KnowledgeSearchMode;
			folders?: readonly string[];
		},
	): Promise<KnowledgeHit[]>;
	closeNotes: CloseNotes;
	mapStamp(projectId: string): Promise<string>;
	forMap(
		projectId: string,
		limits: { maxBytes: number; maxBytesPerFile: number; maxVectors: number },
	): Promise<IndexForMap>;
	meaning(projectId: string): Promise<KnowledgeMeaningStatus>;
	evaluate(
		projectId: string,
		questions: readonly EvaluatedQuestion[],
	): Promise<KnowledgeEvaluation>;
	close(): void;
};

const WATCH_FROM_FILES = 5_000;

export function wireSearch(deps: SearchDeps): KnowledgeSearch {
	const given = deps.meaning;
	const clock = deps.clock ?? now;
	const meaningOn = leftOn(deps.meaningOn);
	const states = createVectorStates(deps.onPreparation);
	const notes = createNoteStates();
	const index = createSearchStore(deps.dataDir, {
		onVectorsGone: () => {
			states.vectorsGone(clock());
			notes.vectorsGone();
		},
	});
	const meaning: MeaningModel = {
		current: () => (typeof given === "function" ? given() : (given ?? null)),
	};
	let closed = false;
	const preparing: MeaningModel = {
		current: () => (closed ? null : meaning.current()),
	};
	const prepare = prepareVectors({
		index,
		indexing: langchainVectorIndexing(index),
		meaning: preparing,
		meaningOn,
		states,
		clock,
	});
	const changes = fsFolderChanges((projectId) =>
		deps.folders.folder(projectId),
	);
	const refresh = refreshSearchIndex({
		folders: deps.folders,
		texts: fsFileTexts(),
		splitter: langchainSectionSplitter(),
		index,
		changes,
		refreshing: new Map(),
		current: new Map(),
		watchFrom: WATCH_FROM_FILES,
		states,
		prepare,
		clock,
	});
	const search = searchKnowledge({
		index,
		meaning,
		meaningOn,
		refresh,
		states,
		queries: { failed: false },
	});
	const status = readMeaningStatus({
		index,
		meaning,
		meaningOn,
		refresh,
		states,
		prepare,
	});
	const reads = { index, meaning, meaningOn, refresh };
	const mapStamp = readMapStamp(reads);
	const forMap = readIndexForMap(reads);
	const among = findCloseNotes({
		index,
		meaning: preparing,
		meaningOn,
		notes,
		clock,
	});
	const closeTo = findNoteCloseTo({ index, meaning: preparing, meaningOn });
	const evaluate = evaluateSearch({
		search,
		meaning: status,
		now,
	});
	return {
		refresh: (projectId, snapshot) =>
			refresh({ projectId, ...(snapshot ? { snapshot } : {}) }),
		search: (projectId, text, options = {}) =>
			search({ projectId, text, ...options }),
		closeNotes: {
			among: (projectId, read) => among({ projectId, ...read }),
			closeTo: (projectId, text, others) =>
				closeTo({ projectId, text, among: others }),
		},
		mapStamp: (projectId) => mapStamp({ projectId }),
		forMap: (projectId, limits) => forMap({ projectId, limits }),
		meaning: (projectId) => status({ projectId }),
		evaluate: (projectId, questions) => evaluate({ projectId, questions }),
		close() {
			closed = true;
			changes.close();
			index.close();
		},
	};
}
