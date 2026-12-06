import type { Database } from "@nightshift/db";
import {
	createSyncedDocuments,
	documentName,
	type SyncedDocuments,
} from "./synced-documents";
import type { PersistedDocument } from "./ydoc";

export type FlowDocument = {
	readonly projectId: string;
	readonly current: PersistedDocument;
};

export type FlowHistory = FlowDocument & {
	readonly history: PersistedDocument;
};

export type FlowDocuments = {
	open(projectId: string): Promise<FlowDocument>;
	withHistory<T>(
		projectId: string,
		use: (document: FlowHistory) => Promise<T>,
	): Promise<T>;
	historyGeneration(projectId: string): number;
	flush(): Promise<void>;
};

export function createFlowDocuments(options: {
	db: Database;
	documents?: SyncedDocuments;
}): FlowDocuments {
	const documents =
		options.documents ?? createSyncedDocuments({ db: options.db });

	async function open(projectId: string): Promise<FlowDocument> {
		const current = await documents.open(documentName("flows", projectId));
		return { projectId, current };
	}

	return {
		open,
		async withHistory(projectId, use) {
			const [document, held] = await Promise.all([
				open(projectId),
				documents.hold(documentName("flows-history", projectId)),
			]);
			try {
				return await use({ ...document, history: held.document });
			} finally {
				held.release();
			}
		},
		historyGeneration: (projectId) =>
			documents.generation(documentName("flows-history", projectId)),
		flush: () => documents.flush(),
	};
}
