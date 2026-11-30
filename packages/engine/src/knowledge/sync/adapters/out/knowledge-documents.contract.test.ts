import { describe, expect, test } from "bun:test";
import { migratedDb } from "@nightshift/db/testing";
import { createSyncedDocuments, documentName } from "../../../../documents";
import { inMemoryKnowledgeDocuments } from "./in-memory-knowledge-documents";
import { knowledgeDocumentsContract } from "./knowledge-documents.contract";
import { yjsKnowledgeDocuments } from "./yjs-knowledge-documents";

knowledgeDocumentsContract("in memory", async () => ({
	knowledgeDocuments: inMemoryKnowledgeDocuments(),
	close: async () => {},
}));

knowledgeDocumentsContract("over yjs", async () => {
	const db = await migratedDb();
	return {
		knowledgeDocuments: yjsKnowledgeDocuments({ db }),
		close: async () => {},
	};
});

describe("a document from before the modes", () => {
	async function opened(before: (settings: Map<string, unknown>) => void) {
		const db = await migratedDb();
		const documents = createSyncedDocuments({ db });
		const document = await documents.open(documentName("knowledge", "p1"));
		const settings = document.doc.getMap<unknown>("settings");
		await document.change(() => before(settings as never));
		const knowledge = await yjsKnowledgeDocuments({ db, documents }).open("p1");
		return { knowledge, settings };
	}

	test("a switch that was off is the mode off, and the switch goes", async () => {
		const { knowledge, settings } = await opened((settings) =>
			settings.set("learnFromRuns", false),
		);
		expect(knowledge.learningMode()).toBe("off");
		expect([...settings.keys()]).toEqual(["learning"]);
		expect(settings.get("learning")).toBe("off");
	});

	test("a switch that was on is the mode auto, and a mode a person chose since stays", async () => {
		const on = await opened((settings) => settings.set("learnFromRuns", true));
		expect(on.knowledge.learningMode()).toBe("auto");
		expect([...on.settings.keys()]).toEqual([]);
		const chosen = await opened((settings) => {
			settings.set("learnFromRuns", false);
			settings.set("learning", "ask");
		});
		expect(chosen.knowledge.learningMode()).toBe("ask");
		expect([...chosen.settings.keys()]).toEqual(["learning"]);
	});
});
