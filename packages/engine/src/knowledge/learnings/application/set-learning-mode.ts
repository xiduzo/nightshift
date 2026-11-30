import type { Permissions } from "@nightshift/auth";
import type { LearningMode } from "@nightshift/flows";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KnowledgeDocuments } from "../../sync";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type SetLearningModePorts = {
	access: Pick<Access, "openSpace">;
	documents: Pick<KnowledgeDocuments, "open">;
};

export type SetLearningMode = {
	spaceId: string;
	projectId: string;
	mode: LearningMode;
};

export const setLearningMode =
	(ports: SetLearningModePorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, mode }: SetLearningMode,
	): Promise<void> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		await (await ports.documents.open(projectId)).setLearningMode(mode);
	};
