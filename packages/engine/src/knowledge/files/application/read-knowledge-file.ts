import { Refusal } from "@nightshift/refusal";
import { OlderHostError } from "../../../contract";
import { NOT_FETCHED, ON_ANOTHER_DEVICE } from "../domain/listing";
import { cleanPath } from "../domain/paths";
import type { KnowledgeText, ReadFrom } from "../domain/text";
import type {
	ContentArchive,
	ContentTexts,
	KnowledgeEntries,
	KnowledgeFolders,
	SpaceStatus,
} from "./ports";

export type ReadKnowledgeFilePorts = {
	folders: Pick<KnowledgeFolders, "read">;
	status: Pick<SpaceStatus, "spaceOf">;
	documents: KnowledgeEntries;
	archive: ContentArchive;
	texts: ContentTexts;
	deviceId: string;
};

export type ReadKnowledgeFile = {
	projectId: string;
	path: string;
	maxBytes: number;
	from?: ReadFrom;
};

export const readKnowledgeFile =
	(ports: ReadKnowledgeFilePorts) =>
	async (request: ReadKnowledgeFile): Promise<KnowledgeText | null> => {
		const { projectId, path, maxBytes, from } = request;
		const here = await ports.folders.read(projectId, path, maxBytes, from);
		if (here) return here;
		const clean = cleanPath(path);
		if (clean === null) return null;
		const spaceId = await ports.status.spaceOf(projectId);
		const entry = (await ports.documents.open(projectId)).entry(clean);
		if (spaceId === null || !entry) return null;
		if (entry.local && entry.deviceId !== ports.deviceId) {
			throw new Refusal("unavailable", ON_ANOTHER_DEVICE);
		}
		const content = await ports.archive
			.read({ kind: "content", spaceId, sha256: entry.sha256 })
			.catch((error: unknown) => {
				if (error instanceof OlderHostError) throw error;
				return null;
			});
		if (!content) throw new Refusal("unavailable", NOT_FETCHED);
		return ports.texts.text(clean, content, maxBytes, from, entry.changedAt);
	};
