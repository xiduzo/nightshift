import { afterEach, describe, expect, test } from "bun:test";
import {
	existsSync,
	mkdtempSync,
	readdirSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseInstant } from "@nightshift/time";
import { sql } from "drizzle-orm";

import { createDb, type Database } from "./client";
import {
	copyDatabase,
	heldCopyBeside,
	NoRoomForCopy,
	releaseHeldCopy,
} from "./copy";

const roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) {
		rmSync(root, { recursive: true, force: true });
	}
});

function folder(): string {
	const root = mkdtempSync(join(tmpdir(), "nightshift-copy-"));
	roots.push(root);
	return root;
}

const AT = parseInstant("2026-11-27T12:00:00.000Z");
const NAME = "before-test-2026-11-27T12-00-00-000Z.db";

async function withRow(): Promise<Database> {
	const db = createDb({ DATABASE_URL: `file:${join(folder(), "n.db")}` });
	await db.run(sql.raw("CREATE TABLE t (v text)"));
	await db.run(sql.raw("INSERT INTO t VALUES ('kept')"));
	return db;
}

describe("copyDatabase", () => {
	test("copies the whole database to a file that names the moment", async () => {
		const db = await withRow();
		const backups = join(folder(), "backups");
		const path = await copyDatabase(db, backups, "test", AT);
		expect(path).toBe(join(backups, NAME));
		const copy = createDb(
			{ DATABASE_URL: `file:${path}` },
			{ singleFile: true },
		);
		expect(await copy.all(sql.raw("SELECT v FROM t"))).toEqual([{ v: "kept" }]);
		copy.$client.close();
	});

	test("refuses a database that is not on this computer before it writes", async () => {
		const db = createDb({ DATABASE_URL: "http://127.0.0.1:9" });
		const backups = join(folder(), "backups");
		await expect(copyDatabase(db, backups, "test", AT)).rejects.toThrow(
			"Night Shift can copy only a database on this computer",
		);
		expect(existsSync(backups)).toBe(false);
	});

	test("a copy that fails leaves no part of itself", async () => {
		const db = await withRow();
		const backups = join(folder(), "backups");
		const failing = new Proxy(db, {
			get(target, key, receiver) {
				if (key !== "run") return Reflect.get(target, key, receiver);
				return async () => {
					writeFileSync(join(backups, NAME), "part");
					throw new Error("database or disk is full");
				};
			},
		});
		await expect(copyDatabase(failing, backups, "test", AT)).rejects.toThrow(
			"database or disk is full",
		);
		expect(readdirSync(backups)).toEqual([]);
	});

	test("never writes over a copy that is there", async () => {
		const db = await withRow();
		const backups = join(folder(), "backups");
		await copyDatabase(db, backups, "test", AT);
		await expect(copyDatabase(db, backups, "test", AT)).rejects.toThrow(
			"is there already",
		);
		expect(readdirSync(backups)).toEqual([NAME]);
	});

	test("keeps the newest 3 copies and removes the older ones", async () => {
		const db = await withRow();
		const backups = join(folder(), "backups");
		const day = 86_400_000;
		await copyDatabase(db, backups, "zeta", AT);
		await copyDatabase(db, backups, "alpha", AT + day);
		writeFileSync(join(backups, "notes.txt"), "mine");
		await copyDatabase(db, backups, "beta", AT + 2 * day);
		await copyDatabase(db, backups, "alpha", AT + 3 * day);
		expect(readdirSync(backups).sort()).toEqual([
			"before-alpha-2026-11-28T12-00-00-000Z.db",
			"before-alpha-2026-11-30T12-00-00-000Z.db",
			"before-beta-2026-11-29T12-00-00-000Z.db",
			"notes.txt",
		]);
	});
});

describe("a copy that is held until its change is done", () => {
	const HELD = "held-change-2026-11-27T12-00-00-000Z.db";
	const day = 86_400_000;

	async function beside(): Promise<{ db: Database; backups: string }> {
		const root = realpathSync(folder());
		const db = createDb({ DATABASE_URL: `file:${join(root, "n.db")}` });
		await db.run(sql.raw("CREATE TABLE t (v text)"));
		await db.run(sql.raw("INSERT INTO t VALUES ('before')"));
		return { db, backups: join(root, "backups") };
	}

	const valuesIn = async (path: string) => {
		const copy = createDb(
			{ DATABASE_URL: `file:${path}` },
			{ singleFile: true },
		);
		try {
			return await copy.all<{ v: string }>(sql.raw("SELECT v FROM t"));
		} finally {
			copy.$client.close();
		}
	};

	test("is made once: a later try gets the same file, with the values of the first try", async () => {
		const { db, backups } = await beside();
		const first = await heldCopyBeside(db, "change", AT);
		await db.run(sql.raw("UPDATE t SET v = 'half changed'"));

		const second = await heldCopyBeside(db, "change", AT + day);

		expect(second).toBe(first);
		expect(readdirSync(backups)).toEqual([HELD]);
		expect(await valuesIn(first)).toEqual([{ v: "before" }]);
	});

	test("does not count in the newest 3 copies, and is not removed with them", async () => {
		const { db, backups } = await beside();
		await heldCopyBeside(db, "change", AT);
		for (const days of [1, 2, 3, 4]) {
			await copyDatabase(db, backups, "other", AT + days * day);
		}
		expect(readdirSync(backups).sort()).toEqual([
			"before-other-2026-11-29T12-00-00-000Z.db",
			"before-other-2026-11-30T12-00-00-000Z.db",
			"before-other-2026-12-01T12-00-00-000Z.db",
			HELD,
		]);
	});

	test("becomes one of the copies when its change is done", async () => {
		const { db, backups } = await beside();
		await heldCopyBeside(db, "change", AT);

		const path = await releaseHeldCopy(db, "change");

		expect(path).toBe(
			join(backups, "before-change-2026-11-27T12-00-00-000Z.db"),
		);
		expect(readdirSync(backups)).toEqual([
			"before-change-2026-11-27T12-00-00-000Z.db",
		]);
		expect(await releaseHeldCopy(db, "change")).toBeNull();
	});

	test("is refused before a byte is written when the disk has no room for it", async () => {
		const { db, backups } = await beside();
		const refused = await heldCopyBeside(
			db,
			"change",
			AT,
			async () => 100,
		).catch((error: unknown) => error);
		expect(refused).toBeInstanceOf(NoRoomForCopy);
		expect(refused).toMatchObject({ folder: backups, free: 100 });
		expect((refused as NoRoomForCopy).needed).toBeGreaterThan(100);
		expect(readdirSync(backups)).toEqual([]);
	});

	test("a part that an earlier try left is not taken for a copy", async () => {
		const { db, backups } = await beside();
		await heldCopyBeside(db, "other", AT);
		writeFileSync(join(backups, `${HELD}.part`), "half a copy");

		const path = await heldCopyBeside(db, "change", AT);

		expect(path).toBe(join(backups, HELD));
		expect(await valuesIn(path)).toEqual([{ v: "before" }]);
		expect(readdirSync(backups).sort()).toEqual([
			HELD,
			"held-other-2026-11-27T12-00-00-000Z.db",
		]);
	});

	test("a database in memory has no file to copy", async () => {
		const db = createDb({ DATABASE_URL: ":memory:" });
		expect(await heldCopyBeside(db, "change", AT)).toBe(
			"none, the database is in memory",
		);
		expect(await releaseHeldCopy(db, "change")).toBeNull();
	});
});
