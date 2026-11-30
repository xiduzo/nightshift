import { defineConfig } from "drizzle-kit";

import * as schema from "./src/schema";

void schema;

const url =
	process.env.DATABASE_URL ?? "postgres://localhost:5432/nightshift_insights";

export default defineConfig({
	schema: "./src/schema/index.ts",
	out: "./src/migrate/migrations",
	dialect: "postgresql",
	dbCredentials: { url },
});
