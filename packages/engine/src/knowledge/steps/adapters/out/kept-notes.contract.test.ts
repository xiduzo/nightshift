import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { inMemoryKeptNotes } from "./in-memory-kept-notes";
import { keptNotesContract } from "./kept-notes.contract";
import { langgraphKeptNotes } from "./langgraph-kept-notes";

/** The contract of `KeptNotes`, on both adapters. The real side reads a new folder per project. */

keptNotesContract("in memory", async () => {
	const notes = inMemoryKeptNotes();
	return {
		notes,
		put: async (projectId, path, text, changedAt) =>
			notes.put(projectId, path, text, changedAt),
		close: async () => {},
	};
});

keptNotesContract("a LangGraph store over the files", async () => {
	const dir = await mkdtemp(join(tmpdir(), "nightshift-kept-notes-"));
	return {
		notes: langgraphKeptNotes({ folder: (projectId) => join(dir, projectId) }),
		async put(projectId, path, text, changedAt) {
			const file = join(dir, projectId, ...path.split("/"));
			await mkdir(dirname(file), { recursive: true });
			await writeFile(file, text);
			if (changedAt !== undefined) await utimes(file, changedAt, changedAt);
		},
		close: () => rm(dir, { recursive: true, force: true }),
	};
});
