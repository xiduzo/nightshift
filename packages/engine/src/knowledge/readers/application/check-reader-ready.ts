import type { KnowledgeDocuments } from "../../sync";
import { keyOf, type ReaderSecret } from "../domain/reader-choice";

export type CheckReaderReadyPorts = {
	documents: Pick<KnowledgeDocuments, "open">;
	secret?: ReaderSecret;
};

export type CheckReaderReady = { projectId: string };

export const checkReaderReady =
	(ports: CheckReaderReadyPorts) =>
	async ({ projectId }: CheckReaderReady): Promise<boolean> => {
		const setting = (await ports.documents.open(projectId)).reader();
		if (setting.kind === "nightshift") return true;
		return Boolean(await keyOf(setting, ports.secret));
	};
