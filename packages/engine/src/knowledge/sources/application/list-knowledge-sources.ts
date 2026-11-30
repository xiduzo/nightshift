import type { LearningMode, PageReaderSetting } from "@nightshift/flows";
import {
	KNOWLEDGE_FILES_WARNING,
	type KnowledgeFile,
	type KnowledgeReader,
} from "../../files";
import type { PageReaders } from "../../readers";
import {
	type KnowledgeSync,
	type SourceActions,
	type SourcePermissions,
	sourceActions,
} from "../domain/syncs";
import type { listFillingFlows } from "./list-filling-flows";

export type ListKnowledgeSourcesPorts = {
	files: Pick<KnowledgeReader, "listing">;
	readers: Pick<PageReaders, "ready">;
	fillingFlows: ReturnType<typeof listFillingFlows>;
};

export type ListKnowledgeSources = {
	projectId: string;
	can: SourcePermissions;
};

export type KnowledgeOverview = {
	files: KnowledgeFile[];
	tooLarge: boolean;
	syncs: (KnowledgeSync & { may: SourceActions })[];
	proposed: number;
	reviews: string[];
	shared: boolean;
	learningMode: LearningMode;
	reader: PageReaderSetting;
	readerReady: boolean;
};

export const listKnowledgeSources =
	(ports: ListKnowledgeSourcesPorts) =>
	async ({
		projectId,
		can,
	}: ListKnowledgeSources): Promise<KnowledgeOverview> => {
		const [
			{ files, proposed, shared, learningMode, reader },
			{ syncs, reviews },
			readerReady,
		] = await Promise.all([
			ports.files.listing(projectId),
			ports.fillingFlows({ projectId }),
			ports.readers.ready({ projectId }),
		]);
		return {
			files,
			tooLarge: files.length > KNOWLEDGE_FILES_WARNING,
			syncs: syncs.map((sync) => ({
				...sync,
				may: sourceActions(sync, can),
			})),
			proposed,
			reviews,
			shared,
			learningMode,
			reader,
			readerReady,
		};
	};
