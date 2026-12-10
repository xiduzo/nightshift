import { describe, expect, test } from "bun:test";
import { parseInstant } from "@nightshift/time";
import { inMemoryFolderIndex } from "../adapters/out/in-memory-folder-index";
import { memorySnapshot } from "../adapters/out/in-memory-knowledge-folders";
import { inMemoryFilesPorts } from "../adapters/out/in-memory-neighbours";
import { writeKnowledgeIndex } from "./write-knowledge-index";

const DIR = "/knowledge/p1";
const DAY = parseInstant("2026-11-02T00:00:00Z");

function indexPorts(files: Record<string, string>) {
	const ports = inMemoryFilesPorts();
	const index = inMemoryFolderIndex();
	for (const [path, text] of Object.entries(files)) {
		index.putFile(DIR, path, text);
	}
	const snapshot = memorySnapshot(
		DIR,
		new Map(
			Object.entries(files).map(([path, text]) => [
				path,
				{ text, changedAt: DAY },
			]),
		),
	);
	return { ports: { ...ports, index }, index, snapshot };
}

describe("writeKnowledgeIndex", () => {
	test("writes a map: each folder with its documents, a count of its other files, and no kept note", async () => {
		const { ports, index, snapshot } = indexPorts({
			"a.md": "# Alpha\n\nThe first one. More.\n\n## Part one\n",
			"b.txt": "Plain words here.",
			"shots/one.png": "png",
			"shots/two.png": "png",
			"wiki/data.json": "{}",
			"wiki/Home.md": "# Home\n\nThe wiki.\n",
			"learnings/accepted/told-ada.md": "- Deploy at night.\n",
		});
		await writeKnowledgeIndex(ports)({ snapshot });
		expect(index.writes).toHaveLength(1);
		expect(index.writes[0]?.text.split("\n").slice(0, -3)).toEqual([
			"# Knowledge index",
			"",
			"Read this index first.",
			"",
			"7 files: 3 documents, 2 images, 1 data file, 1 kept note.",
			"",
			"In short: top of the folder (Alpha; b), shots/, wiki/ (Home).",
			"",
			"## learnings/accepted/",
			"1 kept note. A step gets the ones for its work. Search finds the others.",
			"",
			"## Top of the folder",
			"- `a.md`: Alpha. The first one",
			"- `b.txt`: b. Plain words here",
			"",
			"## shots/",
			"2 images.",
			"",
			"## wiki/",
			"- `Home.md`: Home. The wiki",
			"Also 1 data file.",
		]);
	});

	test("an index that is not stale is left", async () => {
		const { ports, index, snapshot } = indexPorts({ "a.md": "# A\n" });
		await writeKnowledgeIndex(ports)({ snapshot });
		await writeKnowledgeIndex(ports)({ snapshot });
		expect(index.writes).toHaveLength(1);
	});

	test("an index of other paths, of another version, or older than a file is written again", async () => {
		const first = indexPorts({ "a.md": "# A\n" });
		await writeKnowledgeIndex(first.ports)({ snapshot: first.snapshot });
		const current = first.index.writes[0]?.text ?? "";
		for (const text of [
			current.replace(/stamp [0-9a-f]+/, "stamp 000000000000"),
			current.replace("Read this index first.", "An old intro."),
		]) {
			const { ports, index, snapshot } = indexPorts({ "a.md": "# A\n" });
			index.setWritten(DIR, { mtimeMs: DAY + 1, text });
			await writeKnowledgeIndex(ports)({ snapshot });
			expect(index.writes).toHaveLength(1);
		}
		const { ports, index, snapshot } = indexPorts({ "a.md": "# A\n" });
		index.setWritten(DIR, { mtimeMs: DAY - 1, text: current });
		await writeKnowledgeIndex(ports)({ snapshot });
		expect(index.writes).toHaveLength(1);
		index.setWritten(DIR, { mtimeMs: DAY + 1, text: current });
		await writeKnowledgeIndex(ports)({ snapshot });
		expect(index.writes).toHaveLength(1);
	});

	test("an empty folder says it has no files yet", async () => {
		const { ports, index, snapshot } = indexPorts({});
		await writeKnowledgeIndex(ports)({ snapshot });
		expect(index.writes[0]?.text).toContain("No files yet.");
	});
});
