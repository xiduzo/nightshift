import { describe, expect, test } from "bun:test";
import { inMemoryFilesPorts } from "../adapters/out/in-memory-neighbours";
import { listKnowledgeFiles } from "./list-knowledge-files";

const entry = (changedAt: number, local?: true) => ({
	sha256: "a".repeat(64),
	size: 3,
	changedAt,
	deviceId: "desktop",
	...(local ? { local } : {}),
});

describe("listKnowledgeFiles", () => {
	test("lists the document's files at once, checks the folder behind it, and counts the proposed notes", async () => {
		const ports = inMemoryFilesPorts();
		ports.documents.list("p1", "wiki/b.md", entry(2));
		ports.documents.list("p1", "a.md", entry(1, true));
		ports.documents.list("p1", "learnings/proposed/run-1.md", entry(3));
		ports.notes.notes = 2;
		const listing = await listKnowledgeFiles(ports)({ projectId: "p1" });
		expect(ports.sync.asked).toEqual(["p1"]);
		expect(listing).toEqual({
			files: [
				{ path: "a.md", size: 3, changedAt: 1, local: true },
				{ path: "wiki/b.md", size: 3, changedAt: 2 },
			],
			proposed: 2,
			shared: true,
			learningMode: "auto",
			reader: { kind: "nightshift" },
		});
	});

	test("a folder check that does not end holds no list, and the next lists ask no second check", async () => {
		const ports = inMemoryFilesPorts();
		ports.sync.hang();
		ports.documents.list("p1", "a.md", entry(1));
		const list = listKnowledgeFiles(ports);
		const first = await list({ projectId: "p1" });
		ports.documents.list("p1", "b.md", entry(2));
		const second = await list({ projectId: "p1" });
		expect(first.files.map((file) => file.path)).toEqual(["a.md"]);
		expect(second.files.map((file) => file.path)).toEqual(["a.md", "b.md"]);
		expect(ports.sync.asked).toEqual(["p1"]);
	});

	test("a project with no Space is not shared", async () => {
		const ports = inMemoryFilesPorts();
		ports.status.setSpace("p1", null);
		const listing = await listKnowledgeFiles(ports)({ projectId: "p1" });
		expect(listing.shared).toBe(false);
	});
});
