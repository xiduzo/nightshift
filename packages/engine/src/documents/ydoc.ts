import type { Database } from "@nightshift/db";
import { ydoc } from "@nightshift/db/schema";
import { eq, sql } from "drizzle-orm";
import * as Y from "yjs";

export type PersistedDocument = {
	readonly name: string;
	readonly doc: Y.Doc;
	revision(type: object): number;
	change(fn: () => void): Promise<void>;
	flush(): Promise<void>;
	close(): Promise<void>;
};

export type DocumentRows = {
	fetch(name: string): Promise<Uint8Array | null>;
	store(name: string, state: Uint8Array): Promise<void>;
	sizes(prefix: string): Promise<{ name: string; bytes: number }[]>;
};

export function documentRowDelete(db: Database, name: string) {
	return db.delete(ydoc).where(eq(ydoc.name, name));
}

export function documentRows(db: Database): DocumentRows {
	return {
		async fetch(name) {
			const [row] = await db
				.select({ state: ydoc.state })
				.from(ydoc)
				.where(eq(ydoc.name, name));
			return row ? new Uint8Array(row.state) : null;
		},
		async store(name, state) {
			const buffer = Buffer.from(state);
			await db
				.insert(ydoc)
				.values({ name, state: buffer })
				.onConflictDoUpdate({
					target: ydoc.name,
					set: {
						state: buffer,
						updatedAt: sql`(cast(unixepoch('subsecond') * 1000 as integer))`,
					},
				});
		},
		sizes(prefix) {
			return db
				.select({ name: ydoc.name, bytes: sql<number>`length(${ydoc.state})` })
				.from(ydoc)
				.where(sql`substr(${ydoc.name}, 1, ${prefix.length}) = ${prefix}`);
		},
	};
}

export async function openPersistedDocument(options: {
	db: Database;
	name: string;
	origin: unknown;
	label: string;
	afterStore?: () => Promise<void>;
}): Promise<PersistedDocument> {
	const { name, origin, label, afterStore } = options;
	const rows = documentRows(options.db);
	const doc = new Y.Doc();
	const state = await rows.fetch(name);
	if (state) Y.applyUpdate(doc, state);

	let tail: Promise<void> = Promise.resolve();
	let next: Promise<void> | null = null;
	function persist(): Promise<void> {
		if (next) return next;
		const write = tail
			.catch(() => {})
			.then(async () => {
				next = null;
				await rows.store(name, Y.encodeStateAsUpdate(doc));
				await afterStore?.();
			});
		next = write;
		tail = write;
		return write;
	}
	const onUpdate = () => {
		persist().catch((error) => {
			console.error(`${label} ${name} was not saved:`, error);
		});
	};
	doc.on("update", onUpdate);

	const revisions = new WeakMap<object, number>();
	const onTransaction = (transaction: Y.Transaction) => {
		for (const type of transaction.changed.keys()) {
			revisions.set(type, (revisions.get(type) ?? 0) + 1);
		}
	};
	doc.on("beforeObserverCalls", onTransaction);

	return {
		name,
		doc,
		revision: (type) => revisions.get(type) ?? 0,
		async change(fn) {
			doc.transact(fn, origin);
			await persist();
		},
		flush: () => tail.catch(() => {}),
		async close() {
			doc.off("update", onUpdate);
			doc.off("beforeObserverCalls", onTransaction);
			await tail.catch(() => {});
		},
	};
}
