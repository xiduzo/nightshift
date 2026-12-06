import { now as timeNow } from "@nightshift/time";
import type { SearchStore } from "../../search-index";
import { fsKnowledgeFolders } from "../files/adapters/out/fs-knowledge-folders";
import { fsFolderChanges } from "../sync/adapters/out/fs-folder-changes";
import { langchainSectionSplitter } from "./adapters/out/langchain-section-splitter";
import { langchainVectorIndexing } from "./adapters/out/langchain-vector-indexing";
import { evaluateSearch } from "./application/evaluate-search";
import { prepareVectors } from "./application/prepare-vectors";
import type { EvaluatedQuestion } from "./domain/evaluation";
import type { KnowledgeMeaning } from "./domain/meaning";
import type { SectionPage } from "./domain/sections";
import {
	createVectorStates,
	type VectorPreparationEvent,
} from "./domain/vector-states";
import { type KnowledgeSearch, type SearchDeps, wireSearch } from "./wire";

export function createKnowledgeSearch(
	dataDir: string,
	options: Omit<SearchDeps, "dataDir" | "folders" | "changes"> = {},
): KnowledgeSearch {
	const folders = fsKnowledgeFolders(dataDir);
	const watches = fsFolderChanges(folders.folder);
	const search = wireSearch({
		dataDir,
		folders,
		changes: watches.reader(),
		...options,
	});
	return {
		...search,
		close() {
			search.close();
			watches.close();
		},
	};
}

export function evaluateKnowledge(
	search: Pick<KnowledgeSearch, "search" | "meaning">,
	projectId: string,
	questions: readonly EvaluatedQuestion[],
	now: () => number = timeNow,
) {
	return evaluateSearch({
		search: ({ projectId, text, ...options }) =>
			search.search(projectId, text, options),
		meaning: ({ projectId }) => search.meaning(projectId),
		now,
	})({ projectId, questions });
}

export function splitSections(
	path: string,
	content: string | readonly SectionPage[],
) {
	return langchainSectionSplitter().split(path, content);
}

export function createVectorPreparation(options: {
	store: SearchStore;
	model: () => KnowledgeMeaning | null;
	meaningOn: (projectId: string) => Promise<boolean>;
	clock: () => number;
	onEvent?: (event: VectorPreparationEvent) => void;
}) {
	const { store, clock } = options;
	const states = createVectorStates(options.onEvent);
	const prepare = prepareVectors({
		index: store,
		indexing: langchainVectorIndexing(store),
		meaning: { current: options.model },
		meaningOn: options.meaningOn,
		states,
		clock,
	});
	return {
		request: (projectId: string) => prepare({ projectId }),
		sectionsChanged: (projectId: string) =>
			states.sectionsChanged(projectId, clock()),
		vectorsGone: () => states.vectorsGone(clock()),
		stateOf: states.stateOf,
	};
}
