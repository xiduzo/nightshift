import type { Permissions } from "@nightshift/auth";
import type { LearningMode, PageReaderSetting } from "@nightshift/flows";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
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
	type SourceRights,
	sourceActions,
} from "../domain/syncs";
import type { listFillingFlows } from "./list-filling-flows";

const SAVES_FLOWS: Permissions = { flow: ["save"] };
const REMOVES_FLOWS: Permissions = { flow: ["remove"] };
const STARTS_RUNS: Permissions = { run: ["start"] };

export type ListKnowledgeSourcesPorts = {
	access: Pick<Access, "openSpace" | "mayAct">;
	files: Pick<KnowledgeReader, "listing">;
	readers: Pick<PageReaders, "ready">;
	fillingFlows: ReturnType<typeof listFillingFlows>;
};

export type ListKnowledgeSources = {
	spaceId: string;
	projectId: string;
	may: SourceRights;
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
	can: SourcePermissions;
};

export const listKnowledgeSources =
	(ports: ListKnowledgeSourcesPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, may }: ListKnowledgeSources,
	): Promise<KnowledgeOverview> => {
		await ports.access.openSpace(actor, { spaceId });
		const right = (need: Permissions) =>
			ports.access.mayAct(actor, { spaceId, need });
		const [
			{ files, proposed, shared, learningMode, reader },
			{ syncs, reviews },
			readerReady,
			save,
			remove,
			startRuns,
		] = await Promise.all([
			ports.files.listing(projectId),
			ports.fillingFlows(actor, { spaceId, projectId }),
			ports.readers.ready({ projectId }),
			right(SAVES_FLOWS),
			right(REMOVES_FLOWS),
			right(STARTS_RUNS),
		]);
		const can = { save, remove, startRuns, schedules: may.schedules };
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
			can,
		};
	};
