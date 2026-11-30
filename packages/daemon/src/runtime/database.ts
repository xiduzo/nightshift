import { createDb, type Database } from "@nightshift/db";

import { hot } from "./hot";

export function processDatabase(url: string): Database {
	hot.nightshiftDatabases ??= new Map();
	const kept = hot.nightshiftDatabases.get(url);
	if (kept) return kept;
	const db = createDb({ DATABASE_URL: url });
	hot.nightshiftDatabases.set(url, db);
	return db;
}
