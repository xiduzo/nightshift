import type { Permissions } from "@nightshift/auth";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KnowledgeDocuments } from "../../sync";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type SetLearnsFromRunsPorts = {
	access: Pick<Access, "openSpace">;
	documents: Pick<KnowledgeDocuments, "open">;
};

export type SetLearnsFromRuns = {
	spaceId: string;
	projectId: string;
	on: boolean;
};

export const setLearnsFromRuns =
	(ports: SetLearnsFromRunsPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, on }: SetLearnsFromRuns,
	): Promise<void> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		await (await ports.documents.open(projectId)).setLearnsFromRuns(on);
	};
