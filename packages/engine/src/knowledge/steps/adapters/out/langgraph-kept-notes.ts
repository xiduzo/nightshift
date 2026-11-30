import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
	BaseStore,
	type Item,
	type Operation,
	type OperationResults,
} from "@langchain/langgraph-checkpoint";
import type { KeptNotes } from "../../application/ports";
import {
	filesUnder,
	type KeptNoteItem,
	keptNoteItems,
	STEP_NOTE_DIRS,
	underNamespace,
} from "../../domain/kept-notes";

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

async function keptFiles(
	root: string,
): Promise<{ path: string; changedAt: number }[]> {
	const found = await Promise.all(
		STEP_NOTE_DIRS.map((folder) => filesIn(root, folder)),
	);
	return found.flat();
}

async function filesIn(
	root: string,
	folder: string,
): Promise<{ path: string; changedAt: number }[]> {
	const dir = join(root, ...folder.split("/"));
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
								path: [folder, ...inside].join("/"),
								changedAt: at.mtimeMs,
							},
						]
					: [];
			}),
	);
	return files.flat();
}

const asKeptNote = (item: Item): KeptNoteItem => item as KeptNoteItem;

export function langgraphKeptNotes(folders: {
	folder(projectId: string): string;
}): KeptNotes {
	const store = new KeptNoteStore(folders);
	return {
		search: async (namespacePrefix, { limit }) =>
			(await store.search(namespacePrefix, { limit })).map(asKeptNote),
	};
}
