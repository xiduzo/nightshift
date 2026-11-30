import type { KnowledgeFile, KnowledgeReader } from "../../files";
import {
	fileUseOf,
	type KnowledgeUseReport,
	USE_EVENTS,
	useSince,
} from "../domain/use";
import type { KnowledgeUseLog } from "./ports";

export type ReadKnowledgeUsePorts = {
	files: Pick<KnowledgeReader, "files">;
	log: KnowledgeUseLog;
	now: () => number;
};

export type ReadKnowledgeUse = { projectId: string };

export const readKnowledgeUse =
	(ports: ReadKnowledgeUsePorts) =>
	async ({
		projectId,
	}: ReadKnowledgeUse): Promise<{
		files: KnowledgeFile[];
		use: KnowledgeUseReport;
	}> => {
		const files = await ports.files.files(projectId);
		const now = ports.now();
		const rows = await ports.log.events(
			projectId,
			["KnowledgeSearched", "KnowledgeRead"],
			{ limit: USE_EVENTS, since: useSince(now) },
		);
		return { files, use: fileUseOf(rows, files, now) };
	};
