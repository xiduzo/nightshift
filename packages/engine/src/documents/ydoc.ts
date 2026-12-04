import type { Database } from "@nightshift/db";
import { ydoc, ydocUpdate } from "@nightshift/db/schema";
import { and, asc, eq, lte, sql } from "drizzle-orm";
import * as Y from "yjs";

export const COMPACT_AFTER = { updates: 500, bytes: 4 * 1024 * 1024 } as const;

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

type StoredDocument = {
	state: Uint8Array;
	updates: Uint8Array[];
	lastId: number;
};

export function documentRowDelete(db: Database, name: string) {
	return db.delete(ydoc).where(eq(ydoc.name, name));
}

async function load(
	db: Database,
	name: string,
): Promise<StoredDocument | null> {
	const [snapshot, updates] = await db.batch([
		db.select({ state: ydoc.state }).from(ydoc).where(eq(ydoc.name, name)),
		db
			.select({ id: ydocUpdate.id, update: ydocUpdate.update })
			.from(ydocUpdate)
			.where(eq(ydocUpdate.name, name))
			.orderBy(asc(ydocUpdate.id)),
	]);
	const [row] = snapshot;
	if (!row) return null;
	return {
		state: new Uint8Array(row.state),
		updates: updates.map((update) => new Uint8Array(update.update)),
		lastId: updates.at(-1)?.id ?? 0,
	};
}

function snapshotWrite(
	db: Database,
	name: string,
	state: Uint8Array,
	upTo: number | null,
) {
	const buffer = Buffer.from(state);
	return db.batch([
		db
			.insert(ydoc)
			.values({ name, state: buffer })
			.onConflictDoUpdate({
				target: ydoc.name,
				set: {
					state: buffer,
					updatedAt: sql`(cast(unixepoch('subsecond') * 1000 as integer))`,
				},
			}),
		db
			.delete(ydocUpdate)
			.where(
				upTo === null
					? eq(ydocUpdate.name, name)
					: and(eq(ydocUpdate.name, name), lte(ydocUpdate.id, upTo)),
			),
	]);
}

export function documentRows(db: Database): DocumentRows {
	return {
		async fetch(name) {
			const stored = await load(db, name);
			if (!stored) return null;
			return stored.updates.length === 0
				? stored.state
				: Y.mergeUpdates([stored.state, ...stored.updates]);
		},
		async store(name, state) {
			await snapshotWrite(db, name, state, null);
		},
		sizes(prefix) {
			return db
				.select({
					name: ydoc.name,
					bytes: sql<number>`length(${ydoc.state}) + coalesce((select sum(length(${ydocUpdate.update})) from ${ydocUpdate} where ${ydocUpdate.name} = ${ydoc.name}), 0)`,
				})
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
	const { db, name, origin, label, afterStore } = options;
	const doc = new Y.Doc();
	const stored = await load(db, name);
	if (stored) {
		Y.transact(doc, () => {
			Y.applyUpdate(doc, stored.state);
			for (const update of stored.updates) Y.applyUpdate(doc, update);
		});
	}
	const rows = {
		whole: stored === null,
		count: stored?.updates.length ?? 0,
		bytes: stored?.updates.reduce((sum, update) => sum + update.length, 0) ?? 0,
		lastId: stored?.lastId ?? 0,
	};

	async function compact(): Promise<void> {
		await snapshotWrite(db, name, Y.encodeStateAsUpdate(doc), rows.lastId);
		rows.whole = false;
		rows.count = 0;
		rows.bytes = 0;
	}

	async function append(update: Uint8Array): Promise<void> {
		const [row] = await db
			.insert(ydocUpdate)
			.values({ name, update: Buffer.from(update) })
			.returning({ id: ydocUpdate.id });
		rows.count += 1;
		rows.bytes += update.length;
		rows.lastId = row?.id ?? rows.lastId;
	}

	async function write(updates: Uint8Array[]): Promise<void> {
		const update =
			updates.length === 1
				? (updates[0] as Uint8Array)
				: Y.mergeUpdates(updates);
		const full =
			rows.whole ||
			rows.count + 1 >= COMPACT_AFTER.updates ||
			rows.bytes + update.length >= COMPACT_AFTER.bytes;
		try {
			await (full ? compact() : append(update).catch(() => compact()));
		} catch (error) {
			rows.whole = true;
			throw error;
		}
	}

	let pending: Uint8Array[] = [];
	let tail: Promise<void> = Promise.resolve();
	let next: Promise<void> | null = null;
	function persist(): Promise<void> {
		if (next) return next;
		const queued = tail
			.catch(() => {})
			.then(async () => {
				next = null;
				const updates = pending;
				pending = [];
				if (updates.length === 0) return;
				await write(updates);
				await afterStore?.();
			});
		next = queued;
		tail = queued;
		return queued;
	}
	const onUpdate = (update: Uint8Array) => {
		pending.push(update);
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
