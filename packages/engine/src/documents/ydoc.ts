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
	ids: number[];
};

type KnownDocument = {
	doc: Y.Doc;
	snapshot: number | bigint | null;
	ids: Set<number>;
};

const NOW = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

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
		ids: updates.map((update) => update.id),
	};
}

function merged(stored: StoredDocument): Uint8Array {
	return stored.updates.length === 0
		? stored.state
		: Y.mergeUpdates([stored.state, ...stored.updates]);
}

function wholeState(stored: StoredDocument): Uint8Array {
	const doc = new Y.Doc();
	Y.transact(doc, () => {
		Y.applyUpdate(doc, stored.state);
		for (const update of stored.updates) Y.applyUpdate(doc, update);
	});
	const state = Y.encodeStateAsUpdate(doc);
	doc.destroy();
	return state;
}

function holdsAll(known: KnownDocument, stored: StoredDocument): boolean {
	return (
		known.snapshot === Bun.hash(stored.state) &&
		stored.ids.every((id) => known.ids.has(id))
	);
}

export async function foldDocument(
	db: Database,
	name: string,
	known?: KnownDocument,
): Promise<void> {
	const stored = await load(db, name);
	if (!stored || stored.ids.length === 0) return;
	const mine = known !== undefined && holdsAll(known, stored);
	const state =
		mine && known ? Y.encodeStateAsUpdate(known.doc) : wholeState(stored);
	const lastId = stored.ids.at(-1) ?? 0;
	const unchanged = sql`(select count(*) from ${ydocUpdate} where ${ydocUpdate.name} = ${name} and ${ydocUpdate.id} <= ${lastId}) = ${stored.ids.length}`;
	const [written] = await db.batch([
		db
			.update(ydoc)
			.set({ state: Buffer.from(state), updatedAt: NOW })
			.where(and(eq(ydoc.name, name), unchanged)),
		db
			.delete(ydocUpdate)
			.where(
				and(eq(ydocUpdate.name, name), lte(ydocUpdate.id, lastId), unchanged),
			),
	]);
	if (!known) return;
	known.snapshot = mine && written.rowsAffected === 1 ? Bun.hash(state) : null;
	for (const id of stored.ids) known.ids.delete(id);
}

export function documentRows(db: Database): DocumentRows {
	return {
		async fetch(name) {
			const stored = await load(db, name);
			return stored ? merged(stored) : null;
		},
		async store(name, state) {
			const buffer = Buffer.from(state);
			await db.batch([
				db
					.insert(ydoc)
					.values({ name, state: buffer })
					.onConflictDoUpdate({
						target: ydoc.name,
						set: { state: buffer, updatedAt: NOW },
					}),
				db.delete(ydocUpdate).where(eq(ydocUpdate.name, name)),
			]);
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
	const known: KnownDocument = {
		doc,
		snapshot: stored ? Bun.hash(stored.state) : null,
		ids: new Set(stored?.ids),
	};
	const rows = {
		whole: stored === null,
		count: stored?.updates.length ?? 0,
		bytes: stored?.updates.reduce((sum, update) => sum + update.length, 0) ?? 0,
	};

	async function append(update: Uint8Array): Promise<void> {
		const [row] = await db
			.insert(ydocUpdate)
			.values({ name, update: Buffer.from(update) })
			.returning({ id: ydocUpdate.id });
		if (row) known.ids.add(row.id);
		rows.count += 1;
		rows.bytes += update.length;
	}

	async function writeWhole(): Promise<void> {
		const state = Y.encodeStateAsUpdate(doc);
		const created = await db
			.insert(ydoc)
			.values({ name, state: Buffer.from(state) })
			.onConflictDoNothing()
			.returning({ name: ydoc.name });
		if (created.length === 0) await append(state);
		else known.snapshot = Bun.hash(state);
		rows.whole = false;
	}

	async function write(updates: Uint8Array[]): Promise<void> {
		if (rows.whole) return writeWhole();
		const update =
			updates.length === 1
				? (updates[0] as Uint8Array)
				: Y.mergeUpdates(updates);
		await append(update).catch(() => writeWhole());
		if (
			rows.count >= COMPACT_AFTER.updates ||
			rows.bytes >= COMPACT_AFTER.bytes
		) {
			await foldDocument(db, name, known).then(
				() => {
					rows.count = 0;
					rows.bytes = 0;
				},
				(error: unknown) => {
					console.error(`${label} ${name} was not folded:`, error);
				},
			);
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
				try {
					await write(updates);
				} catch (error) {
					rows.whole = true;
					throw error;
				}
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
