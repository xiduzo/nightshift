import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm, stat, statfs } from "node:fs/promises";
import { dirname, join } from "node:path";
import { iso } from "@nightshift/time";
import { sql } from "drizzle-orm";

import type { Database } from "./client";

const KEPT_COPIES = 3;
const COPY_NAME = /^before-.+-(\d{4}-\d{2}-\d{2}T[\d-]+Z)\.db$/;
const NO_FILE = "none, the database is in memory";

export class NoRoomForCopy extends Error {
	constructor(
		readonly folder: string,
		readonly needed: number,
		readonly free: number,
	) {
		super(
			`The copy of the database needs ${needed} bytes, and ${folder} has ${free} bytes free.`,
		);
	}
}

export type CopyRoom = (folder: string) => Promise<number>;

const freeBytes: CopyRoom = async (folder) => {
	const disk = await statfs(folder);
	return Number(disk.bavail) * Number(disk.bsize);
};

async function vacuumInto(db: Database, path: string): Promise<void> {
	try {
		await db.run(sql.raw(`VACUUM INTO '${path.replaceAll("'", "''")}'`));
		const copy = await stat(path).catch(() => null);
		if (!copy || copy.size === 0) {
			throw new Error(`The copy of the database at ${path} was not made.`);
		}
	} catch (error) {
		await rm(path, { force: true });
		throw error;
	}
}

async function folderBeside(db: Database): Promise<string | null> {
	if (db.$client.protocol !== "file") {
		throw new Error(
			`Night Shift can copy only a database on this computer, not one over ${db.$client.protocol}.`,
		);
	}
	const [main] = await db.all<{ name: string; file: string | null }>(
		sql.raw("PRAGMA database_list"),
	);
	return main?.file ? join(dirname(main.file), "backups") : null;
}

const heldPrefix = (before: string) => `held-${before}-`;

async function heldIn(folder: string, before: string): Promise<string | null> {
	const names = await readdir(folder).catch(() => []);
	const held = names
		.filter((name) => name.startsWith(heldPrefix(before)))
		.filter((name) => name.endsWith(".db"))
		.sort()[0];
	return held ?? null;
}

export async function heldCopyBeside(
	db: Database,
	before: string,
	at: number,
	room: CopyRoom = freeBytes,
): Promise<string> {
	const folder = await folderBeside(db);
	if (folder === null) return NO_FILE;
	const held = await heldIn(folder, before);
	if (held) return join(folder, held);
	await mkdir(folder, { recursive: true });
	const [size] = await db.all<{ bytes: number }>(
		sql.raw(
			"SELECT page_count * page_size AS bytes FROM pragma_page_count(), pragma_page_size()",
		),
	);
	const needed = size?.bytes ?? 0;
	const free = await room(folder);
	if (free < needed) throw new NoRoomForCopy(folder, needed, free);
	const stamp = iso(at).replace(/[:.]/g, "-");
	const path = join(folder, `${heldPrefix(before)}${stamp}.db`);
	const part = `${path}.part`;
	await rm(part, { force: true });
	await vacuumInto(db, part);
	await rename(part, path);
	return path;
}

export async function releaseHeldCopy(
	db: Database,
	before: string,
): Promise<string | null> {
	const folder = await folderBeside(db);
	if (folder === null) return null;
	const held = await heldIn(folder, before);
	if (!held) return null;
	const path = join(folder, `before-${held.slice("held-".length)}`);
	await rename(join(folder, held), path);
	await removeOlderCopies(folder);
	return path;
}

export async function copyDatabase(
	db: Database,
	folder: string,
	before: string,
	at: number,
): Promise<string> {
	if (db.$client.protocol !== "file") {
		throw new Error(
			`Night Shift can copy only a database on this computer, not one over ${db.$client.protocol}.`,
		);
	}
	await mkdir(folder, { recursive: true });
	const stamp = iso(at).replace(/[:.]/g, "-");
	const path = join(folder, `before-${before}-${stamp}.db`);
	if (existsSync(path)) {
		throw new Error(`A copy of the database at ${path} is there already.`);
	}
	await vacuumInto(db, path);
	await removeOlderCopies(folder);
	return path;
}

export async function copyDatabaseBeside(
	db: Database,
	before: string,
	at: number,
): Promise<string> {
	const folder = await folderBeside(db);
	return folder === null ? NO_FILE : copyDatabase(db, folder, before, at);
}

async function removeOlderCopies(folder: string): Promise<void> {
	const copies = (await readdir(folder))
		.map((name) => ({ name, stamp: COPY_NAME.exec(name)?.[1] }))
		.filter((copy): copy is { name: string; stamp: string } => !!copy.stamp)
		.sort(
			(a, b) => b.stamp.localeCompare(a.stamp) || b.name.localeCompare(a.name),
		);
	const older = copies.slice(KEPT_COPIES);
	if (older.length === 0) return;
	let bytes = 0;
	for (const { name } of older) {
		const path = join(folder, name);
		bytes += (await stat(path).catch(() => null))?.size ?? 0;
		await rm(path, { force: true });
	}
	console.info(
		`Removed ${older.length} older ${older.length === 1 ? "copy" : "copies"} of the database from ${folder} (${bytes} bytes). The newest ${KEPT_COPIES} stay: ${copies
			.slice(0, KEPT_COPIES)
			.map(({ name }) => name)
			.join(", ")}`,
	);
}
