import { defineConfig } from "drizzle-kit";
import "varlock/auto-load";

import { databaseUrl, ensureDataDir, resolveDataDir } from "./src/data-dir";

const dataDir = resolveDataDir({
	NIGHTSHIFT_DATA_DIR: process.env.NIGHTSHIFT_DATA_DIR,
	NIGHTSHIFT_DEV: process.env.NIGHTSHIFT_DEV === "true",
});

export default defineConfig({
	schema: "./src/schema/index.ts",
	out: "./src/migrate/migrations",
	dialect: "turso",
	dbCredentials: {
		url: databaseUrl(
			{ DATABASE_URL: process.env.DATABASE_URL },
			ensureDataDir(dataDir),
		),
	},
});
