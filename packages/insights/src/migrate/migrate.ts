import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";

import type { InsightsDb } from "../client";

export const migrationsFolder = fileURLToPath(
	new URL("./migrations", import.meta.url),
);

export async function migrateInsights(db: InsightsDb): Promise<void> {
	await migrate(db, { migrationsFolder });
}
