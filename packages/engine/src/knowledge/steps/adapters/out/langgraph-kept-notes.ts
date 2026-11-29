import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
	BaseStore,
	type Item,
	type Operation,
	type OperationResults,
} from "@langchain/langgraph-checkpoint";
import { ACCEPTED_LEARNINGS_DIR } from "@nightshift/flows";
import type { KeptNotes } from "../../application/ports";
import {
	filesUnder,
	type KeptNoteItem,
	keptNoteItems,
	underNamespace,
} from "../../domain/kept-notes";

/**
 * The kept notes behind the LangGraph long-term store interface
 * (`BaseStore`), over the files of `learnings/accepted/` in each project's
 * knowledge folder on this computer (ADR 47). Our own small class behind a
 * LangChain interface, as `BunSqliteVectorStore` is: LangGraph's stores keep
 * their items in memory or in a database, and these notes are files that
 * people and the reconcile change.
 *
 * It keeps nothing: each operation reads the folder again, so it is never
 * older than the files. It reads only. Keep, Tell and Delete write the
 * files themselves (`knowledge/learnings`), because they also hold the
 * folder, take the note out of the proposed file and write the file's
 * header: a `put` of one value says none of that.
 */
class KeptNoteStore extends BaseStore {
	constructor(private readonly folders: { folder(projectId: string): string }) {
		super();
	}

	async batch<Op extends Operation[]>(
		operations: Op,
	): Promise<OperationResults<Op>> {
		const results: unknown[] = [];
		for (const operation of operations) {
			if ("namespacePrefix" in operation) {
				const { namespacePrefix, filter, limit = 10, offset = 0 } = operation;
				const items = (await this.under(namespacePrefix)).filter((item) =>
					Object.entries(filter ?? {}).every(
						([field, value]) =>
							(item.value as Record<string, unknown>)[field] === value,
					),
				);
				results.push(items.slice(offset, offset + limit));
			} else if ("value" in operation) {
				throw new Error(
					"The kept notes are read only here. Keep, Tell and Delete change the files.",
				);
			} else if ("key" in operation) {
				const { namespace, key } = operation;
				const found = (await this.under(namespace)).find(
					(item) =>
						item.key === key && item.namespace.length === namespace.length,
				);
				results.push(found ?? null);
			} else {
				throw new Error("The kept notes do not list their namespaces.");
			}
		}
		return results as OperationResults<Op>;
	}

	/** The notes whose namespace is `prefix` or under it, read from the files now. */
	private async under(prefix: readonly string[]): Promise<KeptNoteItem[]> {
		const [projectId] = prefix;
		if (projectId === undefined) return [];
		const root = this.folders.folder(projectId);
		const kept = filesUnder(await keptFiles(root), prefix);
		const files = await Promise.all(
			kept.map(async (file) => {
				const text = await readFile(
					join(root, ...file.path.split("/")),
					"utf8",
				).catch(() => null);
				return text === null ? [] : [{ ...file, text }];
			}),
		);
		return keptNoteItems(projectId, files.flat()).filter((item) =>
			underNamespace(item.namespace, prefix),
		);
	}
}

/** The files of `learnings/accepted/` in a knowledge folder, at any depth: no link, no folder. */
async function keptFiles(
	root: string,
): Promise<{ path: string; changedAt: number }[]> {
	const dir = join(root, ...ACCEPTED_LEARNINGS_DIR.split("/"));
	const entries = await readdir(dir, {
		recursive: true,
		withFileTypes: true,
	}).catch(() => []);
	const files = await Promise.all(
		entries
			.filter((entry) => entry.isFile())
			.map(async (entry) => {
				const file = join(entry.parentPath, entry.name);
				const at = await stat(file).catch(() => null);
				const inside = file.slice(dir.length + 1).split(/[\\/]/);
				return at
					? [
							{
								path: [ACCEPTED_LEARNINGS_DIR, ...inside].join("/"),
								changedAt: at.mtimeMs,
							},
						]
					: [];
			}),
	);
	return files.flat();
}

/** One item of the store as the port gives it: the store wrote its value itself. */
const asKeptNote = (item: Item): KeptNoteItem => item as KeptNoteItem;

/**
 * `KeptNotes` over the LangGraph store of the kept files. `folders`: the
 * knowledge folders on this computer.
 */
export function langgraphKeptNotes(folders: {
	folder(projectId: string): string;
}): KeptNotes {
	const store = new KeptNoteStore(folders);
	return {
		search: async (namespacePrefix, { limit }) =>
			(await store.search(namespacePrefix, { limit })).map(asKeptNote),
	};
}
