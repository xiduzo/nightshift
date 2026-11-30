import type { Permissions } from "@nightshift/auth";
import type { PageReaderSetting } from "@nightshift/flows";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { KnowledgeDocuments } from "../../sync";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type ChooseReaderPorts = {
	access: Pick<Access, "openSpace">;
	documents: Pick<KnowledgeDocuments, "open">;
};

export type ChooseReader = {
	spaceId: string;
	projectId: string;
	setting: PageReaderSetting;
};

export const chooseReader =
	(ports: ChooseReaderPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, setting }: ChooseReader,
	): Promise<PageReaderSetting> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		const document = await ports.documents.open(projectId);
		await document.setReader(setting);
		return document.reader();
	};
