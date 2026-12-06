import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

import type { DatabaseConfig } from "./config";
import { relations } from "./relations";

const BUSY_TIMEOUT_MS = 5000;
const WAL_LIMIT_BYTES = 8 * 1024 * 1024;

export function createDb(
	env: DatabaseConfig,
	options: { singleFile?: boolean } = {},
) {
	const file = env.DATABASE_URL.startsWith("file:");
	const client = createClient({
		url: env.DATABASE_URL,
		...(file ? { concurrency: 1, timeout: BUSY_TIMEOUT_MS } : {}),
	});
	if (file && !options.singleFile) {
		client
			.executeMultiple(
				`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA journal_size_limit = ${WAL_LIMIT_BYTES};`,
			)
			.catch((error: unknown) => {
				console.warn(
					"[db] The database keeps its old journal and sync settings:",
					error,
				);
			});
	}

	return drizzle({ client, relations });
}

export type Database = ReturnType<typeof createDb>;
