import type { Database } from "@nightshift/db";
import { project } from "@nightshift/db/schema";
import {
	createSyncedDocuments,
	documentName,
	type SyncedDocuments,
} from "./synced-documents";
import type { PersistedDocument } from "./ydoc";

export type FlowDocument = {
	readonly projectId: string;
	readonly current: PersistedDocument;
	readonly history: PersistedDocument;
};

export type FlowDocuments = {
	open(projectId: string): Promise<FlowDocument>;
	openAll(): Promise<FlowDocument[]>;
	flush(): Promise<void>;
};

export function createFlowDocuments(options: {
	db: Database;
	documents?: SyncedDocuments;
}): FlowDocuments {
	const { db } = options;
	const documents =
		options.documents ?? createSyncedDocuments({ db: options.db });

	async function open(projectId: string): Promise<FlowDocument> {
		const [current, history] = await Promise.all([
			documents.open(documentName("flows", projectId)),
			documents.open(documentName("flows-history", projectId)),
		]);
		return { projectId, current, history };
	}

	return {
		open,
		async openAll() {
			const rows = await db.select({ id: project.id }).from(project);
			return Promise.all(rows.map((row) => open(row.id)));
		},
		flush: () => documents.flush(),
	};
}
