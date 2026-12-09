import type { PageReaderSetting } from "@nightshift/flows";
import type { AddressRules } from "../../web-access";
import { inMemoryKnowledgeDocuments } from "../sync/adapters/out/in-memory-knowledge-documents";
import type { ReaderSecret } from "./domain/reader-choice";
import { type PageReaders, wireReaders } from "./wire";

export function createPageReaders(deps: {
	dataDir: string;
	setting(projectId: string): Promise<PageReaderSetting>;
	rules: () => AddressRules;
	secret?: ReaderSecret;
	clock?: () => number;
}): PageReaders {
	return wireReaders({
		access: { openSpace: async () => {} },
		dataDir: deps.dataDir,
		documents: {
			async open(projectId) {
				const documents = inMemoryKnowledgeDocuments();
				const document = await documents.open(projectId);
				await document.setReader(await deps.setting(projectId));
				return document;
			},
		},
		rules: deps.rules,
		...(deps.secret ? { secret: deps.secret } : {}),
		...(deps.clock ? { clock: deps.clock } : {}),
	});
}
