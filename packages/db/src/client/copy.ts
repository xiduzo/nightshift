import { existsSync } from "node:fs";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { iso } from "@nightshift/time";
import { sql } from "drizzle-orm";

import type { Database } from "./client";

const KEPT_COPIES = 3;
const COPY_NAME = /^before-.+-(\d{4}-\d{2}-\d{2}T[\d-]+Z)\.db$/;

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
	await removeOlderCopies(folder);
	return path;
}

export async function copyDatabaseBeside(
	db: Database,
	before: string,
	at: number,
): Promise<string> {
	if (db.$client.protocol !== "file") {
		return copyDatabase(db, "backups", before, at);
	}
	const [main] = await db.all<{ name: string; file: string | null }>(
		sql.raw("PRAGMA database_list"),
	);
	if (!main?.file) return "none, the database is in memory";
	return copyDatabase(db, join(dirname(main.file), "backups"), before, at);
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
