import { describe, expect, test } from "bun:test";
import { inMemoryKnowledgeDocuments } from "../../sync/adapters/out/in-memory-knowledge-documents";
import { readLearningMode } from "./read-learning-mode";

describe("readLearningMode", () => {
	test("is auto unless a person chose another mode", async () => {
		const documents = inMemoryKnowledgeDocuments();
		const read = readLearningMode({ documents });
		expect(await read({ projectId: "p1" })).toBe("auto");
		await (await documents.open("p1")).setLearningMode("ask");
		expect(await read({ projectId: "p1" })).toBe("ask");
	});
});
