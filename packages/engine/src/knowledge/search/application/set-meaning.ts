import type { Permissions } from "@nightshift/auth";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KnowledgeDocuments } from "../../sync";
import type { KnowledgeMeaningStatus } from "../domain/meaning";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type SetMeaningPorts = {
	access: Pick<Access, "openSpace">;
	documents: Pick<KnowledgeDocuments, "open">;
	meaning(projectId: string): Promise<KnowledgeMeaningStatus>;
};

export type SetMeaning = {
	spaceId: string;
	projectId: string;
	on: boolean;
};

export const setMeaning =
	(ports: SetMeaningPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, on }: SetMeaning,
	): Promise<KnowledgeMeaningStatus> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		await (await ports.documents.open(projectId)).setMeaning(on);
		return ports.meaning(projectId);
	};
