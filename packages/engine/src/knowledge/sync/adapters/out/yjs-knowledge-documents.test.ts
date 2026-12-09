import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import * as Y from "yjs";
import { createSyncedDocuments, documentName } from "../../../../documents";
import { createSandbox, type Sandbox } from "../../../../testing";
import type { KnowledgeEntry } from "../../domain/entry";
import { yjsKnowledgeDocuments as createKnowledgeDocuments } from "./yjs-knowledge-documents";

let sandbox: Sandbox;
beforeEach(async () => {
	sandbox = await createSandbox();
});
afterEach(() => sandbox.cleanup());

const hash = (char: string) => char.repeat(64);
const entry = (char: string): KnowledgeEntry => ({
	sha256: hash(char),
	size: 1,
	changedAt: 1,
	deviceId: "d1",
});

function open() {
	const synced = createSyncedDocuments({ db: sandbox.db });
	return {
		synced,
		documents: createKnowledgeDocuments({ db: sandbox.db, documents: synced }),
	};
}

describe("the knowledge document", () => {
	test("is new until its first change, and names its document in the Space", async () => {
		const document = await open().documents.open("p1");
		expect(document.name).toBe(documentName("knowledge", "p1"));
		expect(document.isNew()).toBe(true);
		await document.apply({ set: [["a.md", entry("a")]] });
		expect(document.isNew()).toBe(false);
		await document.apply({ delete: ["a.md"] });
		expect(document.isNew()).toBe(false);
		expect(document.entries()).toEqual(new Map());
	});

	test("makes one change of removals and new entries, and writes nothing for no change", async () => {
		const { synced, documents } = open();
		const document = await documents.open("p1");
		await document.apply({ set: [["a.md", entry("a")]] });
		const raw = await synced.open(documentName("knowledge", "p1"));
		let updates = 0;
		raw.doc.on("update", () => {
			updates++;
		});

		await document.apply({
			delete: ["a.md"],
			set: [
				["b.md", entry("b")],
				["c.md", { ...entry("c"), local: true }],
			],
		});
		expect(updates).toBe(1);
		expect([...document.entries().keys()]).toEqual(["b.md", "c.md"]);
		expect(document.entries().get("c.md")?.local).toBe(true);

		await document.apply({});
		await document.apply({ set: [], delete: [] });
		expect(updates).toBe(1);
	});

	test("reads only valid entries of knowledge paths, and still names every hash", async () => {
		const { synced, documents } = open();
		const document = await documents.open("p1");
		await document.apply({ set: [["a.md", entry("a")]] });
		const raw = await synced.open(documentName("knowledge", "p1"));
		await raw.change(() => {
			const files = raw.doc.getMap<unknown>("files");
			files.set("../outside.md", entry("b"));
			files.set("v9.md", { sha256: hash("c"), shape: "of another version" });
			files.set("nothing.md", null);
		});

		expect([...document.entries().keys()]).toEqual(["a.md"]);
		expect(document.allHashes()).toEqual(
			new Set([hash("a"), hash("b"), hash("c")]),
		);
	});

	test("the listed files follow a change that comes from another copy of the document", async () => {
		const { synced, documents } = open();
		const document = await documents.open("p1");
		await document.apply({ set: [["a.md", entry("a")]] });
		expect(document.listed().map((file) => file.path)).toEqual(["a.md"]);
		const raw = await synced.open(documentName("knowledge", "p1"));

		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(raw.doc));
		other.getMap<unknown>("files").set("b.md", entry("b"));
		other.getMap<unknown>("files").delete("a.md");
		Y.applyUpdate(
			raw.doc,
			Y.encodeStateAsUpdate(other, Y.encodeStateVector(raw.doc)),
		);

		expect(document.listed().map((file) => file.path)).toEqual(["b.md"]);
		expect(document.entries().has("a.md")).toBe(false);
		expect(document.entry("b.md")).toEqual(entry("b"));
	});

	test("tells the size of each knowledge document it keeps, and of no other document", async () => {
		const { synced, documents } = open();
		expect(await documents.sizes()).toEqual([]);
		const document = await documents.open("p1");
		await document.apply({ set: [["a.md", entry("a")]] });
		const flows = await synced.open(documentName("flows", "p1"));
		await flows.change(() => flows.doc.getMap("x").set("y", 1));
		await synced.flush();

		const [size, ...others] = await documents.sizes();
		expect(others).toEqual([]);
		expect(size?.projectId).toBe("p1");
		const growing = size?.bytes ?? 0;
		expect(growing).toBeGreaterThan(0);

		await document.apply({ set: [["a.md", entry("b")]] });
		await synced.flush();
		const [after] = await documents.sizes();
		expect(after?.bytes).toBeGreaterThan(growing);
	});

	test("search by meaning is on until a person turns it off", async () => {
		const document = await open().documents.open("p1");
		expect(document.meaningOn()).toBe(true);
		await document.setMeaning(false);
		expect(document.meaningOn()).toBe(false);
		await document.setMeaning(true);
		expect(document.meaningOn()).toBe(true);
	});
});
