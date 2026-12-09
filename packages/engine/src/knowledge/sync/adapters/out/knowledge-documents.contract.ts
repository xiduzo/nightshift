import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { KnowledgeDocuments } from "../../application/ports";
import type { KnowledgeEntry } from "../../domain/entry";

export type KnowledgeDocumentsUnderTest = {
	knowledgeDocuments: KnowledgeDocuments;
	close(): Promise<void>;
};

const entry = (char: string): KnowledgeEntry => ({
	sha256: char.repeat(64),
	size: 1,
	changedAt: 1,
	deviceId: "d1",
});

export function knowledgeDocumentsContract(
	name: string,
	make: () => Promise<KnowledgeDocumentsUnderTest>,
): void {
	describe(`KnowledgeDocuments contract: ${name}`, () => {
		let under: KnowledgeDocumentsUnderTest;
		let documents: KnowledgeDocuments;
		beforeEach(async () => {
			under = await make();
			documents = under.knowledgeDocuments;
		});
		afterEach(async () => {
			await under.close();
		});

		test("a document with no update is new and lists nothing", async () => {
			const document = await documents.open("p1");
			expect(document.name).toBe("knowledge:p1");
			expect(document.isNew()).toBe(true);
			expect(document.entries().size).toBe(0);
			expect(await documents.sizes()).toEqual([]);
		});

		test("a change removes first, then sets, and reads back", async () => {
			const document = await documents.open("p1");
			await document.apply({ set: [["a.md", entry("a")]] });
			await document.apply({
				delete: ["a.md"],
				set: [
					["a.md", entry("b")],
					["c.md", { ...entry("c"), local: true }],
				],
			});
			expect(document.isNew()).toBe(false);
			expect([...(await documents.open("p1")).entries()]).toEqual([
				["a.md", entry("b")],
				["c.md", { ...entry("c"), local: true }],
			]);
			expect(document.allHashes()).toEqual(
				new Set(["b".repeat(64), "c".repeat(64)]),
			);
			const sizes = await documents.sizes();
			expect(sizes.map((size) => size.projectId)).toEqual(["p1"]);
		});

		test("the listed files and each entry follow every change, without the hidden files", async () => {
			const document = await documents.open("p1");
			expect(document.listed()).toEqual([]);
			await document.apply({
				set: [
					["b.md", entry("b")],
					["learnings/proposed/run-1.md", entry("p")],
				],
			});
			expect(document.listed()).toEqual([
				{ path: "b.md", size: 1, changedAt: 1 },
			]);
			expect(document.entry("b.md")).toEqual(entry("b"));
			await document.apply({
				delete: ["b.md"],
				set: [["a.md", { ...entry("a"), local: true }]],
			});
			const again = await documents.open("p1");
			expect(again.listed()).toEqual([
				{ path: "a.md", size: 1, changedAt: 1, local: true },
			]);
			expect(again.entry("b.md")).toBeUndefined();
			expect(again.entry("a.md")).toEqual({ ...entry("a"), local: true });
			expect(again.entry("../a.md")).toBeUndefined();
		});

		test("search by meaning is on, the project learns in the mode auto and the reader is Night Shift's own, until a person chooses another", async () => {
			const document = await documents.open("p1");
			expect(document.meaningOn()).toBe(true);
			expect(document.learningMode()).toBe("auto");
			expect(document.reader()).toEqual({ kind: "nightshift" });
			await document.setMeaning(false);
			await document.setLearningMode("ask");
			expect(document.learningMode()).toBe("ask");
			await document.setLearningMode("off");
			expect(document.meaningOn()).toBe(false);
			expect((await documents.open("p1")).learningMode()).toBe("off");
			await document.setLearningMode("auto");
			expect((await documents.open("p1")).learningMode()).toBe("auto");
		});

		test("a removed document opens again empty", async () => {
			await (await documents.open("p1")).apply({ set: [["a.md", entry("a")]] });
			await documents.remove("p1");
			expect((await documents.open("p1")).entries().size).toBe(0);
		});
	});
}
