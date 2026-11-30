import type { Database } from "@nightshift/db";
import { wireAccess } from "../access";
import { createSpaceArchive, type SpaceArchive } from "../archive";
import {
	createSyncedDocuments,
	documentName,
	memberRole,
	type SyncedDocuments,
} from "../documents";
import { wireKnowledge } from "../knowledge";
import { fsKnowledgeFolders } from "../knowledge/files/adapters/out/fs-knowledge-folders";
import {
	createKnowledgeFolderLocks,
	type KnowledgeFolderLocks,
} from "../knowledge/sync";
import { yjsKnowledgeDocuments } from "../knowledge/sync/adapters/out/yjs-knowledge-documents";
import { endsWith } from "./test-support";

type KnowledgeDeps = Parameters<typeof wireKnowledge>[0];

export function testKnowledge(
	sandbox: { db: Database; dataDir: string; deviceId: string },
	options: Pick<
		KnowledgeDeps,
		"meaning" | "pageWaitMs" | "timers" | "usage"
	> & {
		notifications?: KnowledgeDeps["notifications"];
		archive?: SpaceArchive;
		folderLocks?: KnowledgeFolderLocks;
		synced?: SyncedDocuments;
		flows?: KnowledgeDeps["flows"];
	} = {},
) {
	const {
		archive = createSpaceArchive(sandbox.dataDir),
		synced = createSyncedDocuments({ db: sandbox.db }),
		folderLocks = createKnowledgeFolderLocks(),
		notifications = { learningsChanged: async () => {} },
		flows = { flows: async () => ({}) },
		...rest
	} = options;
	const access = wireAccess({
		log: {
			row: async () => {
				throw new Error("unused");
			},
			walkedHere: async () => false,
		},
		members: {
			db: sandbox.db,
			documentRole: async (spaceId, personId) =>
				memberRole(
					{
						members: (
							await synced.open(documentName("space", spaceId))
						).doc.getMap("members"),
					},
					personId,
				),
		},
	});
	const knowledge = wireKnowledge({
		db: sandbox.db,
		access,
		dataDir: sandbox.dataDir,
		documents: synced,
		archive,
		folderLocks,
		device: { id: sandbox.deviceId, name: "test" },
		notifications,
		flows,
		...rest,
	});
	endsWith(sandbox.db, async () => knowledge.close());
	return {
		knowledge,
		documents: yjsKnowledgeDocuments({
			db: sandbox.db,
			documents: synced,
		}),
		synced,
		persisted: (projectId: string) =>
			synced.open(documentName("knowledge", projectId)),
		archive,
		folderLocks,
		folder: (projectId: string) =>
			fsKnowledgeFolders(sandbox.dataDir).folder(projectId),
		close: () => knowledge.close(),
	};
}
